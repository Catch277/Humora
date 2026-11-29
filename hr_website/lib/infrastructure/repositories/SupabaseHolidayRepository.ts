import type {
  CreateHolidayInput,
  Holiday,
  HolidaySeedResult,
  UpdateHolidayInput,
} from "@/lib/domain/entities/Holiday";
import { HolidayDateTakenError } from "@/lib/domain/errors/HolidayDateTakenError";
import { HolidayNotFoundError } from "@/lib/domain/errors/HolidayNotFoundError";
import type { IHolidayRepository } from "@/lib/domain/repositories/IHolidayRepository";
import { createSupabaseServerClient } from "@/lib/infrastructure/supabaseClient";

const HOLIDAY_COLUMNS =
  "id, organization_id, holiday_date, name, kind, coefficient, note, created_by, created_at, updated_at";

/**
 * The row as PostgREST returns it. Declared locally because the client has no generated `Database` type;
 * `coefficient` is `numeric`, which PostgREST answers as a **string**, so it is coerced here and nowhere else.
 */
type HolidayRow = {
  id: string;
  organization_id: string;
  holiday_date: string;
  name: string;
  kind: string;
  coefficient: number | string;
  note: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

/** The `jsonb` answer of `seed_vietnam_holidays` (keys are the ones `jsonb_build_object` was given). */
type HolidaySeedPayload = {
  year?: unknown;
  created?: unknown;
  skipped?: unknown;
  hasLunar?: unknown;
};

function toHoliday(row: HolidayRow): Holiday {
  return {
    id: row.id,
    organization_id: row.organization_id,
    holiday_date: row.holiday_date,
    name: row.name,
    kind: row.kind,
    coefficient: Number(row.coefficient),
    note: row.note,
    created_by: row.created_by,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function payloadNumber(value: unknown): number {
  const parsed = Number(value);

  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * The holiday calendar of the caller's organization (SCRUM-114).
 *
 * Every statement runs on the request-scoped client, so RLS is the boundary: a member reads the calendar of
 * their own organization, and only an owner's update/delete matches a row at all — which is why "matched
 * nothing" is translated into `HolidayNotFoundError` instead of being treated as a silent success.
 */
export class SupabaseHolidayRepository implements IHolidayRepository {
  async findByYear(year: number): Promise<Holiday[]> {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("holidays")
      .select(HOLIDAY_COLUMNS)
      .gte("holiday_date", `${year}-01-01`)
      .lte("holiday_date", `${year}-12-31`)
      .order("holiday_date", { ascending: true });

    if (error) {
      throw new Error(`Unable to load the holiday calendar: ${error.message}`);
    }

    return ((data ?? []) as HolidayRow[]).map(toHoliday);
  }

  async create(input: CreateHolidayInput): Promise<Holiday> {
    const supabase = await createSupabaseServerClient();
    // `organization_id` is left out on purpose: its column default is `current_organization_id()` and the
    // insert policy checks the same value, so the tenant always comes from the session.
    const { data, error } = await supabase
      .from("holidays")
      .insert({
        holiday_date: input.holidayDate,
        name: input.name,
        kind: input.kind,
        coefficient: input.coefficient,
        note: input.note,
        created_by: input.createdBy,
      })
      .select(HOLIDAY_COLUMNS)
      .single();

    if (error) {
      // 23505: `holidays_organization_date_key`. The use case checks first, so this is the race between two
      // operators saving the same day.
      if (error.code === "23505") {
        throw new HolidayDateTakenError(input.holidayDate);
      }

      throw new Error(`Unable to create the holiday: ${error.message}`);
    }

    return toHoliday(data as HolidayRow);
  }

  async update(id: string, input: UpdateHolidayInput): Promise<Holiday> {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("holidays")
      .update({
        holiday_date: input.holidayDate,
        name: input.name,
        kind: input.kind,
        coefficient: input.coefficient,
        note: input.note,
      })
      .eq("id", id)
      .select(HOLIDAY_COLUMNS)
      .maybeSingle();

    if (error) {
      if (error.code === "23505") {
        throw new HolidayDateTakenError(input.holidayDate);
      }

      throw new Error(`Unable to update the holiday: ${error.message}`);
    }

    // RLS hides a row the caller may not write, so "no row came back" covers both "unknown id" and
    // "another organization's day" — one sentence, one status.
    if (!data) {
      throw new HolidayNotFoundError();
    }

    return toHoliday(data as HolidayRow);
  }

  async delete(id: string): Promise<void> {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("holidays")
      .delete()
      .eq("id", id)
      .select("id")
      .maybeSingle();

    if (error) {
      throw new Error(`Unable to delete the holiday: ${error.message}`);
    }

    if (!data) {
      throw new HolidayNotFoundError();
    }
  }

  async seedYear(year: number): Promise<HolidaySeedResult> {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("seed_vietnam_holidays", {
      p_year: year,
    });

    if (error) {
      // PGRST202/42883: the function is not there yet — the operator has to run the script, and the log line
      // has to say which one (the screen only shows a generic sentence).
      if (
        error.code === "PGRST202" ||
        error.code === "PGRST203" ||
        error.code === "42883"
      ) {
        throw new Error(
          `Unable to seed the holiday calendar (run SCRUM-114_holiday_calendar.sql): ${error.message}`,
        );
      }

      throw new Error(`Unable to seed the holiday calendar: ${error.message}`);
    }

    // The RPC answers one `jsonb` object, typed `unknown` here, so the shape is narrowed field by field
    // instead of being cast — a missing key must not reach the screen as `undefined`.
    const payload = (data ?? {}) as HolidaySeedPayload;

    return {
      year: payloadNumber(payload.year) || year,
      created: payloadNumber(payload.created),
      skipped: payloadNumber(payload.skipped),
      hasLunar: payload.hasLunar === true,
    };
  }
}

