import {
  EMPLOYEE_PROFILE_LIMITS,
  EMPLOYMENT_TYPES,
  isEmploymentType,
  type EmployeeProfile,
  type SaveEmployeeProfileInput,
} from "@/lib/domain/entities/EmployeeProfile";
import { EmployeeProfileForbiddenError } from "@/lib/domain/errors/EmployeeProfileForbiddenError";
import { EmployeeProfileInputError } from "@/lib/domain/errors/EmployeeProfileInputError";
import type { IEmployeeProfileRepository } from "@/lib/domain/repositories/IEmployeeProfileRepository";
import { isOwnerRole } from "@/lib/domain/roles";
import {
  isVietnamPhone,
  normalizeVietnamPhone,
  VIETNAM_PHONE_ERROR,
} from "@/lib/domain/vietnamPhone";
import { businessToday } from "@/lib/usecases/businessDay";

export type SaveEmployeeProfileCommand = SaveEmployeeProfileInput & {
  callerRole: string;
};

/** `YYYY-MM-DD`, the shape a `<input type="date">` produces and a `date` column accepts. */
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Trims a free-text field: `""` and `null` both mean "not filled in", which is what the column stores, while
 * a value past the documented limit is answered as a sentence naming the field rather than as a `500`.
 */
function normalizeText(
  value: string | null,
  label: string,
  max: number,
): string | null {
  if (value === null) {
    return null;
  }

  const trimmed = value.trim();

  if (trimmed.length === 0) {
    return null;
  }

  if (trimmed.length > max) {
    throw new EmployeeProfileInputError(
      `${label} không được dài quá ${max} ký tự.`,
    );
  }

  return trimmed;
}

/**
 * Creates or replaces an account's employment record (SCRUM-105) — the action behind the "Hồ sơ" dialog on
 * `/staff`.
 *
 * Owner-only (repeated here, as the recipe asks: the route's `staff:manage` is the first of three layers and
 * `employee_profiles_insert_owner` is the third). Every rule the database expresses is checked first, so the
 * owner reads "Ngày kết thúc thử việc phải sau ngày vào làm." next to the form instead of a `23514`:
 *
 *   * the employment type must be one the vocabulary knows (`PROBATION` / `OFFICIAL`);
 *   * a phone number must be a Vietnamese one — mobile (`0` + `3/5/7/8/9`) or landline (`02…`) — and is stored as
 *     `0xxxxxxxxx` whatever was typed (`lib/domain/vietnamPhone.ts`);
 *   * the dates must be real calendar dates (not `2026-02-31`) and in that order;
 *   * a date of birth cannot be in the future.
 *
 * The face photo is **not** part of this command: it travels through `SetEmployeeFacePhotoUseCase`, because
 * it is the one column the employee themselves may write.
 */
export class SaveEmployeeProfileUseCase {
  constructor(
    private readonly profileRepository: IEmployeeProfileRepository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async execute(
    input: SaveEmployeeProfileCommand,
  ): Promise<EmployeeProfile> {
    if (!isOwnerRole(input.callerRole)) {
      throw new EmployeeProfileForbiddenError();
    }

    if (!isEmploymentType(input.employmentType)) {
      throw new EmployeeProfileInputError(
        `Loại hình làm việc phải là một trong: ${EMPLOYMENT_TYPES.join(", ")}.`,
      );
    }

    const jobTitle = normalizeText(
      input.jobTitle,
      "Chức danh",
      EMPLOYEE_PROFILE_LIMITS.jobTitle,
    );
    const phone = this.normalizePhone(input.phone);
    const note = normalizeText(input.note, "Ghi chú", EMPLOYEE_PROFILE_LIMITS.note);
    const dateOfBirth = this.normalizeDate(input.dateOfBirth, "Ngày sinh");
    const startDate = this.normalizeDate(input.startDate, "Ngày vào làm");
    const probationEndDate = this.normalizeDate(
      input.probationEndDate,
      "Ngày kết thúc thử việc",
    );
    const contractEndDate = this.normalizeDate(
      input.contractEndDate,
      "Ngày hết hạn hợp đồng",
    );

    // A birthday after today is a typo, and the screen shows the age it implies.
    if (dateOfBirth && dateOfBirth > businessToday(this.now())) {
      throw new EmployeeProfileInputError("Ngày sinh không thể ở tương lai.");
    }

    if (startDate && probationEndDate && probationEndDate < startDate) {
      throw new EmployeeProfileInputError(
        "Ngày kết thúc thử việc phải bằng hoặc sau ngày vào làm.",
      );
    }

    if (startDate && contractEndDate && contractEndDate < startDate) {
      throw new EmployeeProfileInputError(
        "Ngày hết hạn hợp đồng phải bằng hoặc sau ngày vào làm.",
      );
    }

    if (probationEndDate && contractEndDate && contractEndDate < probationEndDate) {
      throw new EmployeeProfileInputError(
        "Ngày hết hạn hợp đồng phải bằng hoặc sau ngày kết thúc thử việc.",
      );
    }

    return this.profileRepository.save({
      userId: input.userId,
      employmentType: input.employmentType,
      jobTitle,
      phone,
      dateOfBirth,
      startDate,
      probationEndDate,
      contractEndDate,
      note,
    });
  }

  /**
   * A blank box is `null`; anything else has to be a **Vietnamese** number (`lib/domain/vietnamPhone.ts`), and it is
   * stored in one canonical shape (`0xxxxxxxxx`) so a later search or a phone dialer never sees three spellings of
   * the same person. The rule is shared with the dialog, which disables Save on the same answer.
   */
  private normalizePhone(value: string | null): string | null {
    if (value === null) {
      return null;
    }

    const trimmed = value.trim();

    if (trimmed.length === 0) {
      return null;
    }

    if (trimmed.length > EMPLOYEE_PROFILE_LIMITS.phone) {
      throw new EmployeeProfileInputError("Số điện thoại tối đa 40 ký tự.");
    }

    if (!isVietnamPhone(trimmed)) {
      throw new EmployeeProfileInputError(VIETNAM_PHONE_ERROR);
    }

    return normalizeVietnamPhone(trimmed);
  }

  /**
   * A blank box is `null`. A malformed or impossible date is refused here, because the column would accept
   * `2026-02-31` as a Postgres error the caller cannot read; the round-trip check is the same one the other
   * request parsers use.
   */
  private normalizeDate(value: string | null, label: string): string | null {
    if (value === null || value.trim().length === 0) {
      return null;
    }

    const trimmed = value.trim();

    if (!DATE_PATTERN.test(trimmed)) {
      throw new EmployeeProfileInputError(`${label} phải có dạng YYYY-MM-DD.`);
    }

    if (trimmed < EMPLOYEE_PROFILE_LIMITS.earliestDate) {
      throw new EmployeeProfileInputError(`${label} không hợp lệ.`);
    }

    const [year, month, day] = trimmed.split("-").map(Number);
    const parsed = new Date(Date.UTC(year, month - 1, day));

    if (
      parsed.getUTCFullYear() !== year ||
      parsed.getUTCMonth() !== month - 1 ||
      parsed.getUTCDate() !== day
    ) {
      throw new EmployeeProfileInputError(`${label} không phải ngày hợp lệ.`);
    }

    return trimmed;
  }
}
