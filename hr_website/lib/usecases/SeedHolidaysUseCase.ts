import type { HolidaySeedResult } from "@/lib/domain/entities/Holiday";
import type { IHolidayRepository } from "@/lib/domain/repositories/IHolidayRepository";
import { assertHolidayYear } from "@/lib/usecases/holidayInput";

/**
 * "Tạo lịch chuẩn" — fills one year of the calendar with the standard Vietnamese holidays (SCRUM-114).
 *
 * The list lives in SQL (`public.vietnam_holidays`), and the seed skips the days that already exist, so
 * pressing the button twice changes nothing and never overwrites an operator's own name or coefficient.
 * `hasLunar` comes back false on a year whose Tết and Giỗ Tổ the script does not know yet: the screen says
 * so instead of leaving the two most expensive days of the year out of the calendar silently.
 */
export class SeedHolidaysUseCase {
  constructor(private readonly holidayRepository: IHolidayRepository) {}

  async execute(input: { year: number }): Promise<HolidaySeedResult> {
    const year = assertHolidayYear(input.year);

    return this.holidayRepository.seedYear(year);
  }
}
