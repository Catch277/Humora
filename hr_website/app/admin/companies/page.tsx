"use client";

import { useEffect, useState } from "react";
import { Building2, Loader2, RefreshCw, Search, TriangleAlert } from "lucide-react";

import AdminPill, { companyStatusTone } from "@/components/admin/AdminPill";
import { readErrorMessage } from "@/components/admin/adminApi";
import CrmModal, { CrmCancel } from "@/components/CrmModal";
import { useLocale } from "@/components/LocaleProvider";
import {
  PLATFORM_COMPANY_STATUSES,
  type PlatformCompany,
  type PlatformCompanyStatus,
} from "@/lib/domain/entities/PlatformCompany";
import { formatDateTime, formatNumber } from "@/lib/i18n/format";
import { companyStatusLabel } from "@/lib/i18n/labels";
import type { Locale } from "@/lib/i18n/locales";
import type { Translate } from "@/lib/i18n/translate";

type LoadState = { key: string; items: PlatformCompany[] | null; error: string };

/**
 * Requirement #6 of the platform ticket: which companies use the platform, how many employees they have and
 * whether they are still active (SCRUM-112).
 *
 * Every number comes from `platform_company_overview()`, a guarded definer function — the tenant RLS is
 * untouched, so this screen cannot become a second way into a company's data. Opening a drawer writes a
 * `VIEW_COMPANY` row to the audit log, which is requirement #8.
 */
export default function AdminCompaniesPage() {
  const { t, locale } = useLocale();
  const [status, setStatus] = useState<"" | PlatformCompanyStatus>("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [version, setVersion] = useState(0);
  const [selected, setSelected] = useState<PlatformCompany | null>(null);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [notice, setNotice] = useState("");

  const filterKey = `${status}|${search}|${version}`;
  const [result, setResult] = useState<LoadState | null>(null);

  useEffect(() => {
    let cancelled = false;
    const query = new URLSearchParams();

    if (status) {
      query.set("status", status);
    }

    if (search.trim()) {
      query.set("search", search.trim());
    }

    fetch(`/api/admin/companies?${query.toString()}`, { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(await readErrorMessage(response, t("admin.loadFailed")));
        }

        return (await response.json()) as PlatformCompany[];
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
  }, [filterKey, search, status, t]);

  const state = result?.key === filterKey ? result : null;
  const items = state?.items ?? null;
  const error = state?.error ?? "";
  const loading = state === null;

  function refresh() {
    setVersion((value) => value + 1);
  }

  function openCompany(company: PlatformCompany) {
    setSelected(company);
    setNote(company.status_note ?? "");
    setSaveError("");
    setNotice("");

    // Requirement #8: who looked at which company's data. Fire-and-forget on purpose — a log that cannot be
    // written must not stop an admin from reading the drawer.
    void fetch("/api/admin/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "VIEW_COMPANY",
        entityType: "organization",
        entityId: company.id,
        entityLabel: company.name,
      }),
    }).catch(() => undefined);
  }

  async function changeStatus(next: PlatformCompanyStatus) {
    if (!selected || saving) {
      return;
    }

    setSaving(true);
    setSaveError("");

    try {
      const response = await fetch(
        `/api/admin/companies/${selected.id}/status`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: next, note: note.trim() || null }),
        },
      );

      if (!response.ok) {
        setSaveError(
          await readErrorMessage(response, t("admin.companies.saveFailed")),
        );
        return;
      }

      setSelected(null);
      setNotice(t("admin.companies.saved"));
      refresh();
    } catch {
      setSaveError(t("admin.companies.saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">
            {t("admin.companies.title")}
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            {t("admin.companies.subtitle")}
          </p>
          {items && (
            <p className="mt-1 text-[11px] font-medium text-primary">
              {t("admin.companies.count", { count: items.length })}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              setSearch(searchInput);
            }}
            className="flex items-center gap-2"
          >
            <label className="relative">
              <span className="sr-only">{t("admin.search")}</span>
              <Search
                size={14}
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder={t("admin.companies.searchPlaceholder")}
                className="h-9 w-52 rounded-lg border border-slate-200 bg-surface pl-8 pr-3 text-xs text-slate-700 outline-none focus:border-primary sm:w-64"
              />
            </label>
            <button
              type="submit"
              className="h-9 rounded-lg border border-slate-200 bg-surface px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-surface-muted"
            >
              {t("admin.search")}
            </button>
          </form>

          <button
            type="button"
            onClick={refresh}
            title={t("admin.refresh")}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-surface text-slate-500 transition-colors hover:bg-surface-muted hover:text-slate-800"
          >
            <RefreshCw size={15} aria-hidden="true" />
            <span className="sr-only">{t("admin.refresh")}</span>
          </button>
        </div>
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
        {PLATFORM_COMPANY_STATUSES.map((value) => (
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
            {companyStatusLabel(value, t)}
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
          <Building2 size={22} aria-hidden="true" className="text-slate-300" />
          {t("admin.empty")}
        </p>
      ) : (
        <CompanyTable items={items} locale={locale} t={t} onOpen={openCompany} />
      )}


      {selected && (
        <CrmModal
          wide
          title={t("admin.companies.detailTitle")}
          description={selected.name}
          error={saveError || undefined}
          busy={saving}
          onClose={() => setSelected(null)}
          footer={
            <>
              <CrmCancel
                label={t("admin.close")}
                onClick={() => setSelected(null)}
                disabled={saving}
              />
              {PLATFORM_COMPANY_STATUSES.filter(
                (value) => value !== selected.status,
              ).map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => void changeStatus(value)}
                  disabled={saving}
                  className={`rounded-lg border px-3.5 py-2.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                    value === "CLOSED"
                      ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                      : value === "SUSPENDED"
                        ? "border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100"
                        : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                  }`}
                >
                  {companyStatusLabel(value, t)}
                </button>
              ))}
            </>
          }
        >
          <dl className="grid gap-2 text-xs sm:grid-cols-2">
            <Detail label={t("admin.companies.owner")}>
              {selected.owner_name || t("admin.companies.noOwner")}
            </Detail>
            <Detail label={t("admin.companies.ownerEmail")}>
              {selected.owner_email || "—"}
            </Detail>
            <Detail label={t("admin.companies.employees")}>
              {formatNumber(selected.employees, locale)}
            </Detail>
            <Detail label={t("admin.companies.managers")}>
              {formatNumber(selected.managers, locale)}
            </Detail>
            <Detail label={t("admin.companies.owners")}>
              {formatNumber(selected.owners, locale)}
            </Detail>
            <Detail label={t("admin.companies.leads")}>
              {formatNumber(selected.leads, locale)}
            </Detail>
            <Detail label={t("admin.companies.openSupport")}>
              {formatNumber(selected.open_support, locale)}
            </Detail>
            <Detail label={t("admin.companies.lastActivity")}>
              {formatDateTime(selected.last_activity_at, locale, "—")}
            </Detail>
            <Detail label={t("admin.companies.created")}>
              {formatDateTime(selected.created_at, locale)}
            </Detail>
            <Detail label={t("admin.companies.status")}>
              <AdminPill
                label={companyStatusLabel(selected.status, t)}
                tone={companyStatusTone(selected.status)}
              />
            </Detail>
          </dl>

          <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
            {t("admin.companies.note")}
            <input
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={500}
              className="w-full rounded-xl border border-slate-200 bg-surface px-3 py-2 text-xs text-slate-800 outline-none focus:border-primary"
            />
          </label>

          <p className="rounded-xl bg-surface-muted px-3 py-2 text-[11px] leading-relaxed text-slate-500">
            {t("admin.companies.statusHint")}
          </p>
        </CrmModal>
      )}
    </div>
  );
}

