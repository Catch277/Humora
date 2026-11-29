"use client";

import { Loader2, TriangleAlert, X } from "lucide-react";
import { useState } from "react";

import FacePhotoCapture from "@/components/FacePhotoCapture";
import { useLocale } from "@/components/LocaleProvider";
import { useProfile } from "@/components/ProfileProvider";
import { roleLabel } from "@/lib/accessPolicy";
import {
  EMPLOYMENT_TYPES,
  type EmployeeProfile,
  type EmploymentType,
} from "@/lib/domain/entities/EmployeeProfile";
import {
  APP_ROLES,
  normalizeRole,
  type AppRole,
} from "@/lib/domain/roles";
import {
  isVietnamPhone,
  VIETNAM_PHONE_EXAMPLE,
} from "@/lib/domain/vietnamPhone";
import { employmentTypeLabel } from "@/lib/i18n/labels";
import { errorMessageFor, type ServerErrorBody } from "@/lib/i18n/serverMessages";
import { daysUntilDate } from "@/lib/usecases/employmentTimeline";

/**
 * Whose record the dialog is about.
 *
 * The system role travels with the target because this dialog is the one place an owner edits a person: the role
 * lives on `users` (`PATCH /api/users/{id}`), the contract on `employee_profiles` (`PUT /api/employee-profiles/{id}`),
 * and the form needs both halves to show one screen. `isActive`/`branchId` are carried only so the staff PATCH can
 * repeat them — that endpoint replaces the record, so omitting them would unassign the branch.
 */
export type EmployeeRecordTarget = {
  userId: string;
  fullName: string;
  role: string;
  isActive: boolean;
  branchId: string | null;
};

type ProfileForm = {
  role: AppRole;
  employmentType: EmploymentType;
  jobTitle: string;
  phone: string;
  dateOfBirth: string;
  startDate: string;
  probationEndDate: string;
  contractEndDate: string;
  note: string;
};

type Failure = { status: number; body: ServerErrorBody };

const INPUT_CLASS =
  "rounded-lg border border-slate-200 bg-surface px-2 py-2 text-sm text-slate-800 outline-none focus:border-primary";

/** The role a select can hold; a legacy `CHU` reads as `MANAGER` (`normalizeRole`), anything else as `EMPLOYEE`. */
function toFormRole(role: string): AppRole {
  const normalized = normalizeRole(role);

  return (APP_ROLES as readonly string[]).includes(normalized)
    ? (normalized as AppRole)
    : "EMPLOYEE";
}

/**
 * A stored record as the form's strings. `null` becomes `""` because an empty `<input type="date">` is the
 * documented way to say "not filled in" — the payload turns it back into `null` (`value || null`).
 */
function formOf(profile: EmployeeProfile | null, role: string): ProfileForm {
  return {
    role: toFormRole(role),
    employmentType:
      profile?.employment_type === "PROBATION" ? "PROBATION" : "OFFICIAL",
    jobTitle: profile?.job_title ?? "",
    phone: profile?.phone ?? "",
    dateOfBirth: profile?.date_of_birth ?? "",
    startDate: profile?.start_date ?? "",
    probationEndDate: profile?.probation_end_date ?? "",
    contractEndDate: profile?.contract_end_date ?? "",
    note: profile?.note ?? "",
  };
}

/**
 * Hồ sơ nhân sự of one account (SCRUM-105) — the "Hồ sơ" dialog on `/staff`.
 *
 * It owns the employment form and hands the face photo to `FacePhotoCapture`, which is the only part with its
 * own endpoint and its own permission. The dialog is deliberately the *only* place these fields are edited: the
 * row on `/staff` keeps its role/branch/status controls untouched, because those belong to
 * `PATCH /api/users/{id}` while a contract is a different record.
 *
 * Save is a single `PUT` for the whole record (the endpoint replaces rather than patches), and the photo is
 * offered only once the record exists — an upload points an existing row at an object.
 */
