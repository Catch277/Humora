"use client";

import { Loader2, TriangleAlert, UserPlus, X } from "lucide-react";
import { useState } from "react";

import { useLocale } from "@/components/LocaleProvider";
import { roleLabel } from "@/lib/accessPolicy";
import {
  INVITE_ROLES,
  type InviteRole,
} from "@/lib/domain/entities/OrganizationInvite";
import { errorMessageFor, type ServerErrorBody } from "@/lib/i18n/serverMessages";

type Failure = { status: number; body: ServerErrorBody };

/**
 * "Gắn tài khoản" (SCRUM-106): attaches a login that already exists — the one that works on the phone but does not
 * show up in the staff list — to the organization.
 *
 * It asks for an **email** rather than offering a picker because the account is exactly the row this session cannot
 * read: an unattached account is invisible to RLS, so the owner is the only one who knows who it is. The role is an
 * `InviteRole` (`EMPLOYEE`/`MANAGER`); `OWNER` is never granted from here.
 */
export default function AttachStaffDialog({
  onClose,
  onAttached,
}: {
  onClose: () => void;
  onAttached: (fullName: string) => void;
}) {
  const { t } = useLocale();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<InviteRole>("EMPLOYEE");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);

  async function submit() {
    setBusy(true);
    setFailure(null);

    try {
      const response = await fetch("/api/organizations/accounts/attach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), role }),
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as ServerErrorBody;

        setFailure({ status: response.status, body });
        return;
      }

      const data = (await response.json()) as { full_name?: string };

      onAttached(data.full_name ?? email.trim());
    } catch {
      setFailure({ status: 500, body: null });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-4 sm:items-center sm:p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("staff.attach.title")}
        className="flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-surface shadow-xl"
      >
        <header className="flex items-start justify-between gap-3 border-b border-slate-200/80 px-4 py-3">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-primary">
              <UserPlus size={18} />
            </span>
            <div>
              <p className="text-sm font-semibold text-slate-900">
                {t("staff.attach.title")}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                {t("staff.attach.hint")}
              </p>
            </div>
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

          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
            {t("staff.attach.email")}
            <input
              type="email"
              value={email}
              inputMode="email"
              autoComplete="email"
              placeholder="nhanvien@congty.vn"
              onChange={(event) => setEmail(event.target.value)}
              className="rounded-lg border border-slate-200 bg-surface px-2 py-2 text-sm text-slate-800 outline-none focus:border-primary"
            />
          </label>

          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
            {t("staff.attach.role")}
            <select
              value={role}
              onChange={(event) => setRole(event.target.value as InviteRole)}
              className="rounded-lg border border-slate-200 bg-surface px-2 py-2 text-sm text-slate-800 outline-none focus:border-primary"
            >
              {INVITE_ROLES.map((option) => (
                <option key={option} value={option}>
                  {roleLabel(option, t)}
                </option>
              ))}
            </select>
          </label>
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
            disabled={busy || email.trim().length === 0}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-primary px-3 text-sm font-semibold text-white hover:bg-primary-strong disabled:opacity-60"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <UserPlus className="h-4 w-4" />
            )}
            {busy ? t("staff.attach.saving") : t("staff.attach.submit")}
          </button>
        </footer>
      </div>
    </div>
  );
}
