/**
 * Một dòng trong nhật ký thao tác của quản trị nền tảng (SCRUM-111).
 *
 * `action` là mã máy (`VIEW_COMPANY`, `SET_COMPANY_STATUS`, `UPDATE_INQUIRY`, `UPDATE_SUPPORT`,
 * `GRANT_ADMIN`, `REVOKE_ADMIN`) và nhãn của nó nằm ở `lib/i18n/labels.ts` — giống cách
 * `notificationCatalog.ts` giữ nhãn cho `notifications.type`. Mã lạ vẫn hiển thị nguyên văn.
 */
export interface PlatformAdminAction {
  /** `bigserial`, nên PostgREST trả về số; repository chuẩn hoá bằng `Number(...)`. */
  id: number;
  admin_user_id: string;
  admin_name: string | null;
  admin_email: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  entity_label: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

export const PLATFORM_ACTION_CODES = [
  "VIEW_COMPANY",
  "SET_COMPANY_STATUS",
  "UPDATE_INQUIRY",
  "UPDATE_SUPPORT",
  "GRANT_ADMIN",
  "REVOKE_ADMIN",
] as const;

export type PlatformActionCode = (typeof PLATFORM_ACTION_CODES)[number];

export interface RecordPlatformActionInput {
  action: PlatformActionCode;
  entityType: string;
  entityId: string | null;
  entityLabel: string | null;
  metadata?: Record<string, unknown> | null;
}

export function isPlatformActionCode(
  value: unknown,
): value is PlatformActionCode {
  return (
    typeof value === "string" &&
    (PLATFORM_ACTION_CODES as readonly string[]).includes(value)
  );
}
