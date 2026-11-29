"use client";

import { useEffect, useState } from "react";
import { Loader2, ShieldCheck, Trash2, TriangleAlert } from "lucide-react";

import { readErrorMessage } from "@/components/admin/adminApi";
import ConfirmDialog from "@/components/ConfirmDialog";
import { useLocale } from "@/components/LocaleProvider";
import { useProfile } from "@/components/ProfileProvider";
import type { PlatformAdmin } from "@/lib/domain/entities/PlatformAdmin";
import { formatDateTime } from "@/lib/i18n/format";
import { roleLabel } from "@/lib/accessPolicy";

type LoadState = { key: string; items: PlatformAdmin[] | null; error: string };

/**
 * Requirement #1 of the platform ticket, made usable: who is on the list, and how another account joins it
 * (SCRUM-109).
 *
 * The privilege is not a company role, and the screen says so: a `MANAGER` here is still only a manager of
 * their own company. Appointing is by sign-in address, because the database resolves it against
 * `auth.users` — there is no list of "candidate accounts" a session may read.
 */
export default function AdminAdminsPage() {
  const { t, locale } = useLocale();
  const { profile } = useProfile();
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<LoadState | null>(null);
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState<PlatformAdmin | null>(null);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState("");

  const filterKey = String(version);

  useEffect(() => {
    let cancelled = false;

    fetch("/api/admin/admins", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(await readErrorMessage(response, t("admin.loadFailed")));
        }

        return (await response.json()) as PlatformAdmin[];
      })
      .then((items) => {
        if (!cancelled) {
          setResult({ key: filterKey, items, error: "" });
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setResult({
            key: filterKey,
            items: null,
            error:
              error instanceof Error ? error.message : t("admin.loadFailed"),
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [filterKey, t]);

  const state = result?.key === filterKey ? result : null;
  const items = state?.items ?? null;
  const error = state?.error ?? "";
  const loading = state === null;

  async function addAdmin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submitting) {
      return;
    }

    setSubmitting(true);
    setFormError("");
    setNotice("");

    try {
      const response = await fetch("/api/admin/admins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), note: note.trim() || null }),
      });

      if (!response.ok) {
        setFormError(
          await readErrorMessage(response, t("admin.admins.addFailed")),
        );
        return;
      }

      setEmail("");
      setNote("");
      setNotice(t("admin.admins.added"));
      setVersion((value) => value + 1);
    } catch {
      setFormError(t("admin.admins.addFailed"));
    } finally {
      setSubmitting(false);
    }
  }

  async function removeAdmin() {
    if (!pending || removing) {
      return;
    }

    setRemoving(true);
    setRemoveError("");

    try {
      const response = await fetch(`/api/admin/admins/${pending.user_id}`, {
        method: "DELETE",
      });

      if (!response.ok) {
        setRemoveError(
          await readErrorMessage(response, t("admin.admins.removeFailed")),
        );
        return;
      }

      setPending(null);
      setNotice(t("admin.admins.removed"));
      setVersion((value) => value + 1);
    } catch {
      setRemoveError(t("admin.admins.removeFailed"));
    } finally {
      setRemoving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="text-lg font-semibold text-slate-900">
          {t("admin.admins.title")}
        </h1>
        <p className="mt-1 text-xs text-slate-500">{t("admin.admins.hint")}</p>
      </header>

      <form
        onSubmit={(event) => void addAdmin(event)}
        className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-surface p-4"
      >
        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
          {t("admin.admins.add")}
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
            {t("admin.admins.email")}
            <input
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="ten@congty.vn"
              className="h-10 w-full rounded-xl border border-slate-200 bg-surface px-3 text-xs text-slate-800 outline-none focus:border-primary"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
            {t("admin.admins.note")}
            <input
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={200}
              className="h-10 w-full rounded-xl border border-slate-200 bg-surface px-3 text-xs text-slate-800 outline-none focus:border-primary"
            />
          </label>
        </div>

        {formError && (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
          >
            <TriangleAlert size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
            {formError}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex w-fit items-center gap-2 rounded-lg bg-primary px-3.5 py-2.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-primary-strong disabled:opacity-50"
        >
          {submitting && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}
          {t("admin.admins.add")}
        </button>
      </form>

      {notice && (
        <p
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700"
        >
          {notice}
        </p>
      )}

      {error ? (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
        >
          <TriangleAlert size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      ) : loading ? (
        <p className="flex items-center gap-2 px-1 py-6 text-xs text-slate-500">
          <Loader2 size={14} className="animate-spin" aria-hidden="true" />
          {t("admin.loading")}
        </p>
      ) : !items || items.length === 0 ? (
        <p className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-slate-300 bg-surface px-4 py-10 text-center text-xs text-slate-500">
          <ShieldCheck size={22} aria-hidden="true" className="text-slate-300" />
          {t("admin.admins.empty")}
        </p>
      ) : (

        <ul className="flex flex-col divide-y divide-slate-100 rounded-2xl border border-slate-200/80 bg-surface">
          {items.map((admin) => {
            const isSelf = admin.user_id === profile?.id;

            return (
              <li
                key={admin.user_id}
                className="flex flex-wrap items-center gap-3 px-4 py-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-slate-800">
                    {admin.full_name || admin.email || admin.user_id}
                    {isSelf && (
                      <span className="ml-2 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-primary">
                        {t("admin.admins.you")}
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-slate-500">
                    {admin.email || "—"}
                    {admin.role ? ` · ${roleLabel(admin.role, t)}` : ""}
                    {admin.organization_name ? ` · ${admin.organization_name}` : ""}
                  </p>
                  {admin.note && (
                    <p className="mt-1 text-[11px] text-slate-500">{admin.note}</p>
                  )}
                </div>
                <p className="text-[11px] text-slate-400">
                  {formatDateTime(admin.created_at, locale)}
                </p>
                <button
                  type="button"
                  disabled={isSelf}
                  onClick={() => {
                    setRemoveError("");
                    setPending(admin);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 transition-colors hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Trash2 size={13} aria-hidden="true" />
                  {t("admin.admins.remove")}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {pending && (
        <ConfirmDialog
          title={t("admin.admins.removeTitle")}
          description={t("admin.admins.removeMessage", {
            name: pending.full_name || pending.email || pending.user_id,
          })}
          confirmLabel={t("admin.admins.remove")}
          error={removeError || undefined}
          busy={removing}
          tone="danger"
          onConfirm={() => void removeAdmin()}
          onCancel={() => setPending(null)}
        />
      )}
    </div>
  );
}

