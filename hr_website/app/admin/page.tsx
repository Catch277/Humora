"use client";

import { useEffect, useState } from "react";
import { Inbox, Loader2, RefreshCw, Search, TriangleAlert } from "lucide-react";

import AdminPill, { inquiryStatusTone } from "@/components/admin/AdminPill";
import { readErrorMessage } from "@/components/admin/adminApi";
import CrmModal, { CrmCancel, CrmSubmit } from "@/components/CrmModal";
import { useLocale } from "@/components/LocaleProvider";
import {
  PLATFORM_INQUIRY_STATUSES,
  type PlatformInquiry,
  type PlatformInquiryList,
  type PlatformInquiryStatus,
} from "@/lib/domain/entities/PlatformInquiry";
import { formatDateTime } from "@/lib/i18n/format";
import { inquiryStatusLabel, inquiryTopicLabel } from "@/lib/i18n/labels";
import { mailtoUrl } from "@/lib/usecases/gmailLinks";

type LoadState = {
  key: string;
  data: PlatformInquiryList | null;
  error: string;
};

/**
 * The landing form's inbox (SCRUM-110) — requirement #4/#2 of the platform ticket: a list of questions,
 * filtered by status, marked answered or closed.
 *
 * Filtering and counting happen on the server: `counts` is computed over the whole inbox, so a filter can
 * never promise a number the list is not showing. The detail dialog is where the decision is made, and the
 * note is internal (the customer never sees it).
 */
