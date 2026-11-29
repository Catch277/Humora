/**
 * A public holiday of one organization (SCRUM-114).
 *
 * The calendar is **data, not a formula**: Vietnamese holidays mix fixed dates (01/01, 30/04, 01/05, 02/09)
 * with lunar ones (Tết Nguyên Đán, Giỗ Tổ Hùng Vương on 10/3 âm lịch) that the Government announces every
 * year. Computing them in the app would be a second lunisolar calendar that drifts from the published
 * notice, so the owner enters the year once and `supabase/sql/SCRUM-114_holiday_calendar.sql` seeds the
 * standard set.
 *
 * The coefficient is the salary multiplier of that day: `3` is the statutory rate for working on a
 * Vietnamese public holiday, and `payroll_work_lines` compounds it with the overtime multiplier of the
 * ca (`×3 × 1,5` for a Tăng ca that day).
 */
export const HOLIDAY_KINDS = ["STATUTORY", "TRADITIONAL", "COMPANY"] as const;

export type HolidayKind = (typeof HOLIDAY_KINDS)[number];

/**
 * `kind` is stored verbatim and carries **no** CHECK constraint in SQL (the SCRUM-103 lesson): a value a
 * later release adds must render as itself instead of rejecting the row that carries it.
 */
export function isHolidayKind(value: unknown): value is HolidayKind {
  return (
    typeof value === "string" &&
    (HOLIDAY_KINDS as readonly string[]).includes(value)
  );
}

export const MAX_HOLIDAY_NAME_LENGTH = 120;
export const MAX_HOLIDAY_NOTE_LENGTH = 300;

/**
 * The coefficient column is `numeric(3,2)`, so it holds two decimals inside 1.00–10.00. The range is
 * deliberately wide: 3 is the statutory figure, but an owner who pays a Tết day at 4 must be able to say so
 * without a schema change, and the parser refuses anything outside it rather than letting the CHECK answer
 * `500`.
 */
export const HOLIDAY_COEFFICIENT = { min: 1, max: 10, default: 3 } as const;

/** The row as PostgREST returns it (`holiday_date` is a business date, `YYYY-MM-DD`). */
export type Holiday = {
  id: string;
  organization_id: string;
  holiday_date: string;
  name: string;
  /** Usually one of `HOLIDAY_KINDS`; an unknown value is rendered as itself. */
  kind: string;
  /** Money is a number here: the repository coerces PostgREST's `numeric` string. */
  coefficient: number;
  note: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type CreateHolidayInput = {
  holidayDate: string;
  name: string;
  kind: HolidayKind;
  coefficient: number;
  note: string | null;
  /** Always the caller's id, never a body field — the same rule as `daily_revenue.created_by`. */
  createdBy: string;
};

export type UpdateHolidayInput = {
  holidayDate: string;
  name: string;
  kind: HolidayKind;
  coefficient: number;
  note: string | null;
};

/**
 * What "Tạo lịch chuẩn" answered. `hasLunar` is false on a year whose Tết and Giỗ Tổ the script does not
 * know yet, and the screen then asks the operator to add those two by hand.
 */
export type HolidaySeedResult = {
  year: number;
  created: number;
  skipped: number;
  hasLunar: boolean;
};

/** The year range every query, seed and edit is confined to (mirrors `holidays_date_check`). */
export const HOLIDAY_YEAR = { min: 2000, max: 2100 } as const;
