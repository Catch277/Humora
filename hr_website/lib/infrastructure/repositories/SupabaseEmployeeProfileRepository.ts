import {
  EMPLOYEE_PROFILE_COLUMNS,
  type EmployeeProfile,
  type SaveEmployeeProfileInput,
} from "@/lib/domain/entities/EmployeeProfile";
import { EmployeeProfileForbiddenError } from "@/lib/domain/errors/EmployeeProfileForbiddenError";
import { EmployeeProfileInputError } from "@/lib/domain/errors/EmployeeProfileInputError";
import { EmployeeProfileNotFoundError } from "@/lib/domain/errors/EmployeeProfileNotFoundError";
import { StaffNotFoundError } from "@/lib/domain/errors/StaffNotFoundError";
import type { IEmployeeProfileRepository } from "@/lib/domain/repositories/IEmployeeProfileRepository";
import { createSupabaseServerClient } from "@/lib/infrastructure/supabaseClient";

/**
 * Only two fields of a PostgREST failure matter, and both are read structurally so the library's error type
 * never leaks an `any` into this file.
 */
type PostgrestFailure = { code?: unknown; message?: unknown };

function failureOf(error: unknown): { code: string; message: string } {
  const shape = (error ?? {}) as PostgrestFailure;

  return {
    code: typeof shape.code === "string" ? shape.code : "",
    message: typeof shape.message === "string" ? shape.message : "unknown error",
  };
}

/**
 * Turns the three failures a write here can *expect* into domain errors, and leaves anything else to the
 * route's generic `500`:
 *
 *   `23503` — `user_id` does not exist (nobody visible to this session), i.e. the person is unknown.
 *   `23514` — `employee_profiles_dates_check`: an end date before the start date. The use case validates
 *             first, so reaching this means a hand-written request.
 *   `42501` — RLS refused the row: the caller is not the organization's owner (or tried to change a contract
 *             field on their own record, which `employee_profiles_guard_self` answers with the same code).
 */
function translateFailure(error: unknown, action: string): Error {
  const { code, message } = failureOf(error);

  if (code === "23503") {
    return new StaffNotFoundError();
  }

  if (code === "23514") {
    return new EmployeeProfileInputError(
      "Ngày kết thúc phải bằng hoặc sau ngày bắt đầu.",
    );
  }

  if (code === "42501") {
    return new EmployeeProfileForbiddenError();
  }

  return new Error(`Unable to ${action}: ${message}`);
}

/** The row shape as it comes back; declared locally because the select is a string constant. */
type EmployeeProfileRow = EmployeeProfile;

export class SupabaseEmployeeProfileRepository implements IEmployeeProfileRepository {
  async findAll(): Promise<EmployeeProfile[]> {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("employee_profiles")
      // RLS decides the list: the owner reads the organization, an employee reads their own row.
      .select(EMPLOYEE_PROFILE_COLUMNS)
      .order("start_date", { ascending: false, nullsFirst: false });

    if (error) {
      throw new Error(`Unable to load employee profiles: ${error.message}`);
    }

    return (data ?? []) as unknown as EmployeeProfileRow[];
  }

  async findByUserId(userId: string): Promise<EmployeeProfile | null> {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("employee_profiles")
      .select(EMPLOYEE_PROFILE_COLUMNS)
      .eq("user_id", userId)
      .maybeSingle();

    if (error) {
      throw new Error(`Unable to load the employee profile: ${error.message}`);
    }

    return (data as unknown as EmployeeProfileRow | null) ?? null;
  }

  /**
   * One column, through `employee_face_photo(uuid)` (SCRUM-105 §4b): a manager reviews a timesheet and needs the
   * reference face, not the contract. The RPC — not this method — decides who may see it, because a
   * `security definer` function is the only way to open one column of a row that must otherwise stay closed.
   */
  async findFacePhoto(
    userId: string,
  ): Promise<{ found: false } | { found: true; path: string | null }> {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("employee_face_photo", {
      p_user_id: userId,
    });

    if (error) {
      throw new Error(
        `Unable to load the employee face photo: ${error.message}`,
      );
    }

    // `returns table (face_photo_path text)` arrives as an array of rows; an invisible record answers none.
    const rows = (data ?? []) as unknown as {
      face_photo_path: string | null;
    }[];

    if (rows.length === 0) {
      return { found: false };
    }

    return { found: true, path: rows[0]?.face_photo_path ?? null };
  }

  async save(input: SaveEmployeeProfileInput): Promise<EmployeeProfile> {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("employee_profiles")
      .upsert(
        {
          user_id: input.userId,
          employment_type: input.employmentType,
          job_title: input.jobTitle,
          phone: input.phone,
          date_of_birth: input.dateOfBirth,
          start_date: input.startDate,
          probation_end_date: input.probationEndDate,
          contract_end_date: input.contractEndDate,
          note: input.note,
        },
        // `organization_id` is not sent: its column default is `current_organization_id()` (SCRUM-54), the
        // value the insert policy checks, so the tenant boundary is decided by the database.
        { onConflict: "user_id" },
      )
      .select(EMPLOYEE_PROFILE_COLUMNS)
      .maybeSingle();

    if (error) {
      throw translateFailure(error, "save the employee profile");
    }

    if (!data) {
      throw new EmployeeProfileNotFoundError();
    }

    return data as unknown as EmployeeProfileRow;
  }

  async setFacePhotoPath(
    userId: string,
    path: string | null,
  ): Promise<EmployeeProfile> {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("employee_profiles")
      .update({
        face_photo_path: path,
        // The instant travels with the path: a screen can say "cập nhật 3 ngày trước" without reading the
        // storage metadata, which the request-scoped client may not be allowed to list.
        face_photo_updated_at: path ? new Date().toISOString() : null,
      })
      .eq("user_id", userId)
      .select(EMPLOYEE_PROFILE_COLUMNS)
      .maybeSingle();

    if (error) {
      throw translateFailure(error, "store the face photo");
    }

    // RLS matched no row: the record does not exist yet, or it is somebody else's. Both read as "not found"
    // so the endpoint never reveals which ids carry a record.
    if (!data) {
      throw new EmployeeProfileNotFoundError();
    }

    return data as unknown as EmployeeProfileRow;
  }
}
