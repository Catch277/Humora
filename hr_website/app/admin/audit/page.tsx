"use client";

import { useEffect, useState } from "react";
import { Loader2, RefreshCw, ScrollText, TriangleAlert } from "lucide-react";

import { readErrorMessage } from "@/components/admin/adminApi";
import { useLocale } from "@/components/LocaleProvider";
import type { PlatformAdminAction } from "@/lib/domain/entities/PlatformAdminAction";
import { formatDateTime } from "@/lib/i18n/format";
import { platformActionLabel } from "@/lib/i18n/labels";

type LoadState = {
  key: string;
  items: PlatformAdminAction[] | null;
  error: string;
};

/**
 * Requirement #8 of the platform ticket: who viewed or changed which company's data (SCRUM-111).
 *
 * The table is append-only — no UPDATE/DELETE policy, no write grant — and the admin's name is joined at
 * read time, so renaming an account does not rewrite history. A code this build does not know renders
 * itself (`platformActionLabel`), which is what keeps a newer script from blanking the screen.
 */
export default function AdminAuditPage() {
  const { t, locale } = useLocale();
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<LoadState | null>(null);
  const filterKey = String(version);

  useEffect(() => {
    let cancelled = false;

    fetch("/api/admin/actions?limit=200", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(await readErrorMessage(response, t("admin.loadFailed")));
        }

        return (await response.json()) as PlatformAdminAction[];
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

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">
            {t("admin.audit.title")}
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            {t("admin.audit.subtitle")}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setVersion((value) => value + 1)}
          title={t("admin.refresh")}
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-surface text-slate-500 transition-colors hover:bg-surface-muted hover:text-slate-800"
        >
          <RefreshCw size={15} aria-hidden="true" />
          <span className="sr-only">{t("admin.refresh")}</span>
        </button>
      </header>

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
          <ScrollText size={22} aria-hidden="true" className="text-slate-300" />
          {t("admin.audit.empty")}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-surface">
          <table className="w-full min-w-[640px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200/80 text-[10px] uppercase tracking-wide text-slate-400">
                <th className="whitespace-nowrap px-4 py-3 font-semibold">
                  {t("admin.audit.admin")}
                </th>
                <th className="whitespace-nowrap px-4 py-3 font-semibold">
                  {t("admin.audit.action")}
                </th>
                <th className="whitespace-nowrap px-4 py-3 font-semibold">
                  {t("admin.audit.entity")}
                </th>
                <th className="whitespace-nowrap px-4 py-3 font-semibold">
                  {t("admin.audit.time")}
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((entry) => (
                <tr
                  key={entry.id}
                  className="border-b border-slate-100 last:border-0"
                >
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-800">
                      {entry.admin_name || entry.admin_email || entry.admin_user_id}
                    </p>
                    {entry.admin_email && entry.admin_name && (
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {entry.admin_email}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {platformActionLabel(entry.action, t)}
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    <p>{entry.entity_label || entry.entity_id || "—"}</p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      {entry.entity_type}
                    </p>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-500">
                    {formatDateTime(entry.created_at, locale)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
