/**
 * Một ảnh khuôn mặt dùng lại của mỗi nhân viên (SCRUM-105): the object path convention, the accepted types
 * and the size limit.
 *
 * The vocabulary lives in `lib/domain` rather than next to the Storage client because two layers need it and
 * neither may depend on the other: the route handler validates what a browser uploaded, and
 * `SetEmployeeFacePhotoUseCase` refuses a path that names somebody else's folder. Only the client calls
 * (upload / sign / delete) belong to `lib/infrastructure/employeeFacePhotoStorage.ts`.
 *
 * The path is `<organization_id>/<user_id>/face-<stamp>.<ext>`, decided entirely by the folder names because
 * the `storage` schema cannot join `public.employee_profiles`:
 *
 *   (storage.foldername(name))[1] = the organization the face belongs to
 *   (storage.foldername(name))[2] = the employee the face belongs to
 */

/** The three types the private bucket accepts, mirrored by `employee-face-photos.allowed_mime_types`. */
export const EMPLOYEE_FACE_PHOTO_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export type EmployeeFacePhotoMimeType =
  (typeof EMPLOYEE_FACE_PHOTO_MIME_TYPES)[number];

/** 5 MB, the bucket's own `file_size_limit`; checked in the route so an oversized file answers `400`. */
export const EMPLOYEE_FACE_PHOTO_MAX_BYTES = 5 * 1024 * 1024;

export function isEmployeeFacePhotoMimeType(
  value: string,
): value is EmployeeFacePhotoMimeType {
  return (EMPLOYEE_FACE_PHOTO_MIME_TYPES as readonly string[]).includes(value);
}

/**
 * Checked before a path is stored *and* before one is signed, so a hand-written value is answered as "no
 * photo" instead of being handed to the browser as an address (the `attendancePhotoStorage` rule).
 */
const EMPLOYEE_FACE_PHOTO_PATH_PATTERN =
  /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/face-[A-Za-z0-9._-]+$/;

export function isEmployeeFacePhotoPath(value: string): boolean {
  return EMPLOYEE_FACE_PHOTO_PATH_PATTERN.test(value.trim());
}

/**
 * Builds the object path for a new photo. The timestamp is what makes a replacement a *new* object: the
 * bucket has no UPDATE policy on purpose, so the old file is deleted explicitly and a browser that cached the
 * previous signed URL can never show the previous face.
 */
export function employeeFacePhotoPath(
  organizationId: string,
  userId: string,
  mimeType: EmployeeFacePhotoMimeType,
): string {
  const extension =
    mimeType === "image/png" ? "png" : mimeType === "image/webp" ? "webp" : "jpg";
  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d+Z$/, "Z");

  return `${organizationId}/${userId}/face-${stamp}.${extension}`;
}
