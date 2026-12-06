import { describe, expect, it } from "vitest";
import { formatLockDate, formatMinutes, lockMessage, phoneLocked, recentlyBlocked } from "@/lib/lock-screen";

const ready = { authorized: true, selectionCount: 0, lockMode: "all" as const, allowedCount: 2, needsAllowedApps: false, expiresAt: 0 };
const now = Date.parse("2026-11-27T12:00:00Z");

describe("lock screen", () => {
  it("shows only when GameRun's lock is set up and no unlock window runs", () => {
    expect(phoneLocked(ready, now)).toBe(true);
    expect(phoneLocked({ ...ready, expiresAt: now + 60_000 }, now)).toBe(false);
    expect(phoneLocked({ ...ready, authorized: false }, now)).toBe(false);
    expect(phoneLocked({ ...ready, lockMode: "selected", selectionCount: 0 }, now)).toBe(false);
    expect(phoneLocked(null, now)).toBe(false);
  });

  it("counts the phone as open outside skärmfri tid", () => {
    expect(phoneLocked({ ...ready, lockActive: false }, now)).toBe(false);
    expect(phoneLocked({ ...ready, lockActive: true }, now)).toBe(true);
    expect(phoneLocked({ ...ready, lockActive: true, expiresAt: now + 60_000 }, now)).toBe(false);
  });

  it("counts the phone as locked during downtime, also when it pauses an unlock window", () => {
    expect(phoneLocked({ ...ready, expiresAt: now + 60_000, downtimeActive: true }, now)).toBe(true);
    expect(phoneLocked({ ...ready, expiresAt: now + 60_000, downtimeActive: false }, now)).toBe(false);
    expect(phoneLocked({ ...ready, authorized: false, downtimeActive: true }, now)).toBe(false);
  });

  it("names the app the lock just sent the child away from", () => {
    expect(recentlyBlocked({ blockedApp: "TikTok", blockedReason: "limit", blockedAt: now - 2_000 }, now)).toEqual({ app: "TikTok", reason: "limit" });
    expect(recentlyBlocked({ blockedApp: "TikTok", blockedReason: "odd", blockedAt: now - 2_000 }, now)).toEqual({ app: "TikTok", reason: "locked" });
    expect(recentlyBlocked({ blockedApp: "TikTok", blockedReason: "locked", blockedAt: now - 5 * 60_000 }, now)).toBeNull();
    expect(recentlyBlocked({ blockedApp: "", blockedAt: now }, now)).toBeNull();
    expect(recentlyBlocked({}, now)).toBeNull();
    expect(recentlyBlocked(null, now)).toBeNull();
  });

  it("explains why the app is locked", () => {
    expect(lockMessage({ app: "TikTok", reason: "locked", balance: 20, downtime: false }).title).toBe("TikTok är låst");
    expect(lockMessage({ app: null, reason: null, balance: 0, downtime: false })).toEqual({
      reason: "locked",
      title: "Telefonen är låst",
      text: "Din skärmtid är slut. Rör på dig för att tjäna mer, eller be en förälder om extra tid.",
    });
    expect(lockMessage({ app: "TikTok", reason: "limit", balance: 20, downtime: false }).title).toBe("Tidsgräns för TikTok");
    expect(lockMessage({ app: "TikTok", reason: "locked", balance: 20, downtime: true, downtimeUntil: "07:00" })).toMatchObject({
      reason: "downtime",
      text: "Telefonen vilar till 07:00. Då kan du använda din skärmtid igen.",
    });
    expect(lockMessage({ app: "Inställningar", reason: "settings", balance: 20, downtime: true })).toMatchObject({
      reason: "settings",
      title: "Spärrat av skärmtidslåset",
    });
    expect(lockMessage({ app: "TikTok", reason: "blocked", balance: 20, downtime: false })).toMatchObject({ reason: "blocked", title: "TikTok är spärrad" });
    expect(recentlyBlocked({ blockedApp: "TikTok", blockedReason: "blocked", blockedAt: now - 2_000 }, now)).toEqual({ app: "TikTok", reason: "blocked" });
  });

  it("formats the date and minutes in Swedish", () => {
    expect(formatLockDate(new Date(2026, 10, 26, 9, 5))).toBe("Torsdag 26 november");
    expect(formatMinutes(45)).toBe("45 min");
    expect(formatMinutes(60)).toBe("1 h");
    expect(formatMinutes(95)).toBe("1 h 35 min");
  });
});
