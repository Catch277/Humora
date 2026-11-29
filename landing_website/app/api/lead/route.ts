import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import nodemailer from "nodemailer";

/**
 * POST /api/lead — the "Đặt lịch Demo" form on /contact.
 *
 * One submit does three things, and the second is the receipt the visitor is shown:
 *   1. `submit_platform_inquiry()` → `platform_inquiries`, the platform's inbox (SCRUM-110). This row belongs
 *      to **no company**: a stranger filling in the form has no tenant, and guessing one is exactly what broke
 *      the old flow (`DEMO_LEAD_ORGANIZATION_AMBIGUOUS`). It de-duplicates by e-mail + topic for 10 minutes.
 *   2. `submit_trial_lead()` → `trial_leads`, the trial/product side (best effort: a failure here is logged and
 *      never hides a question that was stored).
 *   3. E-mails: a notification to the team and a confirmation to the visitor, with the price PDF attached for
 *      a "Nhận báo giá" request (needs `SMTP_USER` / `SMTP_PASS`; without them it is skipped).
 *
 * The key never reaches the browser: this route reads it from the server environment. Both naming schemes are
 * accepted (`SUPABASE_*`, or the `NEXT_PUBLIC_*` pair an earlier deployment used) so a host does not have to be
 * re-configured for the rename.
 *
 * A missing configuration is never a fake success: the form shows "chưa gửi được" instead.
 */

export const runtime = "nodejs";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/** The separators a Vietnamese number is usually typed with. */
const PHONE_PATTERN = /^[0-9+().\s-]{8,40}$/;

const ACTION_LABELS: Record<string, string> = {
  demo: "Đặt lịch gặp Demo",
  trial: "Dùng thử phần mềm",
  quote: "Nhận báo giá",
  other: "Câu hỏi khác",
};

/** The form's topic → `platform_inquiries.topic` (SCRUM-110), the code the admin inbox filters on. */
const INQUIRY_TOPICS: Record<string, string> = {
  demo: "DEMO",
  trial: "TRIAL",
  quote: "QUOTE",
  other: "OTHER",
};

const PRICE_PDF = "Humora_Bang_Quy_Mo_Va_Gia.pdf";

const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX = 5;
/**
 * Per-process memory, so it is a speed bump rather than a quota: enough to stop a loop from one address, and
 * honest about needing something shared the day this form is worth abusing at scale.
 */
const recentHits = new Map<string, number[]>();

type LeadBody = {
  topic?: unknown;
  name?: unknown;
  email?: unknown;
  phone?: unknown;
  company?: unknown;
  employees?: unknown;
  plan?: unknown;
  message?: unknown;
  website?: unknown;
  source?: unknown;
};

function asText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);

  return "";
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function getTrialUrl(): string {
  const base = (
    process.env.NEXT_PUBLIC_HR_APP_URL?.trim() || "https://system.humoraa.id.vn"
  ).replace(/\/+$/, "");

  return `${base}/trial`;
}

/** The database this route writes to; `null` when the host has not configured it. */
function supabaseEnv(): { url: string; key: string } | null {
  const url = (
    process.env.SUPABASE_URL?.trim() || process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  )?.replace(/\/+$/, "");
  const key =
    process.env.SUPABASE_ANON_KEY?.trim() || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  return url && key ? { url, key } : null;
}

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

type RpcResult = { ok: boolean; status: number; data: unknown; message: string };

function messageOf(payload: unknown): string {
  if (typeof payload === "object" && payload !== null && "message" in payload) {
    const message = (payload as { message?: unknown }).message;

    if (typeof message === "string") return message;
  }

  return "";
}

