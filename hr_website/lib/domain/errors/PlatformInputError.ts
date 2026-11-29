/** A request to the platform/admin plane that the body parser refused (`400`). */
export class PlatformInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlatformInputError";
  }
}
