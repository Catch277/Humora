/**
 * The calendar already holds a holiday on that day (SCRUM-114).
 *
 * One row per day is what makes the payroll join unambiguous — two rows would double the coefficient —
 * so `holidays_organization_date_key` refuses the second one and the use case answers `409` before the
 * insert whenever it can see the collision.
 */
export class HolidayDateTakenError extends Error {
  constructor(date: string) {
    super(`Ngày ${date} đã có trong lịch ngày lễ. Hãy sửa ngày đó thay vì thêm mới.`);
    this.name = "HolidayDateTakenError";
  }
}
