import { NextResponse } from "next/server";

import { PlatformConflictError } from "@/lib/domain/errors/PlatformConflictError";
import { PlatformForbiddenError } from "@/lib/domain/errors/PlatformForbiddenError";
import { PlatformInputError } from "@/lib/domain/errors/PlatformInputError";
import { PlatformNotFoundError } from "@/lib/domain/errors/PlatformNotFoundError";

/** A body the parser refused: the sentence names the field, so the caller can fix it. */
export function platformBadRequest(message: string): NextResponse {
  return NextResponse.json({ error: message }, { status: 400 });
}

/**
 * The one place a platform-plane failure becomes a status code (SCRUM-109…112), mirroring
 * `crmErrorResponse`: the repository already classified the failure by the token its SQL function raised,
 * so this file never matches a message. Anything unrecognised is logged with the action and answered with
 * the caller-safe `fallback` — never the driver's own text.
 */
export function platformErrorResponse(
  error: unknown,
  action: string,
  fallback: string,
): NextResponse {
  if (error instanceof PlatformForbiddenError) {
    return NextResponse.json({ error: error.message }, { status: 403 });
  }

  if (error instanceof PlatformNotFoundError) {
    return NextResponse.json({ error: error.message }, { status: 404 });
  }

  if (error instanceof PlatformConflictError) {
    return NextResponse.json({ error: error.message }, { status: 409 });
  }

  if (error instanceof PlatformInputError) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  console.error(action, error);

  return NextResponse.json({ error: fallback }, { status: 500 });
}
