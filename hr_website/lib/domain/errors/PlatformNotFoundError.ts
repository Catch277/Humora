/** A row the caller asked for that is not there — or not theirs (`404`). */
export class PlatformNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlatformNotFoundError";
  }
}
