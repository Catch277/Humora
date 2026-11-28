export type LeadPayload = {
  topic: string;
  name: string;
  email: string;
  phone: string;
  company: string;
  employees: string;
  plan: string;
  message: string;
  source: "landing";
};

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
  const res = await fetch("/api/lead", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload),
  });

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