function CompanyTable({
  items,
  locale,
  t,
  onOpen,
}: {
  items: PlatformCompany[];
  locale: Locale;
  t: Translate;
  onOpen: (company: PlatformCompany) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-surface">
      <table className="w-full min-w-[720px] border-collapse text-left text-xs">
        <thead>
          <tr className="border-b border-slate-200/80 text-[10px] uppercase tracking-wide text-slate-400">
            <th className="whitespace-nowrap px-4 py-3 font-semibold">
              {t("admin.companies.name")}
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-semibold">
              {t("admin.companies.owner")}
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-semibold">
              {t("admin.companies.employees")}
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-semibold">
              {t("admin.companies.openSupport")}
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-semibold">
              {t("admin.companies.status")}
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-semibold">
              {t("admin.companies.created")}
            </th>
            <th className="px-4 py-3" />
          </tr>
        </thead>
        <tbody>
          {items.map((company) => (
            <tr
              key={company.id}
              className="border-b border-slate-100 last:border-0 hover:bg-surface-muted/60"
            >
              <td className="px-4 py-3 font-semibold text-slate-800">
                {company.name}
              </td>
              <td className="px-4 py-3">
                <p className="text-slate-700">
                  {company.owner_name || t("admin.companies.noOwner")}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {company.owner_email || "—"}
                </p>
              </td>
              <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                {formatNumber(company.employees, locale)}
              </td>
              <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                {formatNumber(company.open_support, locale)}
              </td>
              <td className="px-4 py-3">
                <AdminPill
                  label={companyStatusLabel(company.status, t)}
                  tone={companyStatusTone(company.status)}
                />
              </td>
              <td className="whitespace-nowrap px-4 py-3 text-slate-500">
                {formatDateTime(company.created_at, locale)}
              </td>
              <td className="px-4 py-3 text-right">
                <button
                  type="button"
                  onClick={() => onOpen(company)}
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
