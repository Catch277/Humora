"use client";

import { useEffect, useState } from "react";
import { LifeBuoy, Loader2, RefreshCw, TriangleAlert } from "lucide-react";

import AdminPill, { supportStatusTone } from "@/components/admin/AdminPill";
import { readErrorMessage } from "@/components/admin/adminApi";
import CrmModal, { CrmCancel, CrmSubmit } from "@/components/CrmModal";
import { useLocale } from "@/components/LocaleProvider";
import {
  PLATFORM_SUPPORT_STATUSES,
  type PlatformSupportRequest,
  type PlatformSupportStatus,
} from "@/lib/domain/entities/PlatformSupportRequest";
import { formatDateTime } from "@/lib/i18n/format";
import { platformSupportStatusLabel } from "@/lib/i18n/labels";

type LoadState = {
  key: string;
  items: PlatformSupportRequest[] | null;
  error: string;
};

/**
 * Requirement "support function within the app", seen from the platform side (SCRUM-111): one queue for
 * every company, with the company name on each row so the person answering knows who is asking.
 *
 * The status change goes through a guarded SQL function that stamps who answered, writes the audit entry
 * and tells that organization's owner — three effects one click should not be able to separate.
 */
export default function AdminSupportPage() {
  const { t, locale } = useLocale();
  const [status, setStatus] = useState<"" | PlatformSupportStatus>("");
  const [version, setVersion] = useState(0);
  const [selected, setSelected] = useState<PlatformSupportRequest | null>(null);
  const [resolution, setResolution] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [notice, setNotice] = useState("");

  const filterKey = `${status}|${version}`;
  const [result, setResult] = useState<LoadState | null>(null);

  useEffect(() => {
    let cancelled = false;
    const query = new URLSearchParams();

    if (status) {
      query.set("status", status);
    }

    fetch(`/api/admin/support?${query.toString()}`, { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(await readErrorMessage(response, t("admin.loadFailed")));
        }

        return (await response.json()) as PlatformSupportRequest[];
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
  }, [filterKey, status, t]);

  const state = result?.key === filterKey ? result : null;
  const items = state?.items ?? null;
  const error = state?.error ?? "";
  const loading = state === null;

  function refresh() {
    setVersion((value) => value + 1);
  }

  function openRequest(request: PlatformSupportRequest) {
    setSelected(request);
    setResolution(request.resolution ?? "");
    setSaveError("");
    setNotice("");
  }

  async function save(next: PlatformSupportStatus) {
    if (!selected || saving) {
      return;
    }

    setSaving(true);
    setSaveError("");

    try {
      const response = await fetch(`/api/admin/support/${selected.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: next,
          resolution: resolution.trim() || null,
        }),
      });

      if (!response.ok) {
        setSaveError(
          await readErrorMessage(response, t("admin.support.saveFailed")),
        );
        return;
      }

      setSelected(null);
      setNotice(t("admin.support.saved"));
      refresh();
    } catch {
      setSaveError(t("admin.support.saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">
            {t("admin.support.title")}
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            {t("admin.support.subtitle")}
          </p>
        </div>
        <button
          type="button"
          onClick={refresh}
          title={t("admin.refresh")}
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-surface text-slate-500 transition-colors hover:bg-surface-muted hover:text-slate-800"
        >
          <RefreshCw size={15} aria-hidden="true" />
          <span className="sr-only">{t("admin.refresh")}</span>
        </button>
      </header>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setStatus("")}
          aria-pressed={status === ""}
          className={`rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-colors ${
            status === ""
              ? "border-primary bg-blue-50 text-primary"
              : "border-slate-200 bg-surface text-slate-600 hover:bg-surface-muted"
          }`}
        >
          {t("admin.filter.all")}
        </button>
        {PLATFORM_SUPPORT_STATUSES.map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => setStatus(value)}
            aria-pressed={status === value}
            className={`rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-colors ${
              status === value
                ? "border-primary bg-blue-50 text-primary"
                : "border-slate-200 bg-surface text-slate-600 hover:bg-surface-muted"
            }`}
          >
            {platformSupportStatusLabel(value, t)}
          </button>
        ))}
      </div>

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
          <LifeBuoy size={22} aria-hidden="true" className="text-slate-300" />
          {t("admin.support.empty")}
        </p>
      ) : (

        <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-surface">
          <table className="w-full min-w-[720px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200/80 text-[10px] uppercase tracking-wide text-slate-400">
                <th className="whitespace-nowrap px-4 py-3 font-semibold">
                  {t("admin.support.company")}
                </th>
                <th className="whitespace-nowrap px-4 py-3 font-semibold">
                  {t("admin.support.subject")}
                </th>
                <th className="whitespace-nowrap px-4 py-3 font-semibold">
                  {t("admin.support.requester")}
                </th>
                <th className="whitespace-nowrap px-4 py-3 font-semibold">
                  {t("admin.support.status")}
                </th>
                <th className="whitespace-nowrap px-4 py-3 font-semibold">
                  {t("admin.support.created")}
                </th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {items.map((request) => (
                <tr
                  key={request.id}
                  className="border-b border-slate-100 last:border-0 hover:bg-surface-muted/60"
                >
                  <td className="px-4 py-3 font-semibold text-slate-800">
                    {request.organization_name}
                  </td>
                  <td className="max-w-[18rem] px-4 py-3 text-slate-700">
                    <p className="truncate" title={request.subject}>
                      {request.subject}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-slate-700">{request.user_name}</p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {request.user_email || "—"}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <AdminPill
                      label={platformSupportStatusLabel(request.status, t)}
                      tone={supportStatusTone(request.status)}
                    />
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-500">
                    {formatDateTime(request.created_at, locale)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => openRequest(request)}
                      className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition-colors hover:border-primary hover:text-primary"
                    >
                      {t("admin.open")}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}


      {selected && (
        <CrmModal
          wide
          title={t("admin.support.detailTitle")}
          description={`${selected.organization_name} · ${formatDateTime(selected.created_at, locale)}`}
          error={saveError || undefined}
          busy={saving}
          onClose={() => setSelected(null)}
          footer={
            <>
              <CrmCancel
                label={t("common.cancel")}
                onClick={() => setSelected(null)}
                disabled={saving}
              />
              {selected.status !== "IN_PROGRESS" && selected.status !== "ANSWERED" && (
                <button
                  type="button"
                  onClick={() => void save("IN_PROGRESS")}
                  disabled={saving}
                  className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-700 transition-colors hover:bg-amber-100 disabled:opacity-50"
                >
                  {t("admin.support.setInProgress")}
                </button>
              )}
              {selected.status !== "CLOSED" && (
                <button
                  type="button"
                  onClick={() => void save("CLOSED")}
                  disabled={saving}
                  className="rounded-lg border border-slate-200 bg-surface px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-surface-muted disabled:opacity-50"
                >
                  {t("admin.support.markClosed")}
                </button>
              )}
              {selected.status !== "ANSWERED" && (
                <CrmSubmit
                  label={t("admin.support.markAnswered")}
                  busy={saving}
                  onClick={() => void save("ANSWERED")}
                />
              )}
            </>
          }
        >
          <dl className="grid gap-2 text-xs sm:grid-cols-2">
            <Detail label={t("admin.support.company")}>
              {selected.organization_name}
            </Detail>
            <Detail label={t("admin.support.requester")}>
              {selected.user_name} · {selected.user_email || "—"}
            </Detail>
            <Detail label={t("admin.support.status")}>
              {platformSupportStatusLabel(selected.status, t)}
            </Detail>
            <Detail label={t("admin.support.created")}>
              {formatDateTime(selected.created_at, locale)}
            </Detail>
          </dl>

          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              {t("admin.support.message")}
            </p>
            <p className="mt-1 whitespace-pre-line rounded-xl bg-surface-muted px-3 py-2 text-xs leading-relaxed text-slate-700">
              {selected.message}
            </p>
          </div>

          <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
            {t("admin.support.resolution")}
            <textarea
              value={resolution}
              onChange={(event) => setResolution(event.target.value)}
              rows={4}
              maxLength={2000}
              placeholder={t("admin.support.resolutionPlaceholder")}
              className="w-full rounded-xl border border-slate-200 bg-surface px-3 py-2 text-xs text-slate-800 outline-none focus:border-primary"
            />
          </label>
        </CrmModal>
      )}
    </div>
  );
}

function Detail({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
        {label}
      </dt>
      <dd className="mt-0.5 break-words text-slate-800">{children}</dd>
    </div>
  );
}
