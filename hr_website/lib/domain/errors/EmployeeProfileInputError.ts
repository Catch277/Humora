/**
 * SCRUM-105: an employment record whose fields cannot be stored as given — an end date before the start
 * date, an employment type the vocabulary does not know, a note past its limit.
 *
 * The message names the offending field, because the owner is reading it next to a form and "dữ liệu không
 * hợp lệ" would leave them guessing which box to fix.
 */
export class EmployeeProfileInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EmployeeProfileInputError";
  }
}
