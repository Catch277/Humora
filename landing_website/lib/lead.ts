/**
 * The form on /contact → `/api/lead` → `submit_demo_lead()` in the HR database.
 *
 * `intent` is the topic the visitor picked, and it is what the owner reads in
 * `/customers → Yêu cầu demo`: `LANDING_DEMO` asks for a demo slot, `LANDING_TRIAL` for a 14-day trial,
 * `LANDING_QUOTE` for a price and `LANDING_OTHER` for a question. The codes are the ones
 * `submit_demo_lead` accepts (supabase/sql/SCRUM-107_landing_demo_leads.sql); anything else is stored as
 * plain `LANDING` there, so a stale bundle cannot write free text into the queue.
 *
 * Nothing is sent from the browser to Supabase: the request goes to this site's own `/api/lead`, which
 * holds the anon key server-side. That keeps the key out of the bundle, avoids a cross-origin preflight,
 * and gives the route one place to rate-limit a public form.
 */
export type LeadIntent =
  | "LANDING"
  | "LANDING_DEMO"
  | "LANDING_TRIAL"
  | "LANDING_QUOTE"
  | "LANDING_OTHER";

const TOPIC_INTENTS: Readonly<Record<string, LeadIntent>> = {
  demo: "LANDING_DEMO",
  trial: "LANDING_TRIAL",
  quote: "LANDING_QUOTE",
  other: "LANDING_OTHER",
};

/** The topic id of `TOPICS` in `components/contact/ContactSection.tsx` → the stored intent code. */
export function leadIntentOfTopic(topic: string): LeadIntent {
  return TOPIC_INTENTS[topic] ?? "LANDING";
}

export type LeadPayload = {
  intent: LeadIntent;
  name: string;
  email: string;
  phone: string;
  company: string;
  /** A string, because the field is free text on the form; the route parses it. */
  employees: string;
  plan: string;
  message: string;
  /**
   * The honeypot. A person never sees it, so a value here is a bot: the route answers 200 and writes
   * nothing. It is sent rather than short-circuited in the component so the check also covers a script
   * that posts to `/api/lead` directly.
   */
  website?: string;
};

<<<<<<< HEAD
export async function submitLead(payload: LeadPayload): Promise<void> {
=======
export type LeadSubmitResult = {
  recorded: boolean;
  duplicate: boolean;
  emailSent?: boolean;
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

/**
 * Gửi yêu cầu về API `/api/lead` của `landing_website`:
 * 1. Lưu vào Supabase qua RPC `submit_trial_lead` (chống trùng theo email + hành động).
 * 2. Tự động gửi email thông báo cho nhóm Humora và email xác nhận cho khách (nếu đã cấu hình Gmail SMTP).
 */
export async function submitLead(payload: LeadPayload): Promise<LeadSubmitResult> {
>>>>>>> 26258e15deed37373d4513598f1bf4856066622e
  const res = await fetch("/api/lead", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload),
  });

<<<<<<< HEAD
  if (res.ok) return;

  // The route answers `{ error }` with a sentence a visitor can act on ("Email chưa đúng định dạng."), so
  // the form shows that instead of a generic apology. Anything else becomes `HTTP_<status>`, which the
  // component treats as "not our sentence".
  const body: unknown = await res.json().catch(() => null);
  const message =
    typeof body === "object" && body !== null && "error" in body
      ? String((body as { error?: unknown }).error ?? "")
      : "";

  throw new Error(message || `HTTP_${res.status}`);
}

=======
  if (!res.ok) {
    const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
    if (errBody?.error === "NO_ENDPOINT") {
      throw new Error("NO_ENDPOINT");
    }
    throw new Error(`HTTP_${res.status}`);
  }

  const data = (await res.json().catch(() => null)) as Partial<LeadSubmitResult> | null;
  return {
    recorded: data?.recorded === true,
    duplicate: data?.duplicate === true,
    emailSent: data?.emailSent === true,
  };
}
>>>>>>> 26258e15deed37373d4513598f1bf4856066622e
