export const IST_TIMEZONE = "Asia/Kolkata" as const;
export const IST_CUTOFF_HOUR = 22; // 10:00 PM IST

const IST_OFFSET_MS = 330 * 60 * 1000; // UTC+05:30
const MS_PER_DAY = 86_400_000;

export type SubscriptionFrequency =
  | "daily"
  | "alternate"
  | "weekdays"
  | "weekends"
  | "custom";

export type SubscriptionStatus = "active" | "paused" | "cancelled";

/**
 * Day-of-week index used by `customDays`:
 * 0 = Sunday, 1 = Monday, 2 = Tuesday, 3 = Wednesday, 4 = Thursday, 5 = Friday, 6 = Saturday.
 */
export type DayOfWeekIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface ScheduleCheckSubscription {
  status: SubscriptionStatus;
  frequency: SubscriptionFrequency;
  customDays?: number[] | null;
  startDate: string;
  pauseFrom?: string | null;
  pauseTo?: string | null;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function toShiftedISTDate(now: Date = new Date()): Date {
  return new Date(now.getTime() + IST_OFFSET_MS);
}

function formatUTCDate(d: Date): string {
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

export function isValidCalendarDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [yStr, mStr, dStr] = dateStr.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  const utc = new Date(Date.UTC(y, m - 1, d));
  return (
    utc.getUTCFullYear() === y &&
    utc.getUTCMonth() + 1 === m &&
    utc.getUTCDate() === d
  );
}

export function parseDateUTC(dateStr: string): number {
  const [yStr, mStr, dStr] = dateStr.split("-");
  return Date.UTC(Number(yStr), Number(mStr) - 1, Number(dStr));
}

export function getTodayIST(now: Date = new Date()): string {
  return formatUTCDate(toShiftedISTDate(now));
}

export function addDaysIST(dateStr: string, days: number): string {
  const shifted = new Date(parseDateUTC(dateStr) + days * MS_PER_DAY);
  return formatUTCDate(shifted);
}

export function getTomorrowIST(now: Date = new Date()): string {
  return addDaysIST(getTodayIST(now), 1);
}

export function formatServerTimeIST(now: Date = new Date()): string {
  const ist = toShiftedISTDate(now);
  return `${formatUTCDate(ist)}T${pad2(ist.getUTCHours())}:${pad2(ist.getUTCMinutes())}:${pad2(ist.getUTCSeconds())}+05:30`;
}

/**
 * Returns tomorrow's IST date if strictly before 22:00:00 IST,
 * or day-after-tomorrow's IST date at/after 22:00:00 IST.
 */
export function getEarliestEditableDateIST(now: Date = new Date()): string {
  const ist = toShiftedISTDate(now);
  const today = formatUTCDate(ist);
  const isBeforeCutoff = ist.getUTCHours() < IST_CUTOFF_HOUR;
  return addDaysIST(today, isBeforeCutoff ? 1 : 2);
}

export function isDateEditableIST(
  deliveryDate: string,
  now: Date = new Date()
): boolean {
  if (!isValidCalendarDate(deliveryDate)) return false;
  return deliveryDate >= getEarliestEditableDateIST(now);
}

/**
 * Determines whether a subscription is scheduled for delivery on `date` (`YYYY-MM-DD`).
 * Uses `0 = Sun ... 6 = Sat` via UTC day-of-week on `Date.UTC(y, m - 1, d)`.
 */
export function isSubscriptionScheduledForDate(
  sub: ScheduleCheckSubscription,
  date: string
): boolean {
  if (!isValidCalendarDate(date) || !isValidCalendarDate(sub.startDate)) {
    return false;
  }

  if (sub.status === "cancelled") {
    return false;
  }

  // Indefinite pause when both bounds are null.
  if (sub.status === "paused" && !sub.pauseFrom && !sub.pauseTo) {
    return false;
  }

  if (date < sub.startDate) {
    return false;
  }

  // Future or active vacation pause window: skip only dates inside [pauseFrom, pauseTo].
  if (sub.pauseFrom && sub.pauseTo && date >= sub.pauseFrom && date <= sub.pauseTo) {
    return false;
  }

  const targetMs = parseDateUTC(date);
  const dayOfWeek = new Date(targetMs).getUTCDay();

  switch (sub.frequency) {
    case "daily":
      return true;
    case "alternate": {
      const startMs = parseDateUTC(sub.startDate);
      const diffDays = Math.round((targetMs - startMs) / MS_PER_DAY);
      return diffDays >= 0 && diffDays % 2 === 0;
    }
    case "weekdays":
      return dayOfWeek >= 1 && dayOfWeek <= 5;
    case "weekends":
      return dayOfWeek === 0 || dayOfWeek === 6;
    case "custom":
      return Array.isArray(sub.customDays) && sub.customDays.includes(dayOfWeek);
    default:
      return false;
  }
}