export default function AdminInboxPage() {
  const { t, locale } = useLocale();
  const [status, setStatus] = useState<"" | PlatformInquiryStatus>("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [version, setVersion] = useState(0);
  const [selected, setSelected] = useState<PlatformInquiry | null>(null);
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

    fetch(`/api/admin/inquiries?${query.toString()}`, { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(
            await readErrorMessage(response, t("admin.loadFailed")),
          );
        }

        return (await response.json()) as PlatformInquiryList;
      })
      .then((data) => {
        if (!cancelled) {
          setResult({ key: filterKey, data, error: "" });
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setResult({
            key: filterKey,
            data: null,
            error: error instanceof Error ? error.message : t("admin.loadFailed"),
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [filterKey, search, status, t]);

  const state = result?.key === filterKey ? result : null;
  const data = state?.data ?? null;
  const error = state?.error ?? "";
  const loading = state === null;
  const counts = data?.counts;
  const total = counts ? counts.NEW + counts.ANSWERED + counts.CLOSED : 0;

  function refresh() {
    setVersion((value) => value + 1);
  }

  function openInquiry(inquiry: PlatformInquiry) {
    setSelected(inquiry);
    setNote(inquiry.note ?? "");
    setSaveError("");
    setNotice("");
  }

  async function save(next: PlatformInquiryStatus) {
    if (!selected || saving) {
      return;
    }

    setSaving(true);
    setSaveError("");

    try {
      const response = await fetch(`/api/admin/inquiries/${selected.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next, note: note.trim() || null }),
      });

      if (!response.ok) {
        setSaveError(
          await readErrorMessage(response, t("admin.inquiries.saveFailed")),
        );
        return;
      }

      setSelected(null);
      setNotice(t("admin.inquiries.saved"));
      refresh();
    } catch {
      setSaveError(t("admin.inquiries.saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">
            {t("admin.inquiries.title")}
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            {t("admin.inquiries.subtitle")}
          </p>
        </div>

        <div className="flex items-center gap-2">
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
                placeholder={t("admin.searchPlaceholder")}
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
        <FilterChip
          active={status === ""}
          label={t("admin.filter.all")}
          count={counts ? total : null}
          onClick={() => setStatus("")}
        />
        {PLATFORM_INQUIRY_STATUSES.map((value) => (
          <FilterChip
            key={value}
            active={status === value}
            label={inquiryStatusLabel(value, t)}
            count={counts ? counts[value] : null}
            onClick={() => setStatus(value)}
          />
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
      ) : !data || data.items.length === 0 ? (
        <p className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-slate-300 bg-surface px-4 py-10 text-center text-xs text-slate-500">
          <Inbox size={22} aria-hidden="true" className="text-slate-300" />
          {t("admin.empty")}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-surface">
          <table className="w-full min-w-[640px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200/80 text-[10px] uppercase tracking-wide text-slate-400">
                <th className="whitespace-nowrap px-4 py-3 font-semibold">
                  {t("admin.inquiries.from")}
                </th>
                <th className="whitespace-nowrap px-4 py-3 font-semibold">
                  {t("admin.inquiries.company")}
                </th>
                <th className="whitespace-nowrap px-4 py-3 font-semibold">
                  {t("admin.inquiries.topic")}
                </th>
                <th className="whitespace-nowrap px-4 py-3 font-semibold">
                  {t("admin.inquiries.status")}
                </th>
                <th className="whitespace-nowrap px-4 py-3 font-semibold">
                  {t("admin.inquiries.received")}
                </th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {data.items.map((inquiry) => (
                <tr
                  key={inquiry.id}
                  className="border-b border-slate-100 last:border-0 hover:bg-surface-muted/60"
                >
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-800">{inquiry.name}</p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {inquiry.email}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {inquiry.company_name || "—"}
                  </td>
                  <td className="px-4 py-3">
                    <AdminPill label={inquiryTopicLabel(inquiry.topic, t)} />
                  </td>
                  <td className="px-4 py-3">
                    <AdminPill
                      label={inquiryStatusLabel(inquiry.status, t)}
                      tone={inquiryStatusTone(inquiry.status)}
                    />
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-500">
                    {formatDateTime(inquiry.received_at, locale)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => openInquiry(inquiry)}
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
          title={t("admin.inquiries.detailTitle")}
          description={`${selected.name} · ${formatDateTime(selected.received_at, locale)}`}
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
              {selected.status !== "NEW" && (
                <button
                  type="button"
                  onClick={() => void save("NEW")}
                  disabled={saving}
                  className="rounded-lg border border-slate-200 bg-surface px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-surface-muted disabled:opacity-50"
                >
                  {t("admin.inquiries.reopen")}
                </button>
              )}
              {selected.status !== "CLOSED" && (
                <button
                  type="button"
                  onClick={() => void save("CLOSED")}
                  disabled={saving}
                  className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 disabled:opacity-50"
                >
                  {t("admin.inquiries.markClosed")}
                </button>
              )}
              {selected.status !== "ANSWERED" && (
                <CrmSubmit
                  label={t("admin.inquiries.markAnswered")}
                  busy={saving}
                  onClick={() => void save("ANSWERED")}
                />
              )}
            </>
          }
        >
          <dl className="grid gap-2 text-xs sm:grid-cols-2">
            <Detail label={t("admin.inquiries.email")}>{selected.email}</Detail>
            <Detail label={t("admin.inquiries.phone")}>
              {selected.phone || "—"}
            </Detail>
            <Detail label={t("admin.inquiries.company")}>
              {selected.company_name || "—"}
            </Detail>
            <Detail label={t("admin.inquiries.topic")}>
              {inquiryTopicLabel(selected.topic, t)}
            </Detail>
          </dl>

          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              {t("admin.inquiries.message")}
            </p>
            <p className="mt-1 whitespace-pre-line rounded-xl bg-surface-muted px-3 py-2 text-xs leading-relaxed text-slate-700">
              {selected.message || t("admin.inquiries.noMessage")}
            </p>
          </div>

          <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
            {t("admin.inquiries.note")}
            <textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              rows={3}
              maxLength={1000}
              placeholder={t("admin.inquiries.notePlaceholder")}
              className="w-full rounded-xl border border-slate-200 bg-surface px-3 py-2 text-xs text-slate-800 outline-none focus:border-primary"
            />
          </label>

          <a
            href={mailtoUrl({
              to: selected.email,
              subject: t("admin.inquiries.replySubject"),
              body: [
                t("admin.inquiries.replyGreeting", { name: selected.name }),
                "",
                t("admin.inquiries.replyBody"),
              ].join("\n"),
            })}
            className="inline-flex w-fit items-center gap-2 rounded-lg border border-primary/30 bg-blue-50 px-3 py-2 text-xs font-semibold text-primary transition-colors hover:bg-blue-100"
          >
            {t("admin.inquiries.reply")}
          </a>
        </CrmModal>
      )}
    </div>
  );
}

function FilterChip({
  active,
  label,
  count,
  onClick,
}: {
  active: boolean;
  label: string;
  count: number | null;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-colors ${
        active
          ? "border-primary bg-blue-50 text-primary"
          : "border-slate-200 bg-surface text-slate-600 hover:bg-surface-muted"
      }`}
    >
      {label}
      {count !== null && (
        <span className="rounded-full bg-slate-100 px-1.5 text-[10px] text-slate-600">
          {count}
        </span>
      )}
    </button>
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
