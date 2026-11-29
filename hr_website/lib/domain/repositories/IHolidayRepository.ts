import type {
  CreateHolidayInput,
  Holiday,
  HolidaySeedResult,
  UpdateHolidayInput,
} from "@/lib/domain/entities/Holiday";

/**
 * The holiday calendar of the caller's organization (SCRUM-114).
 *
 * No method takes an organization id: RLS decides which rows exist and every write carries the
 * `organization_id` column default `current_organization_id()`, exactly like the facility catalogue.
 */
export interface IHolidayRepository {
  /** Every holiday of one calendar year, ordered by date. */
  findByYear(year: number): Promise<Holiday[]>;
  create(input: CreateHolidayInput): Promise<Holiday>;
  update(id: string, input: UpdateHolidayInput): Promise<Holiday>;
  /** Throws `HolidayNotFoundError` when the row is not there (or is another tenant's). */
  delete(id: string): Promise<void>;
  /**
   * "Tạo lịch chuẩn" — asks the database to insert the standard Vietnamese calendar of `year`, skipping the
   * days that already exist. The list itself lives in SQL (`public.vietnam_holidays`), so the seed and the
   * calendar can never disagree about where Tết fell in a given year.
   */
  seedYear(year: number): Promise<HolidaySeedResult>;
}
