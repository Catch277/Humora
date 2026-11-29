import type { Holiday } from "@/lib/domain/entities/Holiday";
import { HolidayDateTakenError } from "@/lib/domain/errors/HolidayDateTakenError";
import type { IHolidayRepository } from "@/lib/domain/repositories/IHolidayRepository";
import { normalizeHolidayFields } from "@/lib/usecases/holidayInput";

/**
 * Adds one day to the calendar (SCRUM-114).
 *
 * The duplicate is refused **before** the insert whenever the calendar of that year is visible, so two
 * holidays on one day are a `409` with a sentence rather than a `23505`. `holidays_organization_date_key`
 * stays the backstop — and it matters beyond tidiness: `payroll_work_lines` joins on the date, so a second
 * row for the same day would apply the coefficient twice.
 */
export class CreateHolidayUseCase {
  constructor(private readonly holidayRepository: IHolidayRepository) {}

  async execute(input: {
    holidayDate: unknown;
    name: unknown;
    kind: unknown;
    coefficient: unknown;
    note: unknown;
    createdBy: string;
  }): Promise<Holiday> {
    const fields = normalizeHolidayFields(input);
    const year = Number(fields.holidayDate.slice(0, 4));
    const calendar = await this.holidayRepository.findByYear(year);

    if (calendar.some((holiday) => holiday.holiday_date === fields.holidayDate)) {
      throw new HolidayDateTakenError(fields.holidayDate);
    }

    return this.holidayRepository.create({
      ...fields,
      // Ownership comes from the session, never from the body.
      createdBy: input.createdBy,
    });
  }
}
