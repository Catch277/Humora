import { NextResponse } from "next/server";

/**
 * POST /api/lead — the "Đặt lịch Demo" form on /contact.
 *
 * The visitor's request never reaches Supabase from the browser: this route validates it the way the form
 * does, drops the obvious bots, then calls `submit_demo_lead()` (supabase/sql/SCRUM-107_landing_demo_leads.sql)
 * with the **server-only** anon key. That is why `SUPABASE_URL` / `SUPABASE_ANON_KEY` carry no
 * `NEXT_PUBLIC_` prefix — the key is not meant to be in the bundle, and the row is what the owner reads in
 * Humora at `/customers → Yêu cầu demo`.
 *
 * A missing configuration is never a fake success: the form shows "chưa gửi được" instead.
 */

export const runtime = "nodejs";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/** The separators a Vietnamese number is usually typed with; the HR database stores it as text. */
const PHONE_PATTERN = /^[0-9+().\s-]{8,40}$/;

const INTENTS = new Set([
  "LANDING",
  "LANDING_DEMO",
  "LANDING_TRIAL",
  "LANDING_QUOTE",
  "LANDING_OTHER",
]);

/** One sentence per machine code `submit_demo_lead()` can raise — the visitor's own fault, so 400. */
const TOKEN_MESSAGES: Readonly<Record<string, string>> = {
  DEMO_LEAD_INVALID_NAME: "Vui lòng nhập họ và tên.",
  DEMO_LEAD_NAME_TOO_LONG: "Họ tên quá dài (tối đa 120 ký tự).",
  DEMO_LEAD_INVALID_EMAIL: "Email chưa đúng định dạng.",
  DEMO_LEAD_EMAIL_TOO_LONG: "Email quá dài.",
  DEMO_LEAD_PHONE_TOO_LONG: "Số điện thoại quá dài.",
  DEMO_LEAD_COMPANY_TOO_LONG: "Tên doanh nghiệp quá dài (tối đa 160 ký tự).",
  DEMO_LEAD_PLAN_TOO_LONG: "Gói quan tâm không hợp lệ.",
  DEMO_LEAD_MESSAGE_TOO_LONG: "Lời nhắn quá dài (tối đa 2000 ký tự).",
  DEMO_LEAD_INVALID_HEADCOUNT: "Số nhân viên phải là số nguyên dương.",
};

/**
 * These two are the operator's problem, not the visitor's: the function refuses to guess which
 * organization receives the lead. The visitor is told to write to Humora instead of retrying forever.
 */
const OPERATOR_TOKENS = ["DEMO_LEAD_NO_ORGANIZATION", "DEMO_LEAD_ORGANIZATION_AMBIGUOUS"];

const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX = 5;
/**
 * Per-process memory, so it is a speed bump rather than a quota: enough to stop a loop from one address,
 * and honest about needing something shared the day this form is worth abusing at scale.
 */
const recentHits = new Map<string, number[]>();

function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for") ?? "";
  const first = forwarded.split(",")[0]?.trim();

  return first || request.headers.get("x-real-ip") || "unknown";
}

function overRateLimit(key: string, now: number): boolean {
  const hits = (recentHits.get(key) ?? []).filter(
    (at) => now - at < RATE_LIMIT_WINDOW_MS,
  );

  if (hits.length >= RATE_LIMIT_MAX) {
    recentHits.set(key, hits);
    return true;
  }

  hits.push(now);
  recentHits.set(key, hits);

  // A long-running process must not grow an entry per visitor forever.
  if (recentHits.size > 5000) {
    for (const [other, times] of recentHits) {
      if (times.every((at) => now - at >= RATE_LIMIT_WINDOW_MS)) {
        recentHits.delete(other);
      }
    }
  }

  return false;
}

type LeadBody = {
  intent: string;
  name: string;
  email: string;
  phone: string;
  company: string;
  employees: string;
  plan: string;
  message: string;
  website: string;
};

function asText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);

  return "";
}

function readBody(raw: Record<string, unknown>): LeadBody {
  return {
    intent: asText(raw.intent).toUpperCase(),
    name: asText(raw.name),
    email: asText(raw.email),
    phone: asText(raw.phone),
    company: asText(raw.company),
    employees: asText(raw.employees).replace(/\D/g, "").slice(0, 6),
    plan: asText(raw.plan),
    message: asText(raw.message),
    website: asText(raw.website),
  };
}

