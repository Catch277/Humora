/**
 * Small shared helpers for the platform screens (SCRUM-109…112).
 *
 * Every admin route answers `{ error }` on failure (the recipe in `app/api/_lib/platformErrorResponse.ts`),
 * so one reader keeps the five screens from inventing five ways to find the sentence.
 */

/** The `error` sentence of a JSON payload, or `""` when there is none. */
export function errorMessageOf(payload: unknown): string {
  if (
    typeof payload === "object" &&
    payload !== null &&
    !Array.isArray(payload) &&
    "error" in payload
  ) {
    const value = (payload as { error?: unknown }).error;

    if (typeof value === "string") {
      return value;
    }
  }

  return "";
}

/** Reads a failed `Response` and answers the server's sentence (or the caller's fallback). */
export async function readErrorMessage(
  response: Response,
  fallback: string,
): Promise<string> {
  const payload: unknown = await response.json().catch(() => null);

  return errorMessageOf(payload) || fallback;
}
