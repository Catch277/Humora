import type { Holiday } from "@/lib/domain/entities/Holiday";
import { HolidayDateTakenError } from "@/lib/domain/errors/HolidayDateTakenError";
import type { IHolidayRepository } from "@/lib/domain/repositories/IHolidayRepository";
import { normalizeHolidayFields } from "@/lib/usecases/holidayInput";

/**
 * Edits one day of the calendar (SCRUM-114).
 *
 * Every field is editable, **including the date** — moving a holiday the operator filed on the wrong day is
 * the whole reason this use case exists instead of delete-and-create, and it keeps the row's `created_by`.
 * Moving it onto another row of the same year is a `409`, exactly like creating a duplicate.
 */
export class UpdateHolidayUseCase {
  constructor(private readonly holidayRepository: IHolidayRepository) {}

  async execute(input: {
    id: string;
    holidayDate: unknown;
    name: unknown;
    kind: unknown;
    coefficient: unknown;
    note: unknown;
  }): Promise<Holiday> {
    const fields = normalizeHolidayFields(input);
    const year = Number(fields.holidayDate.slice(0, 4));
    const calendar = await this.holidayRepository.findByYear(year);

    if (
      calendar.some(
        (holiday) =>
          holiday.holiday_date === fields.holidayDate && holiday.id !== input.id,
      )
    ) {
      throw new HolidayDateTakenError(fields.holidayDate);
    }

    return this.holidayRepository.update(input.id, fields);
  }
}
