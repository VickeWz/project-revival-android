import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_NOTIFICATION_PREFS, NOTIFICATION_IDS, getNotificationSettings, markMovedToday, planNotifications,
  updateNotificationSettings, type NotificationInput,
} from "@/lib/notifications";

// Local times, so the tests mean the same in every time zone.
const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();
const base: NotificationInput = {
  now: at(6, 14),
  unlockEndsAt: 0,
  lockEndsAt: 0,
  expiryAt: null,
  expiryMinutes: 0,
  movedToday: false,
  prefs: { ...DEFAULT_NOTIFICATION_PREFS, moveReminder: false },
};
const plan = (change: Partial<NotificationInput>) => planNotifications({ ...base, ...change });

describe("planned notifications", () => {
  it("warn 5 minutes before the unlock ends and when it ends", () => {
    const result = plan({ unlockEndsAt: at(6, 14, 30) });
    expect(result.map((n) => [n.id, n.at])).toEqual([
      [NOTIFICATION_IDS.unlockWarning, at(6, 14, 25)],
      [NOTIFICATION_IDS.unlockEnd, at(6, 14, 30)],
    ]);
    expect(result[0]!.title).toBe("5 minuter kvar");
    expect(result[0]!.body).toContain("kl. 14:30");
    expect(result[1]!.title).toBe("Skärmtiden är slut");
  });

  it("only say that it ended when less than 5 minutes are left", () => {
    expect(plan({ unlockEndsAt: at(6, 14, 4) }).map((n) => n.id)).toEqual([NOTIFICATION_IDS.unlockEnd]);
    expect(plan({ unlockEndsAt: at(6, 13, 59) })).toEqual([]);
  });

  it("say nothing when skärmfri tid ends with the unlock, since every app is open then", () => {
    expect(plan({ unlockEndsAt: at(6, 15), lockEndsAt: at(6, 15) })).toEqual([]);
    expect(plan({ unlockEndsAt: at(6, 15), lockEndsAt: at(6, 16) })).toHaveLength(2);
  });

  it("warn 3 hours before minutes run out", () => {
    const [expiring] = plan({ expiryAt: at(7, 18), expiryMinutes: 20 });
    expect(expiring).toMatchObject({ id: NOTIFICATION_IDS.expiring, at: at(7, 15), title: "20 min skärmtid går snart ut" });
    expect(expiring!.body).toContain("före kl. 18:00");
  });

  it("move an expiry warning out of the night to 20:00", () => {
    // Runs out 05:00: the warning would be 02:00, so it comes 20:00 the evening before.
    const [early] = plan({ expiryAt: at(7, 5), expiryMinutes: 10 });
    expect(early!.at).toBe(at(6, 20));
    expect(early!.body).toContain("före i morgon kl. 05:00");
    // Runs out 01:00: the warning would be 22:00, so it comes 20:00 the same evening.
    expect(plan({ expiryAt: at(7, 1), expiryMinutes: 10 })[0]!.at).toBe(at(6, 20));
    // 20:30 is not night.
    expect(plan({ expiryAt: at(6, 23, 30), expiryMinutes: 10 })[0]!.at).toBe(at(6, 20, 30));
  });

  it("do not warn about expiry when it is too late or nothing runs out", () => {
    expect(plan({ expiryAt: at(6, 16), expiryMinutes: 10 })).toEqual([]);
    expect(plan({ expiryAt: at(7, 18), expiryMinutes: 0 })).toEqual([]);
  });

  it("remind to move at 16 for three days, not today after a pass", () => {
    const prefs = DEFAULT_NOTIFICATION_PREFS;
    expect(plan({ prefs }).map((n) => n.at)).toEqual([at(6, 16), at(7, 16), at(8, 16)]);
    expect(plan({ prefs, movedToday: true }).map((n) => n.at)).toEqual([at(7, 16), at(8, 16)]);
    expect(plan({ prefs, now: at(6, 17) }).map((n) => n.id)).toEqual([NOTIFICATION_IDS.move[1], NOTIFICATION_IDS.move[2]]);
  });

  it("leave out every kind the child turned off, and list the rest soonest first", () => {
    const all = { unlockEndsAt: at(6, 17), expiryAt: at(7, 18), expiryMinutes: 5, prefs: DEFAULT_NOTIFICATION_PREFS };
    const times = plan(all).map((n) => n.at);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(plan({ ...all, prefs: { unlockEnding: false, expiring: false, moveReminder: false } })).toEqual([]);
  });
});

describe("notification settings", () => {
  // A plain in-memory localStorage (this Node has none in tests).
  const stored = new Map<string, string>();
  beforeEach(() => {
    stored.clear();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value),
      removeItem: (key: string) => void stored.delete(key),
      clear: () => stored.clear(),
    });
  });

  it("start with everything on and keep what the child chooses per account", () => {
    expect(getNotificationSettings("child-a")).toMatchObject({ ...DEFAULT_NOTIFICATION_PREFS, movedDay: null, asked: false });
    updateNotificationSettings("child-a", { moveReminder: false });
    expect(getNotificationSettings("child-a").moveReminder).toBe(false);
    expect(getNotificationSettings("child-b").moveReminder).toBe(true);
    expect(JSON.parse(localStorage.getItem("gamerun.notifications.child-a")!)).toMatchObject({ moveReminder: false });
  });

  it("remember the day of the last pass", () => {
    markMovedToday("child-c", at(6, 9));
    expect(getNotificationSettings("child-c").movedDay).toBe("2026-12-06");
  });

  it("fall back to the defaults when the stored value is broken", () => {
    localStorage.setItem("gamerun.notifications.child-d", "{not json");
    expect(getNotificationSettings("child-d")).toMatchObject(DEFAULT_NOTIFICATION_PREFS);
  });
});
