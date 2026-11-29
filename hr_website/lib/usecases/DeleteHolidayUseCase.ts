import type { IHolidayRepository } from "@/lib/domain/repositories/IHolidayRepository";

/**
 * Removes one day from the calendar (SCRUM-114).
 *
 * It deliberately touches no payslip: the money a payslip holds is a **snapshot** (`payslip_work_lines`),
 * so a published month keeps the figure it was built from and only the *next* "Tạo bản nháp" changes. That
 * is also why a wrongly added holiday is cheap to fix — remove it, regenerate the draft, done.
 */
export class DeleteHolidayUseCase {
  constructor(private readonly holidayRepository: IHolidayRepository) {}

  async execute(id: string): Promise<void> {
    await this.holidayRepository.delete(id);
  }
}
