<<<<<<< HEAD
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
=======
import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import nodemailer from "nodemailer";

type LeadBody = {
  topic?: unknown;
  name?: unknown;
  email?: unknown;
  phone?: unknown;
  company?: unknown;
  employees?: unknown;
  plan?: unknown;
  message?: unknown;
  source?: unknown;
};

const ACTION_LABELS: Record<string, string> = {
  trial: "Dùng thử phần mềm",
  demo: "Đặt lịch gặp Demo",
  quote: "Nhận báo giá",
  other: "Câu hỏi khác",
};

function asText(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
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

function buildTeamEmailHtml(params: {
  actionLabel: string;
>>>>>>> 26258e15deed37373d4513598f1bf4856066622e
  name: string;
  email: string;
  phone: string;
  company: string;
  employees: string;
  plan: string;
  message: string;
<<<<<<< HEAD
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

=======
}) {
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
      ([label, val]) => `
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#64748b;font-size:13px;width:160px;vertical-align:top;">${escapeHtml(label)}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-size:14px;font-weight:600;white-space:pre-line;">${escapeHtml(val)}</td>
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
        <table style="width:100%;border-collapse:collapse;">
          ${rowsHtml}
        </table>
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
}) {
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

export async function POST(request: Request) {
  let body: LeadBody;
  try {
    body = (await request.json()) as LeadBody;
  } catch {
    return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
  }

  const topic = asText(body.topic).toLowerCase() || "trial";
  const name = asText(body.name);
  const email = asText(body.email).toLowerCase();
  const phone = asText(body.phone);
  const company = asText(body.company);
  const employees = asText(body.employees);
  const plan = asText(body.plan);
  const message = asText(body.message);
  const source = asText(body.source) || "landing";

  if (name.length < 2 || !email.includes("@")) {
    return NextResponse.json(
      { error: "Vui lòng nhập đầy đủ họ tên và email hợp lệ." },
      { status: 400 },
    );
  }

  // 1. Lưu vào Supabase qua RPC submit_trial_lead (chống trùng theo email + topic)
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!supabaseUrl || !supabaseAnonKey) {
    return NextResponse.json({ error: "NO_ENDPOINT" }, { status: 500 });
  }

  const parsedEmployees = Number.parseInt(employees, 10);
  const rpcUrl = `${supabaseUrl.replace(/\/+$/, "")}/rest/v1/rpc/submit_trial_lead`;

  const sbRes = await fetch(rpcUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      apikey: supabaseAnonKey,
      Authorization: `Bearer ${supabaseAnonKey}`,
    },
    body: JSON.stringify({
      p_topic: topic,
      p_name: name,
      p_email: email,
      p_phone: phone || null,
      p_company: company || null,
      p_employees:
        Number.isFinite(parsedEmployees) && parsedEmployees > 0
          ? parsedEmployees
          : null,
      p_plan: plan || null,
      p_message: message || null,
      p_source: source,
    }),
  });

  if (!sbRes.ok) {
    return NextResponse.json(
      { error: `SUPABASE_HTTP_${sbRes.status}` },
      { status: 502 },
    );
  }

  const sbData = (await sbRes.json().catch(() => null)) as {
    recorded?: boolean;
    duplicate?: boolean;
  } | null;

  const recorded = sbData?.recorded === true;
  const duplicate = sbData?.duplicate === true;

  // 2. Gửi email tự động qua Gmail SMTP (nếu đã khai báo SMTP_USER & SMTP_PASS)
  let emailSent = false;
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.replace(/\s+/g, "");
  const notifyEmail = process.env.LEAD_NOTIFY_EMAIL?.trim() || smtpUser;

  if (smtpUser && smtpPass && notifyEmail) {
    const actionLabel = ACTION_LABELS[topic] ?? "Liên hệ";

    try {
      const transporter = nodemailer.createTransport({
        service: "gmail",
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
      });

      const jobs: Promise<unknown>[] = [];

      // Luôn báo về hộp thư nhóm cho Demo / Báo giá / Câu hỏi (và báo Dùng thử lần đầu)
      if (topic !== "trial" || recorded) {
        jobs.push(
          transporter.sendMail({
            from: `"Humora Website" <${smtpUser}>`,
            to: notifyEmail,
            replyTo: email,
            subject: `[Humora] ${actionLabel} — ${name}`,
            html: buildTeamEmailHtml({
              actionLabel,
              name,
              email,
              phone,
              company,
              employees,
              plan,
              message,
            }),
          }),
        );
      }

      // Gửi email xác nhận lại cho khách (với Đặt lịch Demo, Nhận báo giá, Câu hỏi khác)
      if (topic !== "trial") {
        const customerSubject =
          topic === "demo"
            ? "Humora đã nhận lịch hẹn Demo sản phẩm của bạn"
            : topic === "quote"
              ? "Bảng quy mô & báo giá phần mềm Humora"
              : "Humora đã nhận câu hỏi của bạn";

        // Đính kèm file PDF bảng giá khi khách chọn "Nhận báo giá"
        let attachments: { filename: string; content: Buffer; contentType: string }[] | undefined;
        if (topic === "quote") {
          try {
            const pdfPath = path.join(
              process.cwd(),
              "public",
              "docs",
              "Humora_Bang_Quy_Mo_Va_Gia.pdf",
            );
            const pdfBuffer = await readFile(pdfPath);
            attachments = [
              {
                filename: "Humora_Bang_Quy_Mo_Va_Gia.pdf",
                content: pdfBuffer,
                contentType: "application/pdf",
              },
            ];
          } catch (fileErr) {
            console.error("Failed to read pricing PDF attachment:", fileErr);
          }
        }

        jobs.push(
          transporter.sendMail({
            from: `"Humora HR" <${smtpUser}>`,
            to: email,
            replyTo: notifyEmail,
            subject: customerSubject,
            html: buildCustomerEmailHtml({
              topic,
              actionLabel,
              name,
              email,
              phone,
              company,
              message,
            }),
            attachments,
          }),
        );
      }

      if (jobs.length > 0) {
        await Promise.all(jobs);
        emailSent = true;
      }
    } catch (mailErr) {
      // Không làm hỏng luồng gửi form nếu SMTP tạm thời lỗi; log để kiểm tra
      console.error("Failed to send lead notification emails:", mailErr);
    }
  }

  return NextResponse.json({ recorded, duplicate, emailSent });
}
>>>>>>> 26258e15deed37373d4513598f1bf4856066622e
