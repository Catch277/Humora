import { businessToday } from "@/lib/usecases/businessDay";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Whole days from today to `date`, in **Asia/Bangkok** (SCRUM-105): negative when the date has passed, `0`
 * when it is today, `null` when there is no date to compare.
 *
 * Both sides are reduced to a calendar day in the same zone before subtracting, so the answer does not depend
 * on the browser's timezone or on the hour of the day: a probation that ends tomorrow is "còn 1 ngày" at
 * 08:00 and at 23:00, and a deadline that is today is "0", never "−1" because of a UTC offset. The same rule
 * `businessDay.ts` applies to every other date in this app.
 */
export function daysUntilDate(
  date: string | null,
  now: Date = new Date(),
): number | null {
  if (!date) {
    return null;
  }

  const target = Date.parse(`${date}T00:00:00Z`);
  const today = Date.parse(`${businessToday(now)}T00:00:00Z`);

  if (Number.isNaN(target) || Number.isNaN(today)) {
    return null;
  }

  return Math.round((target - today) / MS_PER_DAY);
}
