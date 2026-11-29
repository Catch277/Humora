"use client";

/**
 * The status chip of the platform screens. Tones resolve through the semantic tokens where they exist and
 * through Tailwind's palette otherwise — no literal hex anywhere (`DESIGN.md` §4).
 *
 * The label is always passed in by the caller (usually a `…Label()` helper from `lib/i18n/labels.ts`), so an
 * unknown stored code renders itself instead of leaving the cell blank.
 */
export type AdminPillTone =
  | "neutral"
  | "info"
  | "success"
  | "warning"
  | "danger";

const TONES: Record<AdminPillTone, string> = {
  neutral: "border-slate-200 bg-slate-50 text-slate-600",
  info: "border-blue-200 bg-blue-50 text-primary",
  success: "border-emerald-200 bg-emerald-50 text-emerald-700",
  warning: "border-amber-200 bg-amber-50 text-amber-700",
  danger: "border-rose-200 bg-rose-50 text-rose-700",
};

export default function AdminPill({
  label,
  tone = "neutral",
}: {
  label: string;
  tone?: AdminPillTone;
}) {
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${TONES[tone]}`}
    >
      {label}
    </span>
  );
}

/** The tone each vocabulary maps to; one copy so a status looks the same on every screen. */
export function inquiryStatusTone(status: string): AdminPillTone {
  if (status === "NEW") return "info";
  if (status === "ANSWERED") return "success";
  if (status === "CLOSED") return "neutral";

  return "warning";
}

export function supportStatusTone(status: string): AdminPillTone {
  if (status === "NEW") return "info";
  if (status === "IN_PROGRESS") return "warning";
  if (status === "ANSWERED") return "success";

  return "neutral";
}

export function companyStatusTone(status: string): AdminPillTone {
  if (status === "ACTIVE") return "success";
  if (status === "SUSPENDED") return "warning";
  if (status === "CLOSED") return "danger";

  return "neutral";
}