function messageOf(payload: unknown): string {
  if (typeof payload === "object" && payload !== null && "message" in payload) {
    const message = (payload as { message?: unknown }).message;

    if (typeof message === "string") return message;
  }

  return "";
}

function badRequest(error: string) {
  return NextResponse.json({ error }, { status: 400 });
}

function unavailable() {
  return NextResponse.json(
    { error: "Chưa gửi được yêu cầu. Vui lòng thử lại sau ít phút hoặc gửi email cho Humora." },
    { status: 502 },
  );
}

export async function POST(request: Request) {
  let raw: unknown;

  try {
    raw = await request.json();
  } catch {
    return badRequest("Dữ liệu gửi lên không hợp lệ.");
  }

  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return badRequest("Dữ liệu gửi lên không hợp lệ.");
  }

  const body = readBody(raw as Record<string, unknown>);

  // The honeypot. A person never sees this field, so anything in it is a bot: answer as if it worked and
  // write nothing — a bot that gets an error retries with a different shape.
  if (body.website !== "") {
    return NextResponse.json({ ok: true });
  }

  if (body.name.length < 2) return badRequest("Vui lòng nhập họ và tên.");
  if (!EMAIL_PATTERN.test(body.email)) return badRequest("Email chưa đúng định dạng.");
  if (body.phone !== "" && !PHONE_PATTERN.test(body.phone)) {
    return badRequest("Số điện thoại chưa hợp lệ.");
  }
  if (body.company.length > 160) {
    return badRequest("Tên doanh nghiệp quá dài (tối đa 160 ký tự).");
  }
  if (body.message.length > 2000) {
    return badRequest("Lời nhắn quá dài (tối đa 2000 ký tự).");
  }
  if (body.plan.length > 40) return badRequest("Gói quan tâm không hợp lệ.");

  const headcount = body.employees === "" ? null : Number.parseInt(body.employees, 10);

  if (headcount !== null && (!Number.isFinite(headcount) || headcount < 1 || headcount > 100000)) {
    return badRequest("Số nhân viên phải là số nguyên dương.");
  }

  if (overRateLimit(clientKey(request), Date.now())) {
    return NextResponse.json(
      { error: "Bạn đã gửi nhiều yêu cầu. Vui lòng thử lại sau ít phút." },
      { status: 429 },
    );
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;

  if (!supabaseUrl || !anonKey) {
    console.error(
      "Lead intake is not configured: set SUPABASE_URL and SUPABASE_ANON_KEY (see app/api/lead/route.ts).",
    );

    return NextResponse.json(
      {
        error:
          "Biểu mẫu chưa được kết nối nơi nhận dữ liệu. Vui lòng gửi email cho Humora để được hỗ trợ.",
      },
      { status: 503 },
    );
  }

  const intent = INTENTS.has(body.intent) ? body.intent : "LANDING";

  try {
    const response = await fetch(
      `${supabaseUrl.replace(/\/+$/, "")}/rest/v1/rpc/submit_demo_lead`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          apikey: anonKey,
          Authorization: `Bearer ${anonKey}`,
        },
        body: JSON.stringify({
          p_name: body.name,
          p_email: body.email,
          p_phone: body.phone === "" ? null : body.phone,
          p_company: body.company === "" ? null : body.company,
          p_employee_count: headcount,
          p_plan: body.plan === "" ? null : body.plan,
          p_message: body.message === "" ? null : body.message,
          p_intent: intent,
        }),
        cache: "no-store",
      },
    );

    if (response.ok) {
      return NextResponse.json({ ok: true }, { status: 201 });
    }

    const payload: unknown = await response.json().catch(() => null);
    const message = messageOf(payload);
    const token = Object.keys(TOKEN_MESSAGES).find((code) => message.includes(code));

    if (token) {
      return badRequest(TOKEN_MESSAGES[token]);
    }

    if (OPERATOR_TOKENS.some((code) => message.includes(code))) {
      console.error(
        `submit_demo_lead refused the lead (${response.status}): ${message}`,
      );

      return NextResponse.json(
        {
          error:
            "Hiện chưa nhận được yêu cầu qua biểu mẫu. Vui lòng gửi email cho Humora để được hỗ trợ.",
        },
        { status: 503 },
      );
    }

    console.error(
      `submit_demo_lead failed (${response.status}): ${message || "no message"}`,
    );

    return unavailable();
  } catch (error) {
    console.error("Lead intake request failed", error);

    return unavailable();
  }
}

