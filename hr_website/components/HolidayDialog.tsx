"use client";

import { Trash2, TriangleAlert } from "lucide-react";
import { useState } from "react";

import CrmModal, { CrmCancel, CrmSubmit } from "@/components/CrmModal";
import { useLocale } from "@/components/LocaleProvider";
import {
  HOLIDAY_COEFFICIENT,
  HOLIDAY_KINDS,
  MAX_HOLIDAY_NAME_LENGTH,
  MAX_HOLIDAY_NOTE_LENGTH,
  isHolidayKind,
  type Holiday,
  type HolidayKind,
} from "@/lib/domain/entities/Holiday";
import { formatDayMonth } from "@/lib/i18n/format";
import { holidayKindLabel } from "@/lib/i18n/labels";

export type HolidayFormValues = {
  holidayDate: string;
  name: string;
  kind: HolidayKind;
  coefficient: number;
  note: string | null;
};

/**
 * The add / edit form of one calendar day (SCRUM-114).
 *
 * It is also the read-only view for a manager: the inputs are disabled and the footer keeps only "Đóng",
 * because `holiday:manage` is the owner's — the screen must not offer a click that can only answer `403`.
 *
 * `CrmModal` is the app's dialog shell (Escape, backdrop, focus return, page scroll lock and the phone sheet
 * rule of DESIGN.md §4.4), reused here instead of copied. The mount point's `key` is what reseeds the form
 * when the operator picks another day.
 */
export default function HolidayDialog({
  holiday,
  initialDate,
  submitting,
  error,
  canManage,
  onClose,
  onSubmit,
  onDelete,
}: {
  holiday: Holiday | null;
  initialDate: string;
  submitting: boolean;
  error: string;
  canManage: boolean;
  onClose: () => void;
  onSubmit: (values: HolidayFormValues) => void;
  onDelete: (holiday: Holiday) => void;
}) {
  const { t } = useLocale();
  const [holidayDate, setHolidayDate] = useState(
    holiday?.holiday_date ?? initialDate,
  );
  const [name, setName] = useState(holiday?.name ?? "");
  const [kind, setKind] = useState<HolidayKind>(
    holiday && isHolidayKind(holiday.kind) ? holiday.kind : "STATUTORY",
  );
  const [coefficient, setCoefficient] = useState(
    String(holiday?.coefficient ?? HOLIDAY_COEFFICIENT.default),
  );
  const [note, setNote] = useState(holiday?.note ?? "");
  const [deleteArmed, setDeleteArmed] = useState(false);

  const locked = !canManage || submitting;

  function submit() {
    onSubmit({
      holidayDate,
      name: name.trim(),
      kind,
      coefficient: Number(coefficient),
      // A cleared box means "no note", exactly like the rest of the app (`value || null`).
      note: note.trim() === "" ? null : note.trim(),
    });
  }

  return (
    <CrmModal
      title={
        holiday ? t("holidays.form.editTitle") : t("holidays.form.createTitle")
      }
      description={t("holidays.form.coefficientHint")}
      error={error}
      busy={submitting}
      onClose={onClose}
      footer={
        canManage ? (
          <>
            <CrmCancel
              label={t("common.cancel")}
              onClick={onClose}
              disabled={submitting}
            />
            <CrmSubmit
              label={t("holidays.form.save")}
              busy={submitting}
              onClick={submit}
            />
          </>
        ) : (
          <CrmCancel label={t("common.close")} onClick={onClose} />
        )
      }
    >
      <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
        {t("holidays.form.date")}
        <input
          type="date"
          required
          value={holidayDate}
          disabled={locked}
          onChange={(event) => setHolidayDate(event.target.value)}
          className="h-10 rounded-xl border border-slate-200 bg-surface px-3 text-xs text-slate-800 outline-none focus:border-primary disabled:opacity-60"
        />
      </label>

      <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
        {t("holidays.form.name")}
        <input
          type="text"
          required
          minLength={2}
          maxLength={MAX_HOLIDAY_NAME_LENGTH}
          value={name}
          disabled={locked}
          placeholder={t("holidays.form.namePlaceholder")}
          onChange={(event) => setName(event.target.value)}
          className="h-10 w-full rounded-xl border border-slate-200 bg-surface px-3 text-xs text-slate-800 outline-none focus:border-primary disabled:opacity-60"
        />
      </label>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
          {t("holidays.form.kind")}
          <select
            value={kind}
            disabled={locked}
            onChange={(event) =>
              setKind(
                isHolidayKind(event.target.value)
                  ? event.target.value
                  : "STATUTORY",
              )
            }
            className="h-10 rounded-xl border border-slate-200 bg-surface px-2 text-xs text-slate-800 outline-none focus:border-primary disabled:opacity-60"
          >
            {HOLIDAY_KINDS.map((value) => (
              <option key={value} value={value}>
                {holidayKindLabel(value, t)}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
          {t("holidays.form.coefficient")}
          <input
            type="number"
            required
            min={HOLIDAY_COEFFICIENT.min}
            max={HOLIDAY_COEFFICIENT.max}
            step="0.5"
            value={coefficient}
            disabled={locked}
            onChange={(event) => setCoefficient(event.target.value)}
            className="h-10 rounded-xl border border-slate-200 bg-surface px-3 text-xs text-slate-800 outline-none focus:border-primary disabled:opacity-60"
          />
        </label>
      </div>

      <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
        {t("holidays.form.note")}
        <textarea
          rows={3}
          maxLength={MAX_HOLIDAY_NOTE_LENGTH}
          value={note}
          disabled={locked}
          placeholder={t("holidays.form.notePlaceholder")}
          onChange={(event) => setNote(event.target.value)}
          className="w-full rounded-xl border border-slate-200 bg-surface px-3 py-2 text-xs leading-relaxed text-slate-800 outline-none focus:border-primary disabled:opacity-60"
        />
      </label>

      {!canManage && (
        <p className="rounded-xl border border-slate-200 bg-surface-muted px-3 py-2 text-xs text-slate-500">
          {t("holidays.viewOnlyHint")}
        </p>
      )}

      {canManage && holiday && (
        <div className="mt-1 rounded-xl border border-rose-200/70 bg-rose-50/60 px-3 py-2">
          {deleteArmed ? (
            <>
              <p className="flex items-start gap-2 text-xs leading-relaxed text-rose-700">
                <TriangleAlert
                  size={14}
                  className="mt-0.5 shrink-0"
                  aria-hidden="true"
                />
                {t("holidays.delete.body", {
                  date: formatDayMonth(holiday.holiday_date),
                })}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => onDelete(holiday)}
                  className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-rose-700 disabled:opacity-50"
                >
                  <Trash2 size={14} aria-hidden="true" />
                  {t("holidays.delete.action")}
                </button>
                <CrmCancel
                  label={t("common.cancel")}
                  onClick={() => setDeleteArmed(false)}
                  disabled={submitting}
                />
              </div>
            </>
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={() => setDeleteArmed(true)}
              className="inline-flex items-center gap-2 text-xs font-semibold text-rose-700 transition-colors hover:text-rose-800 disabled:opacity-50"
            >
              <Trash2 size={14} aria-hidden="true" />
              {t("holidays.delete.title")}
            </button>
          )}
        </div>
      )}

    </CrmModal>
  );
}
