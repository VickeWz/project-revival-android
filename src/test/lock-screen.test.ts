import { describe, expect, it } from "vitest";
import { defaultUnlock, formatLockClock, formatLockDate, formatMinutes, phoneLocked, unlockChoices } from "@/lib/lock-screen";

const ready = { authorized: true, selectionCount: 0, lockMode: "all" as const, allowedCount: 2, needsAllowedApps: false, expiresAt: 0 };

describe("lock screen", () => {
  it("shows only when GameRun's lock is set up and no unlock window runs", () => {
    const now = Date.parse("2026-11-26T12:00:00Z");
    expect(phoneLocked(ready, now)).toBe(true);
    expect(phoneLocked({ ...ready, expiresAt: now + 60_000 }, now)).toBe(false);
    expect(phoneLocked({ ...ready, authorized: false }, now)).toBe(false);
    expect(phoneLocked({ ...ready, lockMode: "selected", selectionCount: 0 }, now)).toBe(false);
    expect(phoneLocked(null, now)).toBe(false);
  });

  it("offers up to three steps below the maximum and then all of it", () => {
    expect(unlockChoices(0)).toEqual([]);
    expect(unlockChoices(7)).toEqual([{ minutes: 7, all: false }]);
    expect(unlockChoices(12)).toEqual([{ minutes: 10, all: false }, { minutes: 12, all: true }]);
    expect(unlockChoices(45).map((c) => c.minutes)).toEqual([10, 15, 30, 45]);
    expect(unlockChoices(180).map((c) => c.minutes)).toEqual([10, 15, 30, 180]);
    expect(unlockChoices(Infinity)).toEqual([]);
  });

  it("picks 15 minutes by default and never more than is left", () => {
    expect(defaultUnlock(45)).toBe(15);
    expect(defaultUnlock(12)).toBe(12);
    expect(defaultUnlock(12.5)).toBe(12);
    for (const max of [3, 10, 12, 15, 16, 45, 180]) {
      expect(unlockChoices(max).some((c) => c.minutes === defaultUnlock(max))).toBe(true);
    }
  });

  it("formats the date, clock and minutes in Swedish", () => {
    const date = new Date(2026, 10, 26, 9, 5);
    expect(formatLockDate(date)).toBe("Torsdag 26 november");
    expect(formatLockClock(date)).toBe("09:05");
    expect(formatMinutes(45)).toBe("45 min");
    expect(formatMinutes(60)).toBe("1 h");
    expect(formatMinutes(95)).toBe("1 h 35 min");
  });
});
