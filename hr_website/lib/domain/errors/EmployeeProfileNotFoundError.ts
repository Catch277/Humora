/** SCRUM-105: no employment record for that account (or the caller may not see it, which reads the same). */
export class EmployeeProfileNotFoundError extends Error {
  constructor() {
    super("Không tìm thấy hồ sơ nhân sự.");
    this.name = "EmployeeProfileNotFoundError";
  }
}