export default function EmployeeRecordDialog({
  target,
  profile,
  onClose,
  onSaved,
}: {
  target: EmployeeRecordTarget;
  profile: EmployeeProfile | null;
  onClose: () => void;
  onSaved: (profile: EmployeeProfile, appliedRole: AppRole | null) => void;
}) {
  const { t } = useLocale();
  const { profile: caller } = useProfile();
  const [saved, setSaved] = useState<EmployeeProfile | null>(profile);
  const [form, setForm] = useState<ProfileForm>(() =>
    formOf(profile, target.role),
  );
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [notice, setNotice] = useState("");

  /** Nobody changes their own role (`UpdateStaffUseCase` refuses it); the select says so instead of failing. */
  const roleLocked = caller?.id === target.userId;
  /** The same rule the API applies, so Save is disabled before a round trip that could only answer `400`. */
  const phoneInvalid =
    form.phone.trim().length > 0 && !isVietnamPhone(form.phone);

  function update(patch: Partial<ProfileForm>) {
    setForm((current) => ({ ...current, ...patch }));
    setNotice("");
  }

  async function submit() {
    if (phoneInvalid) {
      setFailure({
        status: 400,
        body: { error: t("staff.record.phoneInvalid") },
      });
      return;
    }

    setBusy(true);
    setFailure(null);
    setNotice("");

    try {
      const response = await fetch(`/api/employee-profiles/${target.userId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employment_type: form.employmentType,
          job_title: form.jobTitle.trim() || null,
          phone: form.phone.trim() || null,
          date_of_birth: form.dateOfBirth || null,
          start_date: form.startDate || null,
          probation_end_date: form.probationEndDate || null,
          contract_end_date: form.contractEndDate || null,
          note: form.note.trim() || null,
        }),
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as ServerErrorBody;

        setFailure({ status: response.status, body });
        return;
      }

      const stored = (await response.json()) as EmployeeProfile;
      const roleChanged = form.role !== toFormRole(target.role);

      // The contract is saved; the system role is a different record. `PATCH /api/users/{id}` replaces it, so the
      // current `is_active`/`branch_id` travel with it — omitting the branch would unassign the employee (SCRUM-63).
      if (roleChanged) {
        const staffResponse = await fetch(`/api/users/${target.userId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            role: form.role,
            is_active: target.isActive,
            branch_id: target.branchId,
          }),
        });

        if (!staffResponse.ok) {
          const body = (await staffResponse.json().catch(
            () => null,
          )) as ServerErrorBody;

          // The half that succeeded stays visible: the record was saved, the role was not.
          setSaved(stored);
          setNotice(t("staff.record.saved"));
          onSaved(stored, null);
          setFailure({ status: staffResponse.status, body });
          return;
        }
      }

      setSaved(stored);
      setNotice(t("staff.record.saved"));
      onSaved(stored, roleChanged ? form.role : null);
    } catch {
      setFailure({ status: 500, body: null });
    } finally {
      setBusy(false);
    }
  }

  // The day counts are derived, never stored: a probation deadline is a date, and "còn 12 ngày" is a sentence
  // about today (Asia/Bangkok) — the same derivation `/staff` shows in its cell.
  const probationDays = daysUntilDate(form.probationEndDate || null);
  const contractDays = daysUntilDate(form.contractEndDate || null);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-4 sm:items-center sm:p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("staff.record.dialogTitle")}
        className="flex max-h-[85dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-surface shadow-xl"
      >
        <header className="flex items-start justify-between gap-3 border-b border-slate-200/80 px-4 py-3">
          <div>
            <p className="text-sm font-semibold text-slate-900">
              {t("staff.record.dialogTitle")}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              {t("staff.record.dialogSubtitle", { name: target.fullName })}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("common.close")}
            className="rounded-lg p-2 text-slate-500 hover:bg-surface-muted"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 py-4">
          {failure && (
            <p className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {errorMessageFor(failure.status, failure.body, t)}
            </p>
          )}

          {notice && (
            <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
              {notice}
            </p>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              {t("staff.record.role")}
              <select
                value={form.role}
                disabled={roleLocked}
                onChange={(event) =>
                  update({ role: event.target.value as AppRole })
                }
                className={`${INPUT_CLASS} disabled:bg-surface-muted disabled:text-slate-500`}
              >
                {APP_ROLES.map((role) => (
                  <option key={role} value={role}>
                    {roleLabel(role, t)}
                  </option>
                ))}
              </select>
              {roleLocked && (
                <span className="text-[10px] text-slate-400">
                  {t("staff.record.roleLocked")}
                </span>
              )}
            </label>

            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              {t("staff.record.employmentType")}
              <select
                value={form.employmentType}
                onChange={(event) =>
                  update({
                    employmentType: event.target.value as EmploymentType,
                  })
                }
                className={INPUT_CLASS}
              >
                {EMPLOYMENT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {employmentTypeLabel(type, t)}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              {t("staff.record.jobTitle")}
              <input
                value={form.jobTitle}
                maxLength={120}
                onChange={(event) => update({ jobTitle: event.target.value })}
                className={INPUT_CLASS}
              />
            </label>

            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              {t("staff.record.phone")}
              <input
                value={form.phone}
                maxLength={40}
                inputMode="tel"
                placeholder={VIETNAM_PHONE_EXAMPLE}
                onChange={(event) => update({ phone: event.target.value })}
                className={INPUT_CLASS}
              />
              {phoneInvalid && (
                <span className="text-[10px] font-semibold text-rose-600">
                  {t("staff.record.phoneInvalid")}
                </span>
              )}
            </label>

            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              {t("staff.record.dateOfBirth")}
              <input
                type="date"
                value={form.dateOfBirth}
                onChange={(event) => update({ dateOfBirth: event.target.value })}
                className={INPUT_CLASS}
              />
            </label>


            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              {t("staff.record.startDate")}
              <input
                type="date"
                value={form.startDate}
                onChange={(event) => update({ startDate: event.target.value })}
                className={INPUT_CLASS}
              />
            </label>

            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              {t("staff.record.probationEndDate")}
              <input
                type="date"
                value={form.probationEndDate}
                onChange={(event) =>
                  update({ probationEndDate: event.target.value })
                }
                className={INPUT_CLASS}
              />
              {probationDays !== null && (
                <span
                  className={`text-[10px] font-semibold ${
                    probationDays < 0 ? "text-rose-600" : "text-amber-600"
                  }`}
                >
                  {probationDays < 0
                    ? t("staff.record.probationOver", {
                        days: Math.abs(probationDays),
                      })
                    : t("staff.record.probationHint", { days: probationDays })}
                </span>
              )}
            </label>

            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              {t("staff.record.contractEndDate")}
              <input
                type="date"
                value={form.contractEndDate}
                onChange={(event) =>
                  update({ contractEndDate: event.target.value })
                }
                className={INPUT_CLASS}
              />
              {contractDays !== null && (
                <span
                  className={`text-[10px] font-semibold ${
                    contractDays < 0 ? "text-rose-600" : "text-slate-500"
                  }`}
                >
                  {contractDays < 0
                    ? t("staff.record.contractOver", {
                        days: Math.abs(contractDays),
                      })
                    : t("staff.record.contractHint", { days: contractDays })}
                </span>
              )}
            </label>

            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 sm:col-span-2">
              {t("staff.record.note")}
              <textarea
                value={form.note}
                rows={2}
                maxLength={1000}
                onChange={(event) => update({ note: event.target.value })}
                className={INPUT_CLASS}
              />
            </label>
          </div>

          <FacePhotoCapture
            userId={target.userId}
            path={saved?.face_photo_path ?? null}
            enabled={saved !== null}
            disabledHint={t("staff.record.photoSaveFirst")}
            onChanged={(stored) => {
              setSaved(stored);
              onSaved(stored, null);
            }}
          />
        </div>

        <footer className="flex flex-wrap justify-end gap-2 border-t border-slate-200/80 px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-10 items-center rounded-lg border border-slate-200/80 px-3 text-sm font-medium text-slate-600 hover:bg-surface-muted"
          >
            {t("common.cancel")}
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={busy || phoneInvalid}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-primary px-3 text-sm font-semibold text-white hover:bg-primary-strong disabled:opacity-60"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {busy ? t("staff.record.saving") : t("staff.record.save")}
          </button>
        </footer>
      </div>
    </div>
  );
}

