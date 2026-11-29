/**
 * Một công ty đang dùng nền tảng, như `/admin/companies` đọc thấy (SCRUM-112).
 *
 * Đây là hình chiếu của `platform_company_overview()`: vài con số cần để trả lời "công ty nào đang dùng,
 * đông bao nhiêu người, còn hoạt động không" — không phải toàn bộ bảng `users`.
 *
 * `status` là *báo cáo*, chưa phải hàng rào: một công ty `SUSPENDED`/`CLOSED` vẫn đăng nhập được cho tới
 * khi có thay đổi riêng quyết định "tạm ngưng" nghĩa là gì (chặn đăng nhập? chỉ đọc?). Giữ nguyên `string`
 * để một trạng thái mới do script sau này thêm vào vẫn hiển thị.
 */
export const PLATFORM_COMPANY_STATUSES = [
  "ACTIVE",
  "SUSPENDED",
  "CLOSED",
] as const;

export type PlatformCompanyStatus = (typeof PLATFORM_COMPANY_STATUSES)[number];

export interface PlatformCompany {
  id: string;
  name: string;
  status: string;
  status_note: string | null;
  created_at: string;
  owner_name: string | null;
  owner_email: string | null;
  employees: number;
  managers: number;
  owners: number;
  leads: number;
  open_support: number;
  last_activity_at: string | null;
}

export interface PlatformCompanyFilters {
  status?: PlatformCompanyStatus;
  search?: string;
}

export function isPlatformCompanyStatus(
  value: unknown,
): value is PlatformCompanyStatus {
  return (
    typeof value === "string" &&
    (PLATFORM_COMPANY_STATUSES as readonly string[]).includes(value)
  );
}
