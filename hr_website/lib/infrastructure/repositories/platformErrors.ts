import { PlatformConflictError } from "@/lib/domain/errors/PlatformConflictError";
import { PlatformForbiddenError } from "@/lib/domain/errors/PlatformForbiddenError";
import { PlatformInputError } from "@/lib/domain/errors/PlatformInputError";
import { PlatformNotFoundError } from "@/lib/domain/errors/PlatformNotFoundError";

type PostgrestLikeError = {
  code?: string;
  message: string;
  details?: string | null;
};

/**
 * Turns what a guarded platform function raised into one of the four domain errors (SCRUM-109…112).
 *
 * Classification is by **token first, Postgres code second**: `PLATFORM_ADMIN_ONLY` and a plain
 * `insufficient_privilege` are both `42501` but mean different things, and `PLATFORM_ADMIN_LAST` shares
 * `23514` with a CHECK violation. The tokens are part of each function's contract — reword one there and
 * the sentence below must change with it.
 *
 * Anything unrecognised stays an `Error`, so the route logs it and answers a `500` instead of echoing
 * Postgres' own text to a caller.
 */
export function throwPlatformError(
  error: PostgrestLikeError,
  action: string,
): never {
  const text = `${error.message} ${error.details ?? ""}`;

  if (text.includes("PLATFORM_ADMIN_ONLY")) {
    throw new PlatformForbiddenError(
      "Khu vực quản trị nền tảng chỉ dành cho quản trị viên nền tảng.",
    );
  }

  if (text.includes("PLATFORM_ADMIN_LAST")) {
    throw new PlatformConflictError(
      "Không thể xoá quản trị viên nền tảng cuối cùng — nếu không sẽ không còn ai mở được khu vực quản trị.",
    );
  }

  if (
    text.includes("PLATFORM_ADMIN_ACCOUNT_NOT_FOUND") ||
    text.includes("PLATFORM_ADMIN_PROFILE_MISSING")
  ) {
    throw new PlatformNotFoundError(
      "Không tìm thấy tài khoản đăng nhập với email này. Kiểm tra lại email hoặc tạo tài khoản trước.",
    );
  }

  if (text.includes("PLATFORM_ADMIN_NOT_FOUND")) {
    throw new PlatformNotFoundError("Tài khoản này không có trong danh sách quản trị viên.");
  }

  if (text.includes("PLATFORM_ADMIN_EMAIL_INVALID")) {
    throw new PlatformInputError("Email chưa đúng định dạng.");
  }

  if (text.includes("PLATFORM_SUPPORT_OWNER_ONLY")) {
    throw new PlatformForbiddenError(
      "Chỉ chủ sở hữu tổ chức mới gửi được yêu cầu hỗ trợ.",
    );
  }

  if (text.includes("PLATFORM_SUPPORT_NO_ORGANIZATION")) {
    throw new PlatformInputError(
      "Tài khoản chưa thuộc tổ chức nào nên chưa gửi được yêu cầu hỗ trợ.",
    );
  }

  if (text.includes("PLATFORM_SUPPORT_NOT_FOUND")) {
    throw new PlatformNotFoundError("Không tìm thấy yêu cầu hỗ trợ này.");
  }

  if (
    text.includes("PLATFORM_SUPPORT_SUBJECT_REQUIRED") ||
    text.includes("PLATFORM_SUPPORT_SUBJECT_TOO_LONG") ||
    text.includes("PLATFORM_SUPPORT_MESSAGE_REQUIRED") ||
    text.includes("PLATFORM_SUPPORT_MESSAGE_TOO_LONG") ||
    text.includes("PLATFORM_SUPPORT_STATUS_INVALID")
  ) {
    throw new PlatformInputError(
      "Nội dung yêu cầu không hợp lệ: tiêu đề 3–160 ký tự, nội dung 10–4000 ký tự.",
    );
  }

  if (text.includes("INQUIRY_NOT_FOUND")) {
    throw new PlatformNotFoundError("Không tìm thấy câu hỏi này.");
  }

  if (text.includes("INQUIRY_STATUS_INVALID")) {
    throw new PlatformInputError("Trạng thái phải là NEW, ANSWERED hoặc CLOSED.");
  }

  if (text.includes("INQUIRY_")) {
    throw new PlatformInputError(
      "Nội dung câu hỏi không hợp lệ. Kiểm tra lại độ dài của tên, email, số điện thoại và lời nhắn.",
    );
  }

  if (text.includes("PLATFORM_COMPANY_NOT_FOUND")) {
    throw new PlatformNotFoundError("Không tìm thấy công ty này.");
  }

  if (text.includes("PLATFORM_COMPANY_STATUS_INVALID")) {
    throw new PlatformInputError("Trạng thái phải là ACTIVE, SUSPENDED hoặc CLOSED.");
  }

  if (text.includes("PLATFORM_ACTION_INVALID")) {
    throw new PlatformInputError("Thao tác cần ghi nhật ký không hợp lệ.");
  }

  if (text.includes("42501") || error.code === "42501") {
    throw new PlatformForbiddenError(
      "Tài khoản của bạn không được phép làm việc này.",
    );
  }

  if (error.code === "P0002" || error.code === "PGRST116") {
    throw new PlatformNotFoundError("Không tìm thấy dữ liệu cần thao tác.");
  }

  if (error.code === "23505") {
    throw new PlatformConflictError("Dữ liệu này đã tồn tại.");
  }

  if (
    error.code === "23514" ||
    error.code === "23502" ||
    error.code === "22023" ||
    error.code === "22P02"
  ) {
    throw new PlatformInputError(
      "Một trường không hợp lệ hoặc vượt giới hạn. Kiểm tra lại độ dài và định dạng.",
    );
  }

  throw new Error(`Unable to ${action}: ${error.message}`);
}
