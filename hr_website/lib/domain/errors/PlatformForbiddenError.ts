/** A capability the caller does not hold on the platform plane (`403`). */
export class PlatformForbiddenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlatformForbiddenError";
  }
}
