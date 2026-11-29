/** A holiday body the use case refused: the message names the offending field (SCRUM-114). */
export class HolidayInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HolidayInputError";
  }
}
