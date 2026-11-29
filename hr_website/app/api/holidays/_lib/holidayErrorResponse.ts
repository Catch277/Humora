import { NextResponse } from "next/server";

import { HolidayDateTakenError } from "@/lib/domain/errors/HolidayDateTakenError";
import { HolidayInputError } from "@/lib/domain/errors/HolidayInputError";
import { HolidayNotFoundError } from "@/lib/domain/errors/HolidayNotFoundError";

/** A body (or a query) the parser refused: the message names the field, and the caller can fix it. */
export function holidayBadRequest(message: string): NextResponse {
  return NextResponse.json({ error: message }, { status: 400 });
}

/**
 * The one place a holiday failure becomes a status code (SCRUM-114).
 *
 * `400` a payload only the use case could judge, `404` a day that is not in the caller's calendar, `409`
 * a day that already holds a holiday. Anything else is logged with the action and answered with the
 * caller-safe `fallback` sentence — never the driver's own text.
 */
export function holidayErrorResponse(
  error: unknown,
  action: string,
  fallback: string,
): NextResponse {
  if (error instanceof HolidayInputError) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  if (error instanceof HolidayNotFoundError) {
    return NextResponse.json({ error: error.message }, { status: 404 });
  }

  if (error instanceof HolidayDateTakenError) {
    return NextResponse.json({ error: error.message }, { status: 409 });
  }

  console.error(action, error);

  return NextResponse.json({ error: fallback }, { status: 500 });
}
