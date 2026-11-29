"use client";

import { useLocale } from "@/components/LocaleProvider";
import type { Holiday } from "@/lib/domain/entities/Holiday";
import {
  formatDayMonth,
  formatMonthName,
  formatNumber,
  weekdayShort,
} from "@/lib/i18n/format";
import {
  MONTHS_IN_YEAR,
  holidayIndex,
  holidaysOfMonth,
  monthGrid,
} from "@/lib/usecases/holidayCalendar";

/**
 * The twelve month cards of the holiday calendar (SCRUM-114).
 *
 * Presentational on purpose — it owns no state and no request: the page decides what a click means, so the
 * same card can be read-only for a manager and editable for the owner without a second component.
 *
 * Every day is a real `<button>` (an empty day adds, a holiday opens it) because a `<div>` with an `onClick`
 * is invisible to a keyboard and to a screen reader. The month name and the weekday header come from
 * `lib/i18n/format.ts`, so the calendar follows the reader's language while the dates stay Asia/Bangkok
 * business dates.
 */
export default function HolidayCalendar({
  year,
  holidays,
  readOnly = false,
  onSelectDay,
  onSelectHoliday,
}: {
  year: number;
  holidays: readonly Holiday[];
  /**
   * A caller without `holiday:manage` reads the calendar, so an empty day is not a button: a control that
   * cannot do anything is worse than no control (and a manager clicking it would expect a form).
   */
  readOnly?: boolean;
  onSelectDay: (date: string) => void;
  onSelectHoliday: (holiday: Holiday) => void;
}) {
  const { t, locale } = useLocale();
  const byDate = holidayIndex(holidays);
  // The weekday header is read off the first week of January, which `monthGrid` always starts on a Monday —
  // one source for the labels, so "T2" cannot end up over a Sunday column.
  const headerDates = monthGrid(year, 1)[0] ?? [];

  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: MONTHS_IN_YEAR }, (_, index) => index + 1).map(
        (month) => {
          const weeks = monthGrid(year, month);
          const monthHolidays = holidaysOfMonth(holidays, month);

          return (
            <section
              key={month}
              className="flex flex-col gap-2 rounded-2xl border border-slate-200/80 bg-surface p-3"
            >
              <header className="flex items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  {formatMonthName(month, locale)}
                </h3>
                {monthHolidays.length > 0 && (
                  <span className="whitespace-nowrap rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-700">
                    {t("holidays.month.count", { count: monthHolidays.length })}
                  </span>
                )}
              </header>

              <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-medium uppercase tracking-wide text-slate-400">
                {headerDates.map((day) => (
                  <span key={day.date}>{weekdayShort(day.date, locale)}</span>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1">
                {weeks.flat().map((day) =>
                  day.inMonth ? (
                    <DayButton
                      key={day.date}
                      day={day.date}
                      label={String(day.day)}
                      holiday={byDate.get(day.date) ?? null}
                      isWeekend={day.isWeekend}
                      readOnly={readOnly}
                      onSelectDay={onSelectDay}
                      onSelectHoliday={onSelectHoliday}
                    />
                  ) : (
                    // A neighbouring month's day only completes the grid; making it clickable would let a click
                    // land on a date the card is not about.
                    <span
                      key={day.date}
                      className="flex h-8 items-center justify-center text-[11px] text-slate-200"
                    >
                      {day.day}
                    </span>
                  ),
                )}
              </div>

              {monthHolidays.length > 0 && (
                <ul className="mt-1 flex flex-col gap-1">
                  {monthHolidays.map((holiday) => (
                    <li key={holiday.id}>
                      <button
                        type="button"
                        onClick={() => onSelectHoliday(holiday)}
                        title={holiday.name}
                        className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left text-[11px] text-slate-600 transition-colors hover:bg-red-50"
                      >
                        <span
                          className="h-1.5 w-1.5 shrink-0 rounded-full bg-red-600"
                          aria-hidden="true"
                        />
                        <span className="w-9 shrink-0 tabular-nums text-slate-400">
                          {formatDayMonth(holiday.holiday_date)}
                        </span>
                        <span className="min-w-0 flex-1 truncate">
                          {holiday.name}
                        </span>
                        <span className="shrink-0 rounded bg-amber-100 px-1 py-0.5 text-[10px] font-semibold text-amber-800">
                          {t("holidays.coefficientChip", {
                            value: formatNumber(holiday.coefficient, locale),
                          })}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        },
      )}
    </div>
  );
}

/**
 * One day of a month card. A holiday is a filled red cell (the flag colour), a weekend is muted, and every
 * other day is quietly clickable — the whole grid is the "add a holiday" affordance, which is why the screen
 * needs no separate date field to start from.
 */
function DayButton({
  day,
  label,
  holiday,
  isWeekend,
  readOnly,
  onSelectDay,
  onSelectHoliday,
}: {
  day: string;
  label: string;
  holiday: Holiday | null;
  isWeekend: boolean;
  readOnly: boolean;
  onSelectDay: (date: string) => void;
  onSelectHoliday: (holiday: Holiday) => void;
}) {
  const base =
    "flex h-8 items-center justify-center rounded-lg text-[11px] transition-colors";

  if (holiday) {
    return (
      <button
        type="button"
        onClick={() => onSelectHoliday(holiday)}
        title={holiday.name}
        aria-label={`${day} — ${holiday.name}`}
        className={`${base} bg-red-600 font-semibold text-white shadow-sm hover:bg-red-700`}
      >
        {label}
      </button>
    );
  }

  // Read-only: the day is drawn but is not a control — there is nothing it could do.
  if (readOnly) {
    return (
      <span
        className={`${base} ${isWeekend ? "text-slate-300" : "text-slate-600"}`}
      >
        {label}
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onSelectDay(day)}
      aria-label={day}
      className={`${base} ${
        isWeekend ? "text-slate-400" : "text-slate-700"
      } hover:bg-surface-muted hover:text-primary`}
    >
      {label}
    </button>
  );
}

