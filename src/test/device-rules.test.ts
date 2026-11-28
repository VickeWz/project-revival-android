import { describe, expect, it } from "vitest";
import {
  appRuleKind, clockToMinutes, describeDowntime, downtimeLength, downtimeNow, formatWhen, isValidDowntime, minutesUntil, toNativeAppRules, toNativeDowntimes, toNativeLimits,
} from "@/lib/device-rules";

const everyDay = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

describe("downtime right now", () => {
  // November 2026 in local time; the 28th is a Saturday.
  const at = (day: number, hours: number, minutes = 0) => new Date(2026, 10, day, hours, minutes).getTime();
  const nightly = { start_time: "21:00", end_time: "07:00", days_enabled: everyDay, is_enabled: true };

  it("runs from the start time until the next morning", () => {
    expect(downtimeNow([nightly], at(28, 22))).toEqual({ active: true, until: at(29, 7), next: at(29, 21) });
    expect(downtimeNow([nightly], at(29, 6, 59)).active).toBe(true);
    expect(downtimeNow([nightly], at(29, 7))).toEqual({ active: false, until: null, next: at(29, 21) });
    expect(downtimeNow([nightly], at(28, 14))).toEqual({ active: false, until: null, next: at(28, 21) });
  });

  it("follows the days it starts on and ignores schedules that are off", () => {
    const weekdays = { ...nightly, days_enabled: ["Mon", "Tue", "Wed", "Thu", "Fri"] };
    expect(downtimeNow([weekdays], at(28, 22))).toEqual({ active: false, until: null, next: at(30, 21) });
    expect(downtimeNow([weekdays], at(28, 6)).active).toBe(true);
    expect(downtimeNow([{ ...nightly, is_enabled: false }], at(28, 22))).toEqual({ active: false, until: null, next: null });
    expect(downtimeNow([], at(28, 22)).active).toBe(false);
  });

  it("ends with the later schedule when two parents' schedules overlap", () => {
    expect(downtimeNow([nightly, { ...nightly, start_time: "20:00", end_time: "08:00" }], at(28, 22)).until).toBe(at(29, 8));
  });

  it("says when in words and tells the parent it runs now", () => {
    expect(formatWhen(at(28, 21), at(28, 14))).toBe("21:00");
    expect(formatWhen(at(29, 7), at(28, 22))).toBe("07:00 i morgon");
    expect(formatWhen(at(30, 21), at(28, 22))).toBe("21:00 på måndag");
    expect(describeDowntime(nightly, at(28, 22))).toBe("21:00–07:00 alla dagar · pågår nu");
    expect(describeDowntime(nightly, at(28, 14))).toBe("21:00–07:00 alla dagar");
  });
});

describe("downtime rules for the iPhone", () => {
  it("maps database rows to Apple weekdays (1 = Sunday) and minutes after midnight", () => {
    expect(toNativeDowntimes([{ start_time: "21:00:00", end_time: "07:00:00", days_enabled: ["Sun", "Mon", "Sat"], is_enabled: true }]))
      .toEqual([{ weekdays: [1, 2, 7], start: 21 * 60, end: 7 * 60 }]);
  });

  it("skips disabled, too short and unreadable schedules", () => {
    expect(toNativeDowntimes([
      { start_time: "21:00", end_time: "07:00", days_enabled: everyDay, is_enabled: false },
      { start_time: "21:00", end_time: "21:10", days_enabled: everyDay, is_enabled: true },
      { start_time: "21:00", end_time: "21:00", days_enabled: everyDay, is_enabled: true },
      { start_time: "25:00", end_time: "07:00", days_enabled: everyDay, is_enabled: true },
      { start_time: "21:00", end_time: "07:00", days_enabled: [], is_enabled: true },
    ])).toEqual([]);
  });

  it("measures schedules across midnight and requires 15 minutes", () => {
    expect(clockToMinutes("07:30")).toBe(450);
    expect(downtimeLength(21 * 60, 7 * 60)).toBe(10 * 60);
    expect(downtimeLength(8 * 60, 15 * 60)).toBe(7 * 60);
    expect(isValidDowntime(23 * 60 + 50, 5, ["Mon"])).toBe(true);
    expect(isValidDowntime(23 * 60 + 50, 0, ["Mon"])).toBe(false);
  });

  it("describes a schedule for the parent", () => {
    expect(describeDowntime({ start_time: "21:00:00", end_time: "07:00:00", days_enabled: everyDay, is_enabled: true })).toBe("21:00–07:00 alla dagar");
    expect(describeDowntime({ start_time: "20:00", end_time: "06:30", days_enabled: ["Mon", "Tue", "Wed", "Thu", "Fri"], is_enabled: true })).toBe("20:00–06:30 vardagar");
    expect(describeDowntime({ start_time: "20:00", end_time: "06:30", days_enabled: everyDay, is_enabled: false })).toBe("Av");
    expect(describeDowntime(null)).toBe("Av");
  });
});

describe("app limits for the iPhone", () => {
  it("sends only enabled limits with whole minutes, in a stable order", () => {
    expect(toNativeLimits([
      { id: "b", app_name: "Spel", daily_limit_minutes: 60, is_enabled: true },
      { id: "a", app_name: "Sociala medier", daily_limit_minutes: 30, is_enabled: true },
      { id: "c", app_name: "Video", daily_limit_minutes: 30, is_enabled: false },
      { id: "d", app_name: "Fel", daily_limit_minutes: 0, is_enabled: true },
      { id: "e", app_name: "Fel", daily_limit_minutes: 2000, is_enabled: true },
    ])).toEqual([{ id: "a", minutes: 30 }, { id: "b", minutes: 60 }]);
  });

  it("counts whole minutes until the next downtime", () => {
    expect(minutesUntil(10 * 60000 + 59000, 0)).toBe(10);
    expect(minutesUntil(0, 5000)).toBe(0);
  });
});

describe("Alltid öppna and Aldrig öppna", () => {
  const row = (category: string, apps: string[], is_enabled = true) =>
    ({ id: category, app_name: category, daily_limit_minutes: 0, is_enabled, app_packages: apps, category });

  it("tells limits and the two lists apart", () => {
    expect(appRuleKind({ category: "allow" })).toBe("allow");
    expect(appRuleKind({ category: "block" })).toBe("block");
    expect(appRuleKind({ category: "Other" })).toBe("limit");
    expect(appRuleKind({})).toBe("limit");
  });

  it("joins both parents' lists, and an app in both is never open", () => {
    expect(toNativeAppRules([
      row("allow", ["com.whatsapp", "com.android.settings"]),
      row("allow", ["com.spotify.music"]),
      row("block", ["com.android.settings", "com.zhiliaoapp.musically"]),
      row("block", ["com.roblox.client"], false),
      { id: "l", app_name: "Spel", daily_limit_minutes: 30, is_enabled: true, app_packages: ["com.roblox.client"] },
    ])).toEqual({ allow: ["com.spotify.music", "com.whatsapp"], block: ["com.android.settings", "com.zhiliaoapp.musically"] });
  });

  it("never sends the lists as daily limits", () => {
    expect(toNativeLimits([
      { ...row("allow", ["com.whatsapp"]), daily_limit_minutes: 30 },
      { id: "l", app_name: "Spel", daily_limit_minutes: 30, is_enabled: true, category: "Other" },
    ])).toEqual([{ id: "l", minutes: 30 }]);
  });
});
