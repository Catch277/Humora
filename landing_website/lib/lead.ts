/**
 * The `/contact` form → this site's `/api/lead` → the Humora HR database.
 *
 * Two things happen with one submit:
 *   1. `platform_inquiries` (RPC `submit_platform_inquiry`, SCRUM-110) is the **platform's inbox**: the row a
 *      platform admin answers in Humora at `/admin`. It belongs to no company, because the person filling in
 *      the form is not a customer yet — that is what makes the tenant ambiguity of the old flow impossible.
 *   2. `trial_leads` (RPC `submit_trial_lead`) keeps the lead for the trial/product side, de-duplicated by
 *      e-mail + topic.
 *
 * The first is the receipt the form shows: a submit that did not reach it must not say "đã nhận".
 *
 * Nothing is sent from the browser to Supabase: the request goes to this site's own `/api/lead`, which holds
 * the key server-side, sends the two e-mails and is the only place an IP can be rate-limited.
 */

/** The topic ids the form's `TOPICS` list uses. */
export type LeadTopic = "demo" | "trial" | "quote" | "other";

export type LeadPayload = {
  topic: string;
  name: string;
  email: string;
  phone: string;
  company: string;
  /** Free text from the form; the route parses it. */
  employees: string;
  plan: string;
  message: string;
  /** Where the request came from (defaults to `landing` in the route). */
  source?: string;
  /**
   * The honeypot: a person never sees this field, so a value here is a bot. It travels with the request (not
   * short-circuited in the component) so the check also covers a script that posts to `/api/lead` directly.
   */
  website?: string;
};

export type LeadSubmitResult = {
  /** A row was written to `trial_leads` for this e-mail + topic. */
  recorded: boolean;
  /** That pair already existed, so nothing new was stored there. */
  duplicate: boolean;
  /** The confirmation / notification e-mail went out (needs the SMTP variables). */
  emailSent: boolean;
  /**
   * The question reached `platform_inquiries`, i.e. a platform admin can answer it in Humora at `/admin`.
   * The form only shows its success card when this is `true`.
   */
  inquiryRecorded: boolean;
};

/**
 * Đường dẫn vào chế độ dùng thử của `hr_website`.
 * Mặc định trỏ về production (`https://system.humoraa.id.vn`); khi test local có thể ghi đè
 * bằng `NEXT_PUBLIC_HR_APP_URL=http://localhost:3000` trong `.env.local`.
 */
export function getHrTrialUrl(): string {
  const base = (
    process.env.NEXT_PUBLIC_HR_APP_URL?.trim() || "https://system.humoraa.id.vn"
  ).replace(/\/+$/, "");

  return `${base}/trial`;
}

export async function submitLead(payload: LeadPayload): Promise<LeadSubmitResult> {
  const res = await fetch("/api/lead", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload),
  });

  const body: unknown = await res.json().catch(() => null);

  if (!res.ok) {
    // The route answers `{ error }` with a sentence a visitor can act on ("Email chưa đúng định dạng."), so the
    // form shows that instead of a generic apology. Anything else becomes `HTTP_<status>`, which the component
    // treats as "not our sentence".
    const message =
      typeof body === "object" && body !== null && "error" in body
        ? String((body as { error?: unknown }).error ?? "")
        : "";

    throw new Error(message || `HTTP_${res.status}`);
  }

  const data = (typeof body === "object" && body !== null ? body : {}) as Partial<LeadSubmitResult>;

  return {
    recorded: data.recorded === true,
    duplicate: data.duplicate === true,
    emailSent: data.emailSent === true,
    inquiryRecorded: data.inquiryRecorded === true,
  };
}
