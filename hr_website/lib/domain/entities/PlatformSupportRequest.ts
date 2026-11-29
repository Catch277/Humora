/**
 * Yêu cầu hỗ trợ kỹ thuật do chủ sở hữu tổ chức gửi lên nền tảng (SCRUM-111).
 *
 * Khác với câu hỏi từ landing: hàng này *có* tổ chức, vì người gửi đã là khách hàng và nền tảng cần biết
 * ai đang hỏi. `organization_name` là ảnh chụp tại thời điểm gửi, để đổi tên công ty sau đó không làm mất
 * dấu vết trong hàng đợi.
 */
export const PLATFORM_SUPPORT_STATUSES = [
  "NEW",
  "IN_PROGRESS",
  "ANSWERED",
  "CLOSED",
] as const;

export type PlatformSupportStatus = (typeof PLATFORM_SUPPORT_STATUSES)[number];

export interface PlatformSupportRequest {
  id: string;
  organization_id: string;
  organization_name: string;
  user_id: string;
  user_name: string;
  user_email: string | null;
  subject: string;
  message: string;
  /** Mã trạng thái; giữ `string` để mã lạ vẫn hiển thị. */
  status: string;
  resolution: string | null;
  handled_by: string | null;
  handled_at: string | null;
  created_at: string;
  updated_at: string;
}

export const PLATFORM_SUPPORT_LIMITS = {
  subject: { min: 3, max: 160 },
  message: { min: 10, max: 4000 },
  resolution: 2000,
} as const;

export interface CreateSupportRequestInput {
  subject: string;
  message: string;
}

export interface PlatformSupportFilters {
  status?: PlatformSupportStatus;
}

export interface UpdatePlatformSupportInput {
  status: PlatformSupportStatus;
  resolution: string | null;
}

export function isPlatformSupportStatus(
  value: unknown,
): value is PlatformSupportStatus {
  return (
    typeof value === "string" &&
    (PLATFORM_SUPPORT_STATUSES as readonly string[]).includes(value)
  );
}
