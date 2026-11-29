/**
 * The holiday is not in the caller's calendar (SCRUM-114).
 *
 * "Not there" and "another organization's" are deliberately the same answer: RLS decides which rows exist,
 * so a delete or an edit that matched nothing cannot tell the caller which of the two happened.
 */
export class HolidayNotFoundError extends Error {
  constructor() {
    super("Không tìm thấy ngày lễ này trong lịch của tổ chức.");
    this.name = "HolidayNotFoundError";
  }
}
