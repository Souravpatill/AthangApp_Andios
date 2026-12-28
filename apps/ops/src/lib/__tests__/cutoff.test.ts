import { describe, expect, it } from "vitest";
import {
  addDaysIST,
  createSubscriptionSchema,
  dateStringSchema,
  getEarliestEditableDateIST,
  getTodayIST,
  getTomorrowIST,
  isDateEditableIST,
  isSubscriptionScheduledForDate,
  updateSubscriptionSchema,
} from "@athang/shared";

/**
 * Helper to construct a UTC Date from an IST wall-clock timestamp.
 */
function ist(isoNoTz: string): Date {
  return new Date(`${isoNoTz}+05:30`);
}

describe("IST 10:00 PM cutoff & date rollover", () => {
  it("allows editing tomorrow at 21:59:59 IST", () => {
    const now = ist("2026-12-28T21:59:59");
    expect(getTodayIST(now)).toBe("2026-12-28");
    expect(getTomorrowIST(now)).toBe("2026-12-29");
    expect(getEarliestEditableDateIST(now)).toBe("2026-12-29");
    expect(isDateEditableIST("2026-12-29", now)).toBe(true);
    expect(isDateEditableIST("2026-12-28", now)).toBe(false);
  });

  it("locks tomorrow at exactly 22:00:00 IST and shifts earliest editable to day-after-tomorrow", () => {
    const now = ist("2026-12-28T22:00:00");
    expect(getEarliestEditableDateIST(now)).toBe("2026-12-30");
    expect(isDateEditableIST("2026-12-29", now)).toBe(false);
    expect(isDateEditableIST("2026-12-30", now)).toBe(true);
  });

  it("locks tomorrow at 22:00:01 IST", () => {
    const now = ist("2026-12-28T22:00:01");
    expect(getEarliestEditableDateIST(now)).toBe("2026-12-30");
    expect(isDateEditableIST("2026-12-29", now)).toBe(false);
    expect(isDateEditableIST("2026-12-30", now)).toBe(true);
  });

  it("handles post-midnight 00:30:00 IST cleanly (same IST day before UTC midnight)", () => {
    // 00:30 IST on Dec 29 is 19:00 UTC on Dec 28
    const now = ist("2026-12-29T00:30:00");
    expect(getTodayIST(now)).toBe("2026-12-29");
    expect(getTomorrowIST(now)).toBe("2026-12-30");
    expect(getEarliestEditableDateIST(now)).toBe("2026-12-30");
    expect(isDateEditableIST("2026-12-30", now)).toBe(true);
  });

  it("handles Dec 31 -> Jan 1 month & year rollover before and after 22:00 IST", () => {
    const beforeCutoff = ist("2026-12-31T21:59:59");
    expect(getTodayIST(beforeCutoff)).toBe("2026-12-31");
    expect(getTomorrowIST(beforeCutoff)).toBe("2027-01-01");
    expect(getEarliestEditableDateIST(beforeCutoff)).toBe("2027-01-01");

    const atCutoff = ist("2026-12-31T22:00:00");
    expect(getEarliestEditableDateIST(atCutoff)).toBe("2027-01-02");
    expect(addDaysIST("2026-12-31", 2)).toBe("2027-01-02");
  });
});