async function callRpc(
  env: { url: string; key: string },
  fn: string,
  body: Record<string, unknown>,
): Promise<RpcResult> {
  const response = await fetch(`${env.url}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      apikey: env.key,
      Authorization: `Bearer ${env.key}`,
    },
    body: JSON.stringify(body),
    cache: "no-store",
  });

  const payload: unknown = await response.json().catch(() => null);

  return {
    ok: response.ok,
    status: response.status,
    data: payload,
    message: messageOf(payload),
  };
}

function buildTeamEmailHtml(params: {
  actionLabel: string;
  name: string;
  email: string;
  phone: string;
  company: string;
  employees: string;
  plan: string;
  message: string;
}): string {
  const rows: [string, string][] = [
    ["Hành động", params.actionLabel],
    ["Họ và tên", params.name],
    ["Email", params.email],
    ...(params.phone ? [["Số điện thoại", params.phone] as [string, string]] : []),
    ...(params.company ? [["Doanh nghiệp", params.company] as [string, string]] : []),
    ...(params.employees ? [["Số nhân viên", params.employees] as [string, string]] : []),
    ...(params.plan ? [["Gói quan tâm", params.plan] as [string, string]] : []),
    ...(params.message ? [["Chi tiết / Lời nhắn", params.message] as [string, string]] : []),
  ];

  const rowsHtml = rows
    .map(
      ([label, value]) => `
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#64748b;font-size:13px;width:160px;vertical-align:top;">${escapeHtml(label)}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-size:14px;font-weight:600;white-space:pre-line;">${escapeHtml(value)}</td>
        </tr>`,
    )
    .join("");

  return `
    <div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:0 auto;padding:24px;color:#0f172a;">
      <div style="background:#2563eb;color:#ffffff;padding:18px 24px;border-radius:14px 14px 0 0;">
        <p style="margin:0;font-size:12px;opacity:0.85;text-transform:uppercase;letter-spacing:1px;">Humora Landing</p>
        <h2 style="margin:6px 0 0;font-size:20px;">Yêu cầu mới: ${escapeHtml(params.actionLabel)}</h2>
      </div>
      <div style="border:1px solid #e2e8f0;border-top:0;border-radius:0 0 14px 14px;padding:16px 24px;background:#ffffff;">
        <table style="width:100%;border-collapse:collapse;">${rowsHtml}</table>
        <p style="margin:16px 0 0;font-size:12px;color:#94a3b8;">Xem và trả lời trong Humora → Quản trị nền tảng → Câu hỏi từ landing.</p>
      </div>
    </div>
  `;
}

function buildCustomerEmailHtml(params: {
  topic: string;
  actionLabel: string;
  name: string;
  email: string;
  phone: string;
  company: string;
  message: string;
}): string {
  const trialUrl = getTrialUrl();
  const intro =
    params.topic === "demo"
      ? "Cảm ơn bạn đã đặt lịch gặp Demo sản phẩm Humora. Đội ngũ tư vấn của chúng tôi sẽ liên hệ qua SĐT/Email trong ngày làm việc để xác nhận khung giờ thuận tiện nhất."
      : params.topic === "quote"
        ? "Cảm ơn bạn đã gửi yêu cầu nhận báo giá Humora. Chúng tôi gửi kèm trong email này file PDF Bảng Quy Mô & Giá chi tiết của Humora để bạn tham khảo trước, đồng thời đội ngũ tư vấn sẽ liên hệ trong ngày làm việc để tư vấn gói tối ưu nhất."
        : "Cảm ơn bạn đã gửi câu hỏi cho Humora. Đội ngũ hỗ trợ sẽ phản hồi trực tiếp qua Email/SĐT trong ngày làm việc.";

  return `
    <div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:0 auto;padding:24px;color:#0f172a;">
      <div style="background:#2563eb;color:#ffffff;padding:20px 24px;border-radius:14px 14px 0 0;">
        <p style="margin:0;font-size:12px;opacity:0.85;letter-spacing:1px;">HUMORA HR</p>
        <h2 style="margin:6px 0 0;font-size:20px;">Humora đã nhận yêu cầu của bạn</h2>
      </div>
      <div style="border:1px solid #e2e8f0;border-top:0;border-radius:0 0 14px 14px;padding:24px;background:#ffffff;line-height:1.6;">
        <p style="margin:0 0 12px;font-size:15px;">Xin chào <strong>${escapeHtml(params.name)}</strong>,</p>
        <p style="margin:0 0 16px;font-size:14px;color:#334155;">${intro}</p>

        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:14px 16px;margin-bottom:20px;font-size:13px;">
          <p style="margin:0 0 8px;font-weight:700;color:#475569;text-transform:uppercase;font-size:11px;">Thông tin đã ghi nhận</p>
          <p style="margin:4px 0;"><strong>Yêu cầu:</strong> ${escapeHtml(params.actionLabel)}</p>
          <p style="margin:4px 0;"><strong>Email:</strong> ${escapeHtml(params.email)}</p>
          ${params.phone ? `<p style="margin:4px 0;"><strong>Số điện thoại:</strong> ${escapeHtml(params.phone)}</p>` : ""}
          ${params.company ? `<p style="margin:4px 0;"><strong>Doanh nghiệp:</strong> ${escapeHtml(params.company)}</p>` : ""}
          ${params.message ? `<p style="margin:4px 0;white-space:pre-line;"><strong>Chi tiết:</strong> ${escapeHtml(params.message)}</p>` : ""}
        </div>

        <p style="margin:0 0 14px;font-size:14px;color:#334155;">Trong lúc chờ phản hồi, bạn có thể trải nghiệm ngay không gian dùng thử với dữ liệu mẫu:</p>
        <p style="margin:0 0 20px;">
          <a href="${trialUrl}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 20px;border-radius:10px;">
            Dùng thử phần mềm ngay →
          </a>
        </p>

        <p style="margin:0;font-size:12px;color:#94a3b8;">Email này được gửi tự động từ hệ thống Humora. Vui lòng trả lời trực tiếp email này nếu bạn cần bổ sung thông tin.</p>
      </div>
    </div>
  `;
}

/**
 * The two e-mails of one submit. Returns whether they went out; a mail failure is never allowed to fail the
 * request, because the lead is already stored by then.
 */
async function sendLeadEmails(params: {
  topic: string;
  name: string;
  email: string;
  phone: string;
  company: string;
  employees: string;
  plan: string;
  message: string;
  recorded: boolean;
}): Promise<boolean> {
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.replace(/\s+/g, "");
  const notifyEmail = process.env.LEAD_NOTIFY_EMAIL?.trim() || smtpUser;

  if (!smtpUser || !smtpPass || !notifyEmail) {
    return false;
  }

  const actionLabel = ACTION_LABELS[params.topic] ?? "Liên hệ";
  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: { user: smtpUser, pass: smtpPass },
  });

  const jobs: Promise<unknown>[] = [];

  // Always tell the team about a demo / quote / question; a *repeat* trial signup is only interesting when it
  // is actually new.
  if (params.topic !== "trial" || params.recorded) {
    jobs.push(
      transporter.sendMail({
        from: `"Humora Website" <${smtpUser}>`,
        to: notifyEmail,
        replyTo: params.email,
        subject: `[Humora] ${actionLabel} — ${params.name}`,
        html: buildTeamEmailHtml({
          actionLabel,
          name: params.name,
          email: params.email,
          phone: params.phone,
          company: params.company,
          employees: params.employees,
          plan: params.plan,
          message: params.message,
        }),
      }),
    );
  }

  let attachments: { filename: string; content: Buffer; contentType: string }[] | undefined;

  if (params.topic === "quote") {
    try {
      const pdf = await readFile(path.join(process.cwd(), "public", "docs", PRICE_PDF));

      attachments = [
        { filename: PRICE_PDF, content: pdf, contentType: "application/pdf" },
      ];
    } catch (error) {
      console.error("Lead intake: could not read the price PDF", error);
    }
  }

  jobs.push(
    transporter.sendMail({
      from: `"Humora" <${smtpUser}>`,
      to: params.email,
      replyTo: notifyEmail,
      subject: `Humora đã nhận yêu cầu: ${actionLabel}`,
      html: buildCustomerEmailHtml({
        topic: params.topic,
        actionLabel,
        name: params.name,
        email: params.email,
        phone: params.phone,
        company: params.company,
        message: params.message,
      }),
      attachments,
    }),
  );

  try {
    await Promise.all(jobs);
    return true;
  } catch (error) {
    console.error("Lead intake: the confirmation e-mail could not be sent", error);
    return false;
  }
}

function badRequest(error: string) {
  return NextResponse.json({ error }, { status: 400 });
}

export async function POST(request: Request) {
  let raw: unknown;

  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
  }

  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
  }

  const body = raw as LeadBody;

  // The honeypot first: a person never sees this field, so anything in it is a bot. Answer as if it worked and
  // write nothing — a bot that gets an error retries with a different shape.
  if (asText(body.website) !== "") {
    return NextResponse.json({
      recorded: true,
      duplicate: true,
      emailSent: false,
      crmRecorded: false,
    });
  }

  if (overRateLimit(clientKey(request), Date.now())) {
    return NextResponse.json(
      { error: "Bạn đã gửi nhiều yêu cầu. Vui lòng thử lại sau ít phút." },
      { status: 429 },
    );
  }

  const topic = asText(body.topic).toLowerCase() || "trial";
  const name = asText(body.name);
  const email = asText(body.email).toLowerCase();
  const phone = asText(body.phone);
  const company = asText(body.company);
  const employees = asText(body.employees).replace(/\D/g, "").slice(0, 6);
  const plan = asText(body.plan);
  const message = asText(body.message);
  const source = asText(body.source) || "landing";

  if (name.length < 2) return badRequest("Vui lòng nhập họ và tên.");
  if (!EMAIL_PATTERN.test(email)) return badRequest("Email chưa đúng định dạng.");
  if (phone !== "" && !PHONE_PATTERN.test(phone)) {
    return badRequest("Số điện thoại chưa hợp lệ.");
  }
  if (company.length > 160) {
    return badRequest("Tên doanh nghiệp quá dài (tối đa 160 ký tự).");
  }
  if (plan.length > 40) return badRequest("Gói quan tâm không hợp lệ.");
  if (message.length > 2000) {
    return badRequest("Lời nhắn quá dài (tối đa 2000 ký tự).");
  }

  const headcount = employees === "" ? null : Number.parseInt(employees, 10);

  if (headcount !== null && (!Number.isFinite(headcount) || headcount < 1 || headcount > 100000)) {
    return badRequest("Số nhân viên phải là số nguyên dương.");
  }

  const env = supabaseEnv();

  if (!env) {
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

  // 1) `platform_inquiries` — the platform's inbox (SCRUM-110). This is the receipt: if it fails nothing was
  // stored, so the form must not show "đã nhận". Its own 10-minute de-duplication keeps a retry (or a double
  // click) from becoming a second question in the queue.
  const inquiry = await callRpc(env, "submit_platform_inquiry", {
    p_name: name,
    p_email: email,
    p_phone: phone || null,
    p_company: company || null,
    p_message: message || null,
    p_topic: INQUIRY_TOPICS[topic] ?? "OTHER",
    p_source: source,
  });

  if (!inquiry.ok) {
    // The function raises machine tokens; the visitor reads a sentence naming the field they can fix.
    if (inquiry.message.includes("INQUIRY_INVALID_NAME")) {
      return badRequest("Vui lòng nhập họ và tên.");
    }

    if (inquiry.message.includes("INQUIRY_INVALID_EMAIL")) {
      return badRequest("Email chưa đúng định dạng.");
    }

    if (inquiry.message.includes("INQUIRY_PHONE_TOO_LONG")) {
      return badRequest("Số điện thoại quá dài.");
    }

    if (inquiry.message.includes("INQUIRY_COMPANY_TOO_LONG")) {
      return badRequest("Tên doanh nghiệp quá dài (tối đa 160 ký tự).");
    }

    if (inquiry.message.includes("INQUIRY_MESSAGE_TOO_LONG")) {
      return badRequest("Lời nhắn quá dài (tối đa 2000 ký tự).");
    }

    console.error(
      `submit_platform_inquiry failed (${inquiry.status}): ${inquiry.message}`,
    );

    return NextResponse.json(
      { error: "Chưa gửi được yêu cầu. Vui lòng thử lại sau ít phút." },
      { status: 502 },
    );
  }

  const inquiryData = (
    typeof inquiry.data === "object" && inquiry.data !== null ? inquiry.data : {}
  ) as { id?: unknown; duplicate?: unknown };

  // One line per submit in the server log: the id that was stored (or the one the 10-minute window returned).
  // "The form said thanks but nothing is in the queue" is answered by this line plus the SQL in the README.
  console.log(
    `submit_platform_inquiry: ${typeof inquiryData.id === "string" ? inquiryData.id : "(no id)"}${
      inquiryData.duplicate === true ? " (duplicate window)" : ""
    }`,
  );

  // 2) `trial_leads` — the trial/product side. Best effort: the question is already stored, so a failure here
  // is a log line, never an error the visitor could act on (and never a reason to hide the receipt).
  let recorded = false;
  let duplicate = inquiryData.duplicate === true;

  try {
    const trial = await callRpc(env, "submit_trial_lead", {
      p_topic: topic,
      p_name: name,
      p_email: email,
      p_phone: phone || null,
      p_company: company || null,
      p_employees: headcount,
      p_plan: plan || null,
      p_message: message || null,
      p_source: source,
    });

    if (trial.ok) {
      const trialData = (
        typeof trial.data === "object" && trial.data !== null ? trial.data : {}
      ) as { recorded?: unknown; duplicate?: unknown };

      recorded = trialData.recorded === true;
      duplicate = duplicate || trialData.duplicate === true;
    } else {
      console.error(`submit_trial_lead failed (${trial.status}): ${trial.message}`);
    }
  } catch (error) {
    console.error("submit_trial_lead request failed", error);
  }

  // 3) The e-mails (skipped when SMTP is not configured).
  const emailSent = await sendLeadEmails({
    topic,
    name,
    email,
    phone,
    company,
    employees,
    plan,
    message,
    recorded,
  });

  return NextResponse.json({
    recorded,
    duplicate,
    emailSent,
    inquiryRecorded: true,
  });
}


  