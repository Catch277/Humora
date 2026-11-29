import {
  employeeFacePhotoPath,
  type EmployeeFacePhotoMimeType,
} from "@/lib/domain/entities/EmployeeFacePhoto";
import { createSupabaseServerClient } from "@/lib/infrastructure/supabaseClient";

/**
 * The private bucket `SCRUM-105_employee_profiles.sql` creates.
 *
 * A face photo is never served from a public URL: the only way to read one is a short-lived signed link that
 * this module mints for a caller who already passed RLS on the record. It is a bucket of its own rather than
 * `attendance-photos` because the two objects have different lifetimes — a check-in photo expires after 90
 * days (`attendance_photo_retention_days()`), a profile photo lives as long as the employment record.
 *
 * The path convention, the accepted types and the size limit live in
 * `lib/domain/entities/EmployeeFacePhoto.ts`: the route handler validates a browser upload and
 * `SetEmployeeFacePhotoUseCase` refuses a foreign folder, and neither may import this module.
 */
export const EMPLOYEE_FACE_PHOTO_BUCKET = "employee-face-photos";

/** A minute is enough to paint the dialog and short enough that a copied URL is useless when shared. */
export const EMPLOYEE_FACE_PHOTO_URL_TTL_SECONDS = 60;

/** Either a usable link or a reason the caller gets "no photo" instead of an address. */
export type EmployeeFacePhotoLink =
  | { ok: true; url: string; expiresAt: string }
  | { ok: false; missing: boolean; error: string };

/** Either the object is stored, or the message the route logs (never the caller's copy). */
export type EmployeeFacePhotoUpload = { ok: true } | { ok: false; error: string };

/**
 * Storage's error object is not part of this app's type surface; only these two fields matter and both are
 * read structurally (`typeof` checks), so a library change cannot leak an `any` in here.
 */
type StorageFailure = { message?: unknown; statusCode?: unknown };

function describeFailure(error: unknown): { missing: boolean; error: string } {
  const shape = (error ?? {}) as StorageFailure;
  const statusCode = typeof shape.statusCode === "string" ? shape.statusCode : "";
  const message =
    typeof shape.message === "string" ? shape.message : "unknown storage error";

  // Storage answers `404` for an object that is gone and `403` for one the caller may not read; both mean
  // "there is nothing here for you", which is the answer the route gives.
  return { missing: statusCode === "404" || statusCode === "403", error: message };
}

/**
 * Mints a short-lived URL for one object with the **request-scoped** client on purpose: the storage policies
 * of SCRUM-105 are what decide whether this caller may read that path (their own face, or the whole
 * organization as a manager/owner). Nothing here is privileged, and no service-role key exists in this app.
 */
export async function signEmployeeFacePhoto(
  path: string,
): Promise<EmployeeFacePhotoLink> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.storage
    .from(EMPLOYEE_FACE_PHOTO_BUCKET)
    .createSignedUrl(path, EMPLOYEE_FACE_PHOTO_URL_TTL_SECONDS);

  if (error) {
    return { ok: false, ...describeFailure(error) };
  }

  if (!data?.signedUrl) {
    return { ok: false, missing: true, error: "storage returned no signed URL" };
  }

  return {
    ok: true,
    url: data.signedUrl,
    expiresAt: new Date(
      Date.now() + EMPLOYEE_FACE_PHOTO_URL_TTL_SECONDS * 1000,
    ).toISOString(),
  };
}

/**
 * Uploads one already-validated image and answers the object **path** it was stored at.
 *
 * The bytes arrive from a route handler (a browser file input), so the mime type and the size are checked
 * there first. The organization folder comes from `current_organization_id()` (SCRUM-54) — the same value the
 * storage policy compares the path with — instead of from a column this app would have to widen `User` for,
 * and instead of trusting a tenant id sent by the client.
 */
export async function uploadEmployeeFacePhoto(input: {
  employeeId: string;
  body: ArrayBuffer;
  contentType: EmployeeFacePhotoMimeType;
}): Promise<{ ok: true; path: string } | { ok: false; error: string }> {
  const supabase = await createSupabaseServerClient();
  const { data: organizationId, error: organizationError } = await supabase.rpc(
    "current_organization_id",
  );

  if (organizationError) {
    return { ok: false, error: organizationError.message };
  }

  const slug = typeof organizationId === "string" ? organizationId : "";

  if (!slug) {
    return { ok: false, error: "the caller has no organization in this session" };
  }

  const path = employeeFacePhotoPath(slug, input.employeeId, input.contentType);
  const { error } = await supabase.storage
    .from(EMPLOYEE_FACE_PHOTO_BUCKET)
    .upload(path, input.body, { contentType: input.contentType, upsert: false });

  if (error) {
    const shape = (error ?? {}) as StorageFailure;

    return {
      ok: false,
      error:
        typeof shape.message === "string" ? shape.message : "unknown storage error",
    };
  }

  return { ok: true, path };
}

/**
 * Best-effort removal of a replaced photo. A failure is **not** an error of the request that saved the new
 * one — the record already points at the new object, and an unreferenced old file is a storage housekeeping
 * issue — so the route logs it and moves on. The delete policy of SCRUM-105 permits exactly two callers: the
 * employee whose folder it is, and the organization's owner.
 */
export async function deleteEmployeeFacePhoto(
  path: string,
): Promise<EmployeeFacePhotoUpload> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.storage
    .from(EMPLOYEE_FACE_PHOTO_BUCKET)
    .remove([path]);

  if (error) {
    const shape = (error ?? {}) as StorageFailure;

    return {
      ok: false,
      error:
        typeof shape.message === "string" ? shape.message : "unknown storage error",
    };
  }

  return { ok: true };
}

