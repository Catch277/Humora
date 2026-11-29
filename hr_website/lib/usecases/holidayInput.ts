import {
  HOLIDAY_COEFFICIENT,
  HOLIDAY_KINDS,
  HOLIDAY_YEAR,
  MAX_HOLIDAY_NAME_LENGTH,
  MAX_HOLIDAY_NOTE_LENGTH,
  isHolidayKind,
  type HolidayKind,
} from "@/lib/domain/entities/Holiday";
import { HolidayInputError } from "@/lib/domain/errors/HolidayInputError";

const BUSINESS_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** The five fields a create and an edit share, already normalised. */
export type HolidayFields = {
  holidayDate: string;
  name: string;
  kind: HolidayKind;
  coefficient: number;
  note: string | null;
};

/**
 * The year every read, seed and write is confined to.
 *
 * It mirrors `holidays_date_check` in `SCRUM-114_holiday_calendar.sql` so an impossible year is a `400`
 * naming the field instead of a `500` from the constraint.
 */
export function assertHolidayYear(year: number): number {
  if (!Number.isInteger(year) || year < HOLIDAY_YEAR.min || year > HOLIDAY_YEAR.max) {
    throw new HolidayInputError(
      `year phải là số nguyên từ ${HOLIDAY_YEAR.min} đến ${HOLIDAY_YEAR.max}.`,
    );
  }

  return year;
}

/**
 * A `YYYY-MM-DD` calendar date, validated by **round trip**: `2026-02-30` looks like a date but is not one,
 * and `new Date` would silently roll it into March. The same explicit check the other parsers use.
 */
export function assertHolidayDate(value: string): string {
  const match = BUSINESS_DATE.exec(value);

  if (!match) {
    throw new HolidayInputError("holidayDate phải có dạng YYYY-MM-DD.");
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));

  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day ||
    year < HOLIDAY_YEAR.min ||
    year > HOLIDAY_YEAR.max
  ) {
    throw new HolidayInputError(
      `holidayDate không phải ngày có thật trong khoảng ${HOLIDAY_YEAR.min}–${HOLIDAY_YEAR.max}.`,
    );
  }

  return value;
}

/**
 * Validates and normalises what a create and an edit both send.
 *
 * `note` arrives as `undefined` when the box was never touched and as `null`/`""` when it was cleared
 * (`value || null` on the screen), so all three mean "no note" — testing only for `undefined` is what made
 * a blank box a `400` on other endpoints.
 */
export function normalizeHolidayFields(input: {
  holidayDate: unknown;
  name: unknown;
  kind: unknown;
  coefficient: unknown;
  note: unknown;
}): HolidayFields {
  const holidayDate = assertHolidayDate(
    typeof input.holidayDate === "string" ? input.holidayDate.trim() : "",
  );

  if (typeof input.name !== "string") {
    throw new HolidayInputError("name là bắt buộc.");
  }

  const name = input.name.trim();

  if (name.length < 2 || name.length > MAX_HOLIDAY_NAME_LENGTH) {
    throw new HolidayInputError(
      `name phải có từ 2 đến ${MAX_HOLIDAY_NAME_LENGTH} ký tự.`,
    );
  }

  if (!isHolidayKind(input.kind)) {
    throw new HolidayInputError(
      `kind phải là một trong: ${HOLIDAY_KINDS.join(", ")}.`,
    );
  }

  if (typeof input.coefficient !== "number" || !Number.isFinite(input.coefficient)) {
    throw new HolidayInputError("coefficient phải là một số.");
  }

  const scaled = input.coefficient * 100;

  if (
    Math.abs(scaled - Math.round(scaled)) > 1e-9 ||
    input.coefficient < HOLIDAY_COEFFICIENT.min ||
    input.coefficient > HOLIDAY_COEFFICIENT.max
  ) {
    throw new HolidayInputError(
      `coefficient phải từ ${HOLIDAY_COEFFICIENT.min} đến ${HOLIDAY_COEFFICIENT.max}, tối đa 2 chữ số thập phân.`,
    );
  }

  const rawNote = input.note;

  if (rawNote !== undefined && rawNote !== null && typeof rawNote !== "string") {
    throw new HolidayInputError("note phải là chuỗi.");
  }

  const note = typeof rawNote === "string" ? rawNote.trim() : "";

  if (note.length > MAX_HOLIDAY_NOTE_LENGTH) {
    throw new HolidayInputError(
      `note tối đa ${MAX_HOLIDAY_NOTE_LENGTH} ký tự.`,
    );
  }

  return {
    holidayDate,
    name,
    kind: input.kind,
    coefficient: Math.round(scaled) / 100,
    note: note === "" ? null : note,
  };
}
