/**
 * The **term** of a customer contract, in whole months (SCRUM-105): `customer_contracts` stores a start date and
 * an end date, and "12 tháng" is the way a person reads that pair.
 *
 * The term is derived rather than stored, for the same reason `EXPIRING` is (SCRUM-101): two columns that claim
 * the same fact would drift the moment somebody corrects a date. Every reader therefore agrees by construction —
 * the contract dialog's preset buttons, the customer row on `/customers`, and the renewal default.
 *
 * `0` means "cannot tell": a missing date, an unparsable one, or an end before the start. A caller renders that
 * as "—" instead of "0 tháng".
 */
export function contractTermMonths(
  start: string | null,
  end: string | null,
): number {
  if (!start || !end) {
    return 0;
  }

  const [startYear, startMonth, startDay] = start.split("-").map(Number);
  const [endYear, endMonth, endDay] = end.split("-").map(Number);

  if (
    !Number.isFinite(startYear) ||
    !Number.isFinite(endYear) ||
    !Number.isFinite(startMonth) ||
    !Number.isFinite(endMonth)
  ) {
    return 0;
  }

  const months = (endYear - startYear) * 12 + (endMonth - startMonth);

  if (months < 0) {
    return 0;
  }

  // A term that ends a few days before the same day of the month (31/01 → 28/02) is still one month, so a partial
  // month is not counted; a truly shorter term answers 0 rather than 1.
  return endDay < startDay ? Math.max(0, months - 1) : months;
}

/** The preset terms the contract dialog offers; a bespoke term is typed into the end date instead. */
export const CONTRACT_TERM_PRESETS = [3, 6, 12, 24, 36] as const;
