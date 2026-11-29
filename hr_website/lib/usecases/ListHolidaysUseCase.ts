import type { Holiday } from "@/lib/domain/entities/Holiday";
import type { IHolidayRepository } from "@/lib/domain/repositories/IHolidayRepository";
import { assertHolidayYear } from "@/lib/usecases/holidayInput";

/**
 * The holiday calendar of one year (SCRUM-114).
 *
 * A year read is one small query (a Vietnamese year holds ~11–15 days), so there is no pagination and no
 * filter beyond the year: the calendar screen shows the whole year at once, and the payroll drawer asks for
 * the year of the payslip it is opening.
 */
export class ListHolidaysUseCase {
  constructor(private readonly holidayRepository: IHolidayRepository) {}

  async execute(input: { year: number }): Promise<Holiday[]> {
    const year = assertHolidayYear(input.year);

    return this.holidayRepository.findByYear(year);
  }
}
