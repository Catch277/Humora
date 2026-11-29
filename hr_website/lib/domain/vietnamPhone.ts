/**
 * Vietnamese phone numbers (SCRUM-105) — the one rule the profile form and the API share.
 *
 * A Vietnamese number is written in several ways (`0912 345 678`, `0912345678`, `+84 912 345 678`,
 * `84912345678`) and all of them mean one number, so the value is **normalised** before it is judged and stored:
 * separators are dropped, a `+84`/`84` country code becomes a leading `0`, and the row keeps that single shape.
 * Two lengths are legal:
 *
 *   * mobile — `0` + `3/5/7/8/9` + 8 digits (10 digits), the five prefixes the Vietnamese carriers use;
 *   * landline — `02` + 9 digits (11 digits), e.g. `028 3822 1234`.
 *
 * Anything else (a 9-digit number, a foreign number, letters, an empty string) is refused, because this field is
 * how a manager reaches an employee and a half-typed number is worse than an empty one. The rule lives here rather
 * than in the dialog so the API cannot accept what the screen refused (or the other way round).
 */
const SEPARATORS = /[^\d+]/g;

/** `0912345678`, `0351234567`, … */
const MOBILE_PATTERN = /^0[35789]\d{8}$/;

/** `02838221234`, `02438561234`, … */
const LANDLINE_PATTERN = /^02\d{9}$/;

export const VIETNAM_PHONE_EXAMPLE = "0912 345 678";

/** The sentence the API and the dialog both show; kept next to the rule so the two cannot disagree. */
export const VIETNAM_PHONE_ERROR =
  "Số điện thoại không hợp lệ. Dùng số Việt Nam, ví dụ 0912 345 678.";

/**
 * The canonical local form (`0xxxxxxxxx`) of whatever was typed, or the compacted digits when the input is not a
 * Vietnamese number at all — callers check it with `isVietnamPhone` before storing.
 */
export function normalizeVietnamPhone(value: string): string {
  const compact = value.trim().replace(SEPARATORS, "");

  if (compact.startsWith("+84")) {
    return `0${compact.slice(3)}`;
  }

  // A pasted number often loses the plus; `84` followed by a full national number is the same thing.
  if (compact.startsWith("84") && compact.length >= 11) {
    return `0${compact.slice(2)}`;
  }

  return compact;
}

/** True for a mobile or a landline number in any of the accepted spellings. */
export function isVietnamPhone(value: string): boolean {
  const normalized = normalizeVietnamPhone(value);

  return MOBILE_PATTERN.test(normalized) || LANDLINE_PATTERN.test(normalized);
}
