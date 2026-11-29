import type { Holiday } from "@/lib/domain/entities/Holiday";

/**
 * The calendar arithmetic the holiday screen needs, kept out of the component (SCRUM-114).
 *
 * Everything here is a pure function over a `YYYY-MM-DD` string and never goes through the local time zone:
 * a holiday is a business date in Asia/Bangkok, and `new Date("2026-09-02")` would read it as UTC midnight —
 * one day off for anybody west of Greenwich. Weekday maths therefore runs in `Date.UTC`.
 */
const MS_PER_DAY = 86_400_000;

const BUSINESS_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export const MONTHS_IN_YEAR = 12;

export type CalendarDay = {
  /** `YYYY-MM-DD` — the key a holiday is looked up by. */
  date: string;
  day: number;
  /** False for the leading/trailing days that only fill the grid. */
  inMonth: boolean;
  isWeekend: boolean;
};

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/** `YYYY-MM-DD` from three numbers (1-based month). */
export function businessDateOf(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${pad2(month)}-${pad2(day)}`;
}

/** The UTC instant of a business date, or `null` when the string is not a date. */
function utcOf(date: string): number | null {
  const match = BUSINESS_DATE.exec(date);

  if (!match) {
    return null;
  }

  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

/**
 * One month as weeks of seven cells, **Monday first** (the Vietnamese working week starts on T2, unlike
 * `Date.getUTCDay()`'s Sunday-first numbering). The first and last weeks carry the neighbouring month's days
 * so every row is complete, which is what keeps the seven columns aligned under the weekday header.
 */
export function monthGrid(year: number, month: number): CalendarDay[][] {
  const firstOfMonth = new Date(Date.UTC(year, month - 1, 1));
  const leading = (firstOfMonth.getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells = Math.ceil((leading + daysInMonth) / 7) * 7;
  const start = Date.UTC(year, month - 1, 1 - leading);

  const weeks: CalendarDay[][] = [];
  let week: CalendarDay[] = [];

  for (let index = 0; index < cells; index += 1) {
    const cursor = new Date(start + index * MS_PER_DAY);
    const weekday = cursor.getUTCDay();

    if (index > 0 && index % 7 === 0) {
      weeks.push(week);
      week = [];
    }

    week.push({
      date: businessDateOf(
        cursor.getUTCFullYear(),
        cursor.getUTCMonth() + 1,
        cursor.getUTCDate(),
      ),
      day: cursor.getUTCDate(),
      inMonth: cursor.getUTCMonth() === month - 1,
      isWeekend: weekday === 0 || weekday === 6,
    });
  }

  if (week.length > 0) {
    weeks.push(week);
  }

  return weeks;
}

/** `holiday_date` → holiday, so a cell is one map lookup instead of a scan per day. */
export function holidayIndex(holidays: readonly Holiday[]): Map<string, Holiday> {
  return new Map(holidays.map((holiday) => [holiday.holiday_date, holiday]));
}

/** The holidays of one month, in date order (a `null` month means the whole list). */
export function holidaysOfMonth(
  holidays: readonly Holiday[],
  month: number | null,
): Holiday[] {
  const scoped =
    month === null
      ? holidays
      : holidays.filter(
          (holiday) => Number(holiday.holiday_date.slice(5, 7)) === month,
        );

  return [...scoped].sort((left, right) =>
    left.holiday_date.localeCompare(right.holiday_date),
  );
}

/**
 * The next holiday at or after `today` (`YYYY-MM-DD`), or `null` when the year has none left. ISO dates
 * compare correctly as strings, so no parsing is needed here.
 */
export function upcomingHoliday(
  holidays: readonly Holiday[],
  today: string,
): Holiday | null {
  let upcoming: Holiday | null = null;

  for (const holiday of holidays) {
    if (holiday.holiday_date < today) {
      continue;
    }

    if (!upcoming || holiday.holiday_date < upcoming.holiday_date) {
      upcoming = holiday;
    }
  }

  return upcoming;
}

/** Whole days from `today` to `date`, both `YYYY-MM-DD`. */
export function daysUntil(date: string, today: string): number {
  const from = utcOf(today);
  const to = utcOf(date);

  if (from === null || to === null) {
    return 0;
  }

  return Math.round((to - from) / MS_PER_DAY);
}

export type HolidayYearSummary = {
  total: number;
  statutory: number;
  traditional: number;
  company: number;
};

/**
 * The counters of the year card. `kind` is a stored string, so anything this build does not know counts
 * under `total` only — the same "an unknown code renders as itself" rule as `HOLIDAY_KINDS`.
 */
export function holidayYearSummary(
  holidays: readonly Holiday[],
): HolidayYearSummary {
  return {
    total: holidays.length,
    statutory: holidays.filter((holiday) => holiday.kind === "STATUTORY").length,
    traditional: holidays.filter((holiday) => holiday.kind === "TRADITIONAL")
      .length,
    company: holidays.filter((holiday) => holiday.kind === "COMPANY").length,
  };
}
