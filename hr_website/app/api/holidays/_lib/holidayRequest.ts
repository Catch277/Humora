import { businessToday } from "@/lib/usecases/businessDay";

/** The UUID shape every dynamic segment is checked against. */
export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ParseResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

/** The body of a holiday write: every field is `unknown` until the use case normalises it. */
export type HolidayBody = {
  holidayDate: unknown;
  name: unknown;
  kind: unknown;
  coefficient: unknown;
  note: unknown;
};

/**
 * `?year=` — absent means the current business year, so `GET /api/holidays` without a query answers the
 * calendar the screen opens on. The Asia/Bangkok year is the one the payroll period uses, not the server's.
 */
export function parseHolidayYear(value: string | null): ParseResult<number> {
  if (value === null || value.trim() === "") {
    return { ok: true, value: Number(businessToday().slice(0, 4)) };
  }

  const year = Number(value);

  if (!Number.isInteger(year)) {
    return { ok: false, error: "year phải là một số nguyên." };
  }

  return { ok: true, value: year };
}

/**
 * Reads the JSON body of a holiday write.
 *
 * Only the *transport* is judged here (valid JSON, one object); the field rules live in
 * `normalizeHolidayFields` (`lib/usecases/holidayInput.ts`) and answer `400` naming the offending field, so
 * the route and the use case cannot disagree about what a valid holiday looks like.
 */
export async function readHolidayBody(
  request: Request,
): Promise<ParseResult<HolidayBody>> {
  let parsed: unknown;

  try {
    parsed = await request.json();
  } catch {
    return { ok: false, error: "Nội dung yêu cầu phải là JSON hợp lệ." };
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { ok: false, error: "Nội dung yêu cầu phải là một đối tượng JSON." };
  }

  const body = parsed as Record<string, unknown>;

  return {
    ok: true,
    value: {
      holidayDate: body.holidayDate,
      name: body.name,
      kind: body.kind,
      coefficient: body.coefficient,
      note: body.note,
    },
  };
}

/** The body of `POST /api/holidays/seed`: `{ "year": 2027 }`. */
export function parseSeedBody(body: unknown): ParseResult<{ year: number }> {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, error: "Nội dung yêu cầu phải là một đối tượng JSON." };
  }

  const raw = (body as Record<string, unknown>).year;
  const year = typeof raw === "number" ? raw : Number(raw);

  if (!Number.isInteger(year)) {
    return { ok: false, error: "year là bắt buộc và phải là một số nguyên." };
  }

  return { ok: true, value: { year } };
}
