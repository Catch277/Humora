/**
 * Một câu hỏi gửi từ form liên hệ của landing site (SCRUM-110) — dữ liệu của *nền tảng*, không của tổ chức.
 *
 * `platform_inquiries` cố ý không có `organization_id`: người điền form chưa là khách hàng, nên không có
 * tổ chức nào để gán. Trạng thái là một từ vựng của app (không có CHECK trong SQL) — mã lạ vẫn hiển thị
 * thay vì làm hỏng câu lệnh ghi (bài học SCRUM-103).
 */
export const PLATFORM_INQUIRY_STATUSES = ["NEW", "ANSWERED", "CLOSED"] as const;

export type PlatformInquiryStatus = (typeof PLATFORM_INQUIRY_STATUSES)[number];

/** Chủ đề form landing gửi lên; giá trị lạ được SQL quy về `OTHER`. */
export const PLATFORM_INQUIRY_TOPICS = ["DEMO", "TRIAL", "QUOTE", "OTHER"] as const;

export type PlatformInquiryTopic = (typeof PLATFORM_INQUIRY_TOPICS)[number];

export interface PlatformInquiry {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  company_name: string | null;
  message: string | null;
  /** Mã chủ đề; giữ `string` để một mã lạ vẫn hiển thị được. */
  topic: string;
  /** Mã trạng thái; giữ `string` vì cùng lý do. */
  status: string;
  source: string;
  note: string | null;
  received_at: string;
  handled_by: string | null;
  handled_at: string | null;
  created_at: string;
  updated_at: string;
}

export const PLATFORM_INQUIRY_LIMITS = {
  name: { min: 2, max: 120 },
  email: 200,
  phone: 40,
  company: 160,
  message: 2000,
  note: 1000,
} as const;

export interface PlatformInquiryFilters {
  status?: PlatformInquiryStatus;
  search?: string;
}

/** Số câu hỏi theo trạng thái, luôn tính trên toàn bộ hộp thư (không theo bộ lọc). */
export type PlatformInquiryCounts = Record<PlatformInquiryStatus, number>;

export interface PlatformInquiryList {
  items: PlatformInquiry[];
  counts: PlatformInquiryCounts;
}

export interface UpdatePlatformInquiryInput {
  status: PlatformInquiryStatus;
  note: string | null;
}

export function isPlatformInquiryStatus(
  value: unknown,
): value is PlatformInquiryStatus {
  return (
    typeof value === "string" &&
    (PLATFORM_INQUIRY_STATUSES as readonly string[]).includes(value)
  );
}
