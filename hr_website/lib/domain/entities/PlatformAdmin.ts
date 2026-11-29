/**
 * Một tài khoản trong danh sách quản trị nền tảng (SCRUM-109). Hàng đến từ `list_platform_admins()`, vì cả
 * `auth.users` lẫn phép join sang `users` đều nằm ngoài tầm với của client theo phiên.
 */
export interface PlatformAdmin {
  user_id: string;
  full_name: string | null;
  email: string | null;
  role: string | null;
  organization_id: string | null;
  organization_name: string | null;
  note: string | null;
  created_at: string;
}

export interface GrantPlatformAdminInput {
  email: string;
  note: string | null;
}