describe("Subscription schedule frequencies & vacation pause", () => {
  it("evaluates daily frequency from startDate", () => {
    const sub = {
      status: "active" as const,
      frequency: "daily" as const,
      startDate: "2026-12-29",
    };
    expect(isSubscriptionScheduledForDate(sub, "2026-12-28")).toBe(false);
    expect(isSubscriptionScheduledForDate(sub, "2026-12-29")).toBe(true);
    expect(isSubscriptionScheduledForDate(sub, "2027-01-01")).toBe(true);
  });

  it("evaluates alternate-day frequency relative to startDate", () => {
    const sub = {
      status: "active" as const,
      frequency: "alternate" as const,
      startDate: "2026-12-29",
    };
    expect(isSubscriptionScheduledForDate(sub, "2026-12-29")).toBe(true);
    expect(isSubscriptionScheduledForDate(sub, "2026-12-30")).toBe(false);
    expect(isSubscriptionScheduledForDate(sub, "2026-12-31")).toBe(true);
    expect(isSubscriptionScheduledForDate(sub, "2027-01-01")).toBe(false);
  });

  it("evaluates weekdays (Mon-Fri) and weekends (Sat-Sun)", () => {
    // 2026-12-28 is Monday, 2027-01-02 is Saturday, 2027-01-03 is Sunday
    const weekdaysSub = {
      status: "active" as const,
      frequency: "weekdays" as const,
      startDate: "2026-12-28",
    };
    expect(isSubscriptionScheduledForDate(weekdaysSub, "2027-01-01")).toBe(true); // Fri
    expect(isSubscriptionScheduledForDate(weekdaysSub, "2027-01-02")).toBe(false); // Sat
    expect(isSubscriptionScheduledForDate(weekdaysSub, "2027-01-03")).toBe(false); // Sun

    const weekendsSub = {
      status: "active" as const,
      frequency: "weekends" as const,
      startDate: "2026-12-28",
    };
    expect(isSubscriptionScheduledForDate(weekendsSub, "2027-01-01")).toBe(false); // Fri
    expect(isSubscriptionScheduledForDate(weekendsSub, "2027-01-02")).toBe(true); // Sat
    expect(isSubscriptionScheduledForDate(weekendsSub, "2027-01-03")).toBe(true); // Sun
  });

  it("evaluates custom days (0 = Sun ... 6 = Sat)", () => {
    const customSub = {
      status: "active" as const,
      frequency: "custom" as const,
      customDays: [1, 3, 5], // Mon, Wed, Fri
      startDate: "2026-12-28",
    };
    expect(isSubscriptionScheduledForDate(customSub, "2026-12-28")).toBe(true); // Mon
    expect(isSubscriptionScheduledForDate(customSub, "2026-12-29")).toBe(false); // Tue
    expect(isSubscriptionScheduledForDate(customSub, "2026-12-30")).toBe(true); // Wed
    expect(isSubscriptionScheduledForDate(customSub, "2027-01-01")).toBe(true); // Fri
    expect(isSubscriptionScheduledForDate(customSub, "2027-01-02")).toBe(false); // Sat
  });

  it("handles future vacation pause windows without cancelling pre-vacation deliveries", () => {
    const vacationSub = {
      status: "paused" as const,
      frequency: "daily" as const,
      startDate: "2026-12-28",
      pauseFrom: "2027-01-02",
      pauseTo: "2027-01-06",
    };
    expect(isSubscriptionScheduledForDate(vacationSub, "2026-12-29")).toBe(true);
    expect(isSubscriptionScheduledForDate(vacationSub, "2027-01-01")).toBe(true);
    expect(isSubscriptionScheduledForDate(vacationSub, "2027-01-02")).toBe(false);
    expect(isSubscriptionScheduledForDate(vacationSub, "2027-01-04")).toBe(false);
    expect(isSubscriptionScheduledForDate(vacationSub, "2027-01-06")).toBe(false);
    expect(isSubscriptionScheduledForDate(vacationSub, "2027-01-07")).toBe(true);
  });

  it("skips all dates for indefinite pause (null bounds) and cancelled status", () => {
    const indefinitePause = {
      status: "paused" as const,
      frequency: "daily" as const,
      startDate: "2026-12-28",
      pauseFrom: null,
      pauseTo: null,
    };
    expect(isSubscriptionScheduledForDate(indefinitePause, "2026-12-29")).toBe(false);

    const cancelled = {
      status: "cancelled" as const,
      frequency: "daily" as const,
      startDate: "2026-12-28",
    };
    expect(isSubscriptionScheduledForDate(cancelled, "2026-12-29")).toBe(false);
  });
});

describe("Subscription Zod schemas", () => {
  it("rejects impossible calendar dates like 2026-02-31", () => {
    expect(dateStringSchema.safeParse("2026-02-31").success).toBe(false);
    expect(dateStringSchema.safeParse("2026-02-28").success).toBe(true);
  });

  it("requires customDays when frequency is custom", () => {
    const res = createSubscriptionSchema.safeParse({
      productId: "11111111-1111-4111-8111-111111111111",
      addressId: "22222222-2222-4222-8222-222222222222",
      quantity: 1,
      frequency: "custom",
    });
    expect(res.success).toBe(false);
  });

  it("requires pauseFrom and pauseTo to be paired and ordered", () => {
    expect(
      updateSubscriptionSchema.safeParse({ pauseFrom: "2027-01-02" }).success
    ).toBe(false);
    expect(
      updateSubscriptionSchema.safeParse({
        pauseFrom: "2027-01-06",
        pauseTo: "2027-01-02",
      }).success
    ).toBe(false);
    expect(
      updateSubscriptionSchema.safeParse({
        status: "active",
        pauseFrom: null,
        pauseTo: null,
      }).success
    ).toBe(true);
  });
});
