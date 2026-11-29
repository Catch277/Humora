"use client";

import { CalendarDays, Loader2, Sparkles, Star, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";

import { readErrorMessage } from "@/components/admin/adminApi";
import HolidayCalendar from "@/components/HolidayCalendar";
import HolidayDialog, {
  type HolidayFormValues,
} from "@/components/HolidayDialog";
import { useLocale } from "@/components/LocaleProvider";
import { useProfile } from "@/components/ProfileProvider";
import {
  HOLIDAY_COEFFICIENT,
  HOLIDAY_YEAR,
  type Holiday,
  type HolidaySeedResult,
} from "@/lib/domain/entities/Holiday";

import {
  formatDayMonth,
  formatNumber,
  weekdayShort,
} from "@/lib/i18n/format";

import { holidayKindLabel } from "@/lib/i18n/labels";
import { businessToday } from "@/lib/usecases/businessDay";
import {
  daysUntil,
  holidayYearSummary,
  upcomingHoliday,
} from "@/lib/usecases/holidayCalendar";

type Selection =
  | { mode: "create"; date: string }
  | { mode: "edit"; holiday: Holiday };

/**
 * Lịch ngày lễ (SCRUM-114).
 *
 * Two jobs on one screen: the owner configures **which days of a year are holidays** (and the coefficient each
 * one pays), and everybody can read that calendar — it is the answer to "why is this ca worth ×3 on my
 * payslip". Adding a holiday is a click on a day; a day that already holds one opens it.
 *
 * The list under the calendar is not decoration: a month card at 393 px can only print a truncated name, so the
 * table is where the year is actually reviewed (kind, coefficient, note).
 */
export default function HolidaysPage() {
  const { t, locale } = useLocale();
  const { can } = useProfile();
  const canManage = can("holiday:manage");

  const today = businessToday();
  const [year, setYear] = useState(() => Number(today.slice(0, 4)));
  const [version, setVersion] = useState(0);
  const [holidays, setHolidays] = useState<Holiday[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [notice, setNotice] = useState("");
  const [seedWarning, setSeedWarning] = useState("");
  const [seeding, setSeeding] = useState(false);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const requestKey = `${year}:${version}`;

  useEffect(() => {
    let cancelled = false;

    fetch(`/api/holidays?year=${year}`, { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(
            await readErrorMessage(response, t("holidays.loadFailed")),
          );
        }

        return (await response.json()) as Holiday[];
      })
      .then((items) => {
        if (!cancelled) {
          setHolidays(items);
          setLoadError("");
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setHolidays([]);
          setLoadError(
            error instanceof Error ? error.message : t("holidays.loadFailed"),
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [requestKey, year, t]);

  const list = holidays ?? [];
  const loading = holidays === null;
  const summary = holidayYearSummary(list);
  const next = upcomingHoliday(list, today);
  const nextIn = next ? daysUntil(next.holiday_date, today) : 0;

  function changeYear(delta: number) {
    // Clear the list first: a year card that kept showing last year's days while the request is in flight
    // would read as "2027 has the same holidays as 2026".
    setHolidays(null);
    setLoadError("");
    setNotice("");
    setSeedWarning("");
    // The range mirrors `holidays_date_check`, so the arrows cannot walk into a year the API refuses.
    setYear((current) =>
      Math.min(Math.max(current + delta, HOLIDAY_YEAR.min), HOLIDAY_YEAR.max),
    );
  }

  async function seed() {
    if (seeding) {
      return;
    }

    setSeeding(true);
    setNotice("");
    setSeedWarning("");
    setLoadError("");

    try {
      const response = await fetch("/api/holidays/seed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ year }),
      });

      if (!response.ok) {
        setLoadError(
          await readErrorMessage(response, t("holidays.seed.failed")),
        );
        return;
      }

      const result = (await response.json()) as HolidaySeedResult;

      setNotice(
        t("holidays.seed.done", {
          created: formatNumber(result.created, locale),
          skipped: formatNumber(result.skipped, locale),
        }),
      );

      if (!result.hasLunar) {
        setSeedWarning(t("holidays.seed.noLunar", { year }));
      }

      setVersion((value) => value + 1);
    } catch {
      setLoadError(t("holidays.seed.failed"));
    } finally {
      setSeeding(false);
    }
  }

  async function save(values: HolidayFormValues) {
    if (saving || !selection) {
      return;
    }

    setSaving(true);
    setFormError("");

    try {
      const editing = selection.mode === "edit";
      const response = await fetch(
        editing ? `/api/holidays/${selection.holiday.id}` : "/api/holidays",
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(values),
        },
      );

      if (!response.ok) {
        setFormError(
          await readErrorMessage(response, t("holidays.form.failed")),
        );
        return;
      }

      setSelection(null);
      setVersion((value) => value + 1);
    } catch {
      setFormError(t("holidays.form.failed"));
    } finally {
      setSaving(false);
    }
  }

  async function remove(holiday: Holiday) {
    if (saving) {
      return;
    }

    setSaving(true);
    setFormError("");

    try {
      const response = await fetch(`/api/holidays/${holiday.id}`, {
        method: "DELETE",
      });

      if (!response.ok) {
        setFormError(
          await readErrorMessage(response, t("holidays.delete.failed")),
        );
        return;
      }

      setSelection(null);
      setVersion((value) => value + 1);
    } catch {
      setFormError(t("holidays.delete.failed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {/* The flag colours: red field, gold star. No literal hex — the palette classes follow the theme. */}
      <section className="rounded-2xl bg-red-700 p-4 text-white shadow-sm md:p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-amber-200">
              <Star
                size={12}
                className="fill-amber-300 text-amber-300"
                aria-hidden="true"
              />
              {t("nav.groupPeople")}
            </p>
            <h1 className="mt-1.5 text-lg font-semibold">
              {t("holidays.title")}
            </h1>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-red-50">
              {t("holidays.subtitle")}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-xl bg-white/10 p-1">
              <button
                type="button"
                onClick={() => changeYear(-1)}
                aria-label={t("holidays.previousYear")}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-base text-white transition-colors hover:bg-white/20"
              >
                ‹
              </button>
              <span className="px-2 text-sm font-semibold tabular-nums">
                {year}
              </span>
              <button
                type="button"
                onClick={() => changeYear(1)}
                aria-label={t("holidays.nextYear")}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-base text-white transition-colors hover:bg-white/20"
              >
                ›
              </button>
            </div>

            {canManage && (
              <button
                type="button"
                onClick={() => void seed()}
                disabled={seeding}
                className="inline-flex items-center gap-2 rounded-xl bg-amber-300 px-3 py-2.5 text-xs font-semibold text-red-800 shadow-sm transition-colors hover:bg-amber-200 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {seeding ? (
                  <Loader2
                    size={14}
                    className="animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Sparkles size={14} aria-hidden="true" />
                )}
                {seeding ? t("holidays.seed.running") : t("holidays.seed.action")}
              </button>
            )}
          </div>
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label={t("holidays.summary.days")}
          value={formatNumber(summary.total, locale)}
          hint={`${t("holidayKind.statutory")} · ${formatNumber(summary.statutory, locale)}`}
        />
        <StatCard
          label={t("holidays.summary.traditional")}
          value={formatNumber(summary.traditional, locale)}
          hint={`${t("holidayKind.company")} · ${formatNumber(summary.company, locale)}`}
        />
        <StatCard
          label={t("holidays.summary.next")}
          value={next ? formatDayMonth(next.holiday_date) : "—"}
          hint={next ? next.name : t("holidays.summary.none")}
          badge={
            next
              ? nextIn === 0
                ? t("holidays.summary.nextToday")
                : t("holidays.summary.nextIn", {
                    days: formatNumber(nextIn, locale),
                  })
              : undefined
          }
        />
        <StatCard
          label={t("holidays.summary.coefficient")}
          value={t("holidays.coefficientChip", {
            value: formatNumber(HOLIDAY_COEFFICIENT.default, locale),
          })}
          hint={t("holidays.summary.coefficientHint")}
        />
      </section>

      {notice && (
        <p
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700"
        >
          {notice}
        </p>
      )}

      {seedWarning && (
        <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800">
          <TriangleAlert
            size={14}
            className="mt-0.5 shrink-0"
            aria-hidden="true"
          />
          {seedWarning}
        </p>
      )}

      {loadError && (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs leading-relaxed text-rose-700"
        >
          <TriangleAlert
            size={14}
            className="mt-0.5 shrink-0"
            aria-hidden="true"
          />
          {loadError}
        </p>
      )}

      {!canManage && (
        <p className="rounded-xl border border-slate-200 bg-surface-muted px-3 py-2 text-xs text-slate-500">
          {t("holidays.viewOnlyHint")}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded bg-red-600" aria-hidden="true" />
          {t("holidays.legend.holiday")}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="h-3 w-3 rounded border border-slate-200 bg-surface"
            aria-hidden="true"
          />
          {t("holidays.legend.weekend")}
        </span>
        {canManage && (
          <span className="inline-flex items-center gap-1.5">
            <CalendarDays size={12} aria-hidden="true" />
            {t("holidays.legend.pick")}
          </span>
        )}
      </div>

      {loading ? (
        <p className="flex items-center gap-2 rounded-2xl border border-dashed border-slate-300 bg-surface px-4 py-10 text-xs text-slate-500">
          <Loader2 size={14} className="animate-spin" aria-hidden="true" />
          {t("holidays.loading")}
        </p>
      ) : (
        <HolidayCalendar
          year={year}
          holidays={list}
          readOnly={!canManage}
          onSelectDay={(date) => {
            setFormError("");
            setSelection({ mode: "create", date });
          }}
          onSelectHoliday={(holiday) => {
            setFormError("");
            setSelection({ mode: "edit", holiday });
          }}
        />
      )}

      <section className="flex flex-col gap-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">
            {t("holidays.list.title")}
          </h2>
          <span className="text-[11px] text-slate-400">
            {t("holidays.list.count", {
              count: formatNumber(summary.total, locale),
            })}
          </span>
        </div>

        {list.length === 0 ? (
          <p className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-slate-300 bg-surface px-4 py-10 text-center text-xs text-slate-500">
            <CalendarDays
              size={22}
              className="text-slate-300"
              aria-hidden="true"
            />
            {t("holidays.empty", { year })}
            <span className="max-w-md leading-relaxed text-slate-400">
              {t("holidays.emptyHint")}
            </span>
          </p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-surface">
            <table className="min-w-full text-sm">
              <thead className="bg-surface-muted text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="whitespace-nowrap px-3 py-2 font-medium">
                    {t("holidays.table.date")}
                  </th>
                  <th className="whitespace-nowrap px-3 py-2 font-medium">
                    {t("holidays.table.name")}
                  </th>
                  <th className="whitespace-nowrap px-3 py-2 font-medium">
                    {t("holidays.table.kind")}
                  </th>
                  <th className="whitespace-nowrap px-3 py-2 text-right font-medium">
                    {t("holidays.table.coefficient")}
                  </th>
                  <th className="whitespace-nowrap px-3 py-2 font-medium">
                    {t("holidays.table.note")}
                  </th>
                  <th className="whitespace-nowrap px-3 py-2 text-right font-medium">
                    {t("common.actions")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.map((holiday) => (
                  <tr key={holiday.id}>
                    <td className="whitespace-nowrap px-3 py-2 text-slate-700">
                      <span className="tabular-nums">
                        {formatDayMonth(holiday.holiday_date)}
                      </span>
                      <span className="ml-1.5 text-[11px] text-slate-400">
                        {weekdayShort(holiday.holiday_date, locale)}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-slate-800">{holiday.name}</td>
                    <td className="whitespace-nowrap px-3 py-2">
                      <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                        {holidayKindLabel(holiday.kind, t)}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-semibold text-amber-700">
                      {t("holidays.coefficientChip", {
                        value: formatNumber(holiday.coefficient, locale),
                      })}
                    </td>
                    <td className="px-3 py-2 text-xs text-slate-500">
                      {holiday.note ?? "—"}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setFormError("");
                          setSelection({ mode: "edit", holiday });
                        }}
                        className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition-colors hover:bg-surface-muted"
                      >
                        {canManage
                          ? t("common.edit")
                          : t("holidays.table.open")}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selection && (
        <HolidayDialog
          key={
            selection.mode === "edit"
              ? selection.holiday.id
              : `new-${selection.date}`
          }
          holiday={selection.mode === "edit" ? selection.holiday : null}
          initialDate={
            selection.mode === "edit"
              ? selection.holiday.holiday_date
              : selection.date
          }
          submitting={saving}
          error={formError}
          canManage={canManage}
          onClose={() => {
            setSelection(null);
            setFormError("");
          }}
          onSubmit={(values) => void save(values)}
          onDelete={(holiday) => void remove(holiday)}
        />
      )}

    </div>
  );


}

/** One figure of the year summary: a label, the number, and the sentence that qualifies it. */
function StatCard({
  label,
  value,
  hint,
  badge,
}: {
  label: string;
  value: string;
  hint: string;
  badge?: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-surface p-3.5">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
        {label}
      </p>
      <p className="mt-1 flex flex-wrap items-center gap-2 text-lg font-semibold text-slate-900">
        {value}
        {badge && (
          <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-700">
            {badge}
          </span>
        )}
      </p>
      <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-slate-500">
        {hint}
      </p>
    </div>
  );
}

