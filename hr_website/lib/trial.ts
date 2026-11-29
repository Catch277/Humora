/**
 * Cấu hình chế độ dùng thử (Trial Sandbox) dùng chung giữa proxy, API và UI shell.
 * Khớp với các UUID cố định trong `supabase/sql/TRIAL_mode.sql`.
 */
export const TRIAL_ORG_ID = "00000000-0000-4000-a000-000000000001";
export const TRIAL_USER_ID = "00000000-0000-4000-a000-000000000010";
export const TRIAL_DEFAULT_EMAIL = "trial@humoraa.id.vn";

/** Ba chức năng cơ bản được mở trong chế độ dùng thử: Xếp lịch làm, Nhận chấm công, Tính lương. */
export const TRIAL_ALLOWED_PATHS: readonly string[] = [
  "/schedules",
  "/attendance",
  "/payroll",
];

/** Màn hình đầu tiên khi vào chế độ dùng thử. */
export const TRIAL_DEFAULT_PATH = "/schedules";

export function getTrialEmail(): string {
  return process.env.TRIAL_ACCOUNT_EMAIL?.trim() || TRIAL_DEFAULT_EMAIL;
}

export function getTrialPassword(): string {
  return process.env.TRIAL_ACCOUNT_PASSWORD?.trim() || "HumoraTrial@2026";
}

export function isTrialUser(
  userId?: string | null,
  email?: string | null,
): boolean {
  if (userId && userId === TRIAL_USER_ID) {
    return true;
  }

  if (email && email.trim().toLowerCase() === getTrialEmail().toLowerCase()) {
    return true;
  }

  return false;
}

export function isTrialAllowedPath(pathname: string): boolean {
  return TRIAL_ALLOWED_PATHS.includes(pathname);
}

export function getLandingBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_LANDING_URL?.trim() || "https://www.humoraa.id.vn"
  ).replace(/\/+$/, "");
}

export function getLandingPricingUrl(): string {
  return `${getLandingBaseUrl()}/#pricing`;
}

export function getLandingContactUrl(): string {
  return `${getLandingBaseUrl()}/contact?intent=quote`;
}
