/**
 * A state conflict (`409`): the last platform admin cannot be removed, a code the vocabulary already
 * holds, a row that is already in the requested state.
 */
export class PlatformConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlatformConflictError";
  }
}
