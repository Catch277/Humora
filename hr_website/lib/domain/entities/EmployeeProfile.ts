/**
 * Hồ sơ nhân sự (SCRUM-105): the employment record behind one account — loại hình làm việc (thử việc /
 * chính thức), chức danh, ngày vào làm, ngày kết thúc thử việc hoặc hợp đồng, thông tin liên hệ, và **một**
 * ảnh khuôn mặt dùng lại cho cả hồ sơ lẫn màn hình chấm công.
 *
 * It is a table of its own rather than columns on `users` on purpose: `users_select_authenticated`
 * (SCRUM-24) lets every member of the organization read the whole `users` table, and a phone number, a date
 * of birth and a probation deadline are not what a colleague should see next to a name and a role. The
 * record is readable by its owner and by the organization's owner only (`employee_profiles_select_scope`).
 *
 * Column names stay `snake_case` because they mirror the database (`AGENTS.md` boundary naming); the
 * use-case inputs below are `camelCase` and the repository does the translation.
 */

/**
 * `PROBATION` = thử việc, `OFFICIAL` = chính thức.
 *
 * Deliberately a vocabulary in the app and **not** a CHECK constraint in SQL (the SCRUM-103 lesson): the
 * column is a label the app renders, and a value this union does not list still has to render instead of
 * making the write that produced it fail. A code added here without a dictionary label is a typecheck
 * failure in `lib/i18n/labels.ts`, which is where it should be caught.
 */
export const EMPLOYMENT_TYPES = ["PROBATION", "OFFICIAL"] as const;

export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];

export interface EmployeeProfile {
  user_id: string;
  organization_id: string;
  /** Raw `employment_type`; compare through `isEmploymentType`, never with `===` on a string. */
  employment_type: string;
  job_title: string | null;
  phone: string | null;
  /** Calendar date (`YYYY-MM-DD`), Asia/Bangkok — a birthday has no time of day. */
  date_of_birth: string | null;
  start_date: string | null;
  probation_end_date: string | null;
  contract_end_date: string | null;
  /**
   * The object path in the private bucket `employee-face-photos`, never a URL. A screen renders it through
   * `GET /api/employee-profiles/{userId}/face-photo`, which mints a 60-second signed link.
   */
  face_photo_path: string | null;
  face_photo_updated_at: string | null;
  note: string | null;
  created_at: string;
  updated_at: string;
}

/** Every column the app reads, explicit — never `*` (AGENTS.md "Data & Supabase"). */
export const EMPLOYEE_PROFILE_COLUMNS =
  "user_id, organization_id, employment_type, job_title, phone, date_of_birth, start_date, probation_end_date, contract_end_date, face_photo_path, face_photo_updated_at, note, created_at, updated_at";

/** What the owner's form sends. Dates are `YYYY-MM-DD` or `null`; omitted fields keep their stored value. */
export interface SaveEmployeeProfileInput {
  userId: string;
  employmentType: EmploymentType;
  jobTitle: string | null;
  phone: string | null;
  dateOfBirth: string | null;
  startDate: string | null;
  probationEndDate: string | null;
  contractEndDate: string | null;
  note: string | null;
}

/**
 * Field limits, mirrored by the route parser so a too-long input answers `400` naming the field instead of a
 * `500` from the database. A phone number is 40 characters because the column is free text and a Vietnamese
 * number with spaces and a country code is still under 20.
 */
export const EMPLOYEE_PROFILE_LIMITS = {
  jobTitle: 120,
  phone: 40,
  note: 1000,
  /** Sanity bound for the date fields: an employment date before this is a typo, not history. */
  earliestDate: "1970-01-01",
} as const;

export function isEmploymentType(value: unknown): value is EmploymentType {
  return (
    typeof value === "string" &&
    (EMPLOYMENT_TYPES as readonly string[]).includes(value)
  );
}
