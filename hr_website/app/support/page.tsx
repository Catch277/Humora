"use client";

import { useEffect, useState } from "react";
import { LifeBuoy, Loader2, Send, TriangleAlert } from "lucide-react";

import AdminPill, { supportStatusTone } from "@/components/admin/AdminPill";
import { readErrorMessage } from "@/components/admin/adminApi";
import { useLocale } from "@/components/LocaleProvider";
import type { PlatformSupportRequest } from "@/lib/domain/entities/PlatformSupportRequest";
import { formatDateTime } from "@/lib/i18n/format";
import { platformSupportStatusLabel } from "@/lib/i18n/labels";

type LoadState = {
  key: string;
  items: PlatformSupportRequest[] | null;
  error: string;
};

/**
 * The organization's line to the platform (SCRUM-111) — requirement "owners can submit technical support
 * requests, including company information so you know who is asking".
 *
 * The form has two fields on purpose: the company, the requester and their e-mail are read from the session
 * inside `submit_platform_support()`, so the screen cannot file a request for somebody else and the person
 * answering always knows which tenant is asking.
 */
export default function SupportPage() {
  const { t, locale } = useLocale();
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<LoadState | null>(null);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");

  const filterKey = String(version);

  useEffect(() => {
    let cancelled = false;

    fetch("/api/support", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(
            await readErrorMessage(response, t("support.list.loadFailed")),
          );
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
              error instanceof Error
                ? error.message
                : t("support.list.loadFailed"),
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

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submitting) {
      return;
    }

    setSubmitting(true);
    setFormError("");
    setNotice("");

    try {
      const response = await fetch("/api/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject: subject.trim(), message: message.trim() }),
      });

      if (!response.ok) {
        setFormError(
          await readErrorMessage(response, t("support.form.failed")),
        );
        return;
      }

      setSubject("");
      setMessage("");
      setNotice(t("support.form.sent"));
      setVersion((value) => value + 1);
    } catch {
      setFormError(t("support.form.failed"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="text-lg font-semibold text-slate-900">
          {t("support.title")}
        </h1>
        <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-500">
          {t("support.subtitle")}
        </p>
      </header>

      <form
        onSubmit={(event) => void submit(event)}
        className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-surface p-4 md:p-5"
      >
        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
          {t("support.form.title")}
        </p>

        <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
          {t("support.form.subject")}
          <input
            required
            minLength={3}
            maxLength={160}
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
            placeholder={t("support.form.subjectPlaceholder")}
            className="h-10 w-full rounded-xl border border-slate-200 bg-surface px-3 text-xs text-slate-800 outline-none focus:border-primary"
          />
        </label>

        <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
          {t("support.form.message")}
          <textarea
            required
            minLength={10}
            maxLength={4000}
            rows={5}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            placeholder={t("support.form.messagePlaceholder")}
            className="w-full rounded-xl border border-slate-200 bg-surface px-3 py-2 text-xs leading-relaxed text-slate-800 outline-none focus:border-primary"
          />
        </label>

        {formError && (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
          >
            <TriangleAlert size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
            {formError}
          </p>
        )}

        {notice && (
          <p
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700"
          >
            {notice}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex w-fit items-center gap-2 rounded-lg bg-primary px-3.5 py-2.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-primary-strong disabled:opacity-50"
        >
          {submitting ? (
            <Loader2 size={14} className="animate-spin" aria-hidden="true" />
          ) : (
            <Send size={14} aria-hidden="true" />
          )}
          {t("support.form.submit")}
        </button>
      </form>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold text-slate-900">
          {t("support.list.title")}
        </h2>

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
            {t("support.list.empty")}
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {items.map((request) => (
              <li
                key={request.id}
                className="rounded-2xl border border-slate-200/80 bg-surface p-4"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <p className="min-w-0 flex-1 text-sm font-semibold text-slate-800">
                    {request.subject}
                  </p>
                  <AdminPill
                    label={platformSupportStatusLabel(request.status, t)}
                    tone={supportStatusTone(request.status)}
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  {formatDateTime(request.created_at, locale)}
                </p>
                <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-slate-600">
                  {request.message}
                </p>
                {request.resolution && (
                  <div className="mt-3 rounded-xl bg-surface-muted px-3 py-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                      {t("support.list.resolution")}
                    </p>
                    <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-slate-700">
                      {request.resolution}
                    </p>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

