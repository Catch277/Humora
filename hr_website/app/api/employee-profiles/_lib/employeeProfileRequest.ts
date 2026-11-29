/**
 * HTTP-layer payload parsing for `PUT /api/employee-profiles/[userId]` (SCRUM-105).
 *
 * In a private folder (`_lib` is opted out of routing) so the validation stays in the HTTP layer while the
 * use case owns the rules that need more than a field: the date *order*, the birthday not being in the
 * future, the employment-type vocabulary. What is checked here is only "is this the shape the API
 * documents", and an optional field is accepted as omitted **or** `null`, because the dialog clears boxes
 * with `value || null` (the SCRUM-39 lesson).
 */

import {
  EMPLOYEE_PROFILE_LIMITS,
  type EmploymentType,
  isEmploymentType,
} from "@/lib/domain/entities/EmployeeProfile";

export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export type ParsedEmployeeProfileRequest = {
  employmentType: EmploymentType;
  jobTitle: string | null;
  phone: string | null;
  dateOfBirth: string | null;
  startDate: string | null;
  probationEndDate: string | null;
  contractEndDate: string | null;
  note: string | null;
};

export type EmployeeProfileRequestResult =
  | { ok: true; input: ParsedEmployeeProfileRequest }
  | { ok: false; error: string };

/** A text field: absent or `null` is "not filled in"; anything else has to be a string within its limit. */
function parseText(
  value: unknown,
  field: string,
  max: number,
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (value === undefined || value === null) {
    return { ok: true, value: null };
  }

  if (typeof value !== "string") {
    return { ok: false, error: `${field} phải là chuỗi hoặc null.` };
  }

  if (value.length > max) {
    return { ok: false, error: `${field} tối đa ${max} ký tự.` };
  }

  return { ok: true, value };
}

/** A calendar field the API carries as `YYYY-MM-DD`; whether the day exists is the use case's check. */
function parseDate(
  value: unknown,
  field: string,
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (value === undefined || value === null) {
    return { ok: true, value: null };
  }

  if (typeof value !== "string" || !DATE_PATTERN.test(value.trim())) {
    return { ok: false, error: `${field} phải có dạng YYYY-MM-DD hoặc null.` };
  }

  return { ok: true, value: value.trim() };
}

export function parseEmployeeProfileRequest(
  payload: unknown,
): EmployeeProfileRequestResult {
  if (typeof payload !== "object" || payload === null) {
    return { ok: false, error: "Nội dung yêu cầu phải là một đối tượng JSON." };
  }

  const body = payload as Record<string, unknown>;

  if (!isEmploymentType(body.employment_type)) {
    return {
      ok: false,
      error: "employment_type phải là PROBATION hoặc OFFICIAL.",
    };
  }

  const jobTitle = parseText(
    body.job_title,
    "job_title",
    EMPLOYEE_PROFILE_LIMITS.jobTitle,
  );

  if (!jobTitle.ok) {
    return jobTitle;
  }

  const phone = parseText(body.phone, "phone", EMPLOYEE_PROFILE_LIMITS.phone);

  if (!phone.ok) {
    return phone;
  }

  const note = parseText(body.note, "note", EMPLOYEE_PROFILE_LIMITS.note);

  if (!note.ok) {
    return note;
  }

  const dateOfBirth = parseDate(body.date_of_birth, "date_of_birth");

  if (!dateOfBirth.ok) {
    return dateOfBirth;
  }

  const startDate = parseDate(body.start_date, "start_date");

  if (!startDate.ok) {
    return startDate;
  }

  const probationEndDate = parseDate(
    body.probation_end_date,
    "probation_end_date",
  );

  if (!probationEndDate.ok) {
    return probationEndDate;
  }

  const contractEndDate = parseDate(body.contract_end_date, "contract_end_date");

  if (!contractEndDate.ok) {
    return contractEndDate;
  }

  return {
    ok: true,
    input: {
      employmentType: body.employment_type,
      jobTitle: jobTitle.value,
      phone: phone.value,
      dateOfBirth: dateOfBirth.value,
      startDate: startDate.value,
      probationEndDate: probationEndDate.value,
      contractEndDate: contractEndDate.value,
      note: note.value,
    },
  };
}
