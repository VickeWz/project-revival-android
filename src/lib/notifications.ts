import { useCallback, useSyncExternalStore } from "react";
import { format } from "date-fns";
import { formatClock } from "@/lib/device-rules";

/**
 * Local notifications on the child's phone, planned from what the app already knows: when the running
 * unlock ends, when the next minutes of the balance run out (48 hours), and a reminder to move on days
 * without a pass. The phone shows them at the planned time even when GameRun is closed; nothing is sent
 * from a server. Each kind can be turned off under Inställningar → Notiser.
 */

export interface NotificationPrefs {
  /** 5 minutes before the unlock ends, and when it ends. */
  unlockEnding: boolean;
  /** Some hours before minutes of the balance run out. */
  expiring: boolean;
  /** In the afternoon on days without a pass. */
  moveReminder: boolean;
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = { unlockEnding: true, expiring: true, moveReminder: true };
export const UNLOCK_WARNING_MINUTES = 5;
export const EXPIRY_WARNING_HOURS = 3;
export const MOVE_REMINDER_HOUR = 16;
/** Reminders for this many days ahead, planned again every time the app runs, so they stop after that. */
export const MOVE_REMINDER_DAYS = 3;
/** No reminders between 21:00 and 07:00 (a warning moves to 20:00 the evening before). */
export const QUIET_START_HOUR = 21;
export const QUIET_END_HOUR = 7;
const QUIET_MOVE_HOUR = 20;

export const NOTIFICATION_IDS = { unlockWarning: 1001, unlockEnd: 1002, expiring: 1003, move: [1011, 1012, 1013] } as const;
export const ALL_NOTIFICATION_IDS: readonly number[] = [
  NOTIFICATION_IDS.unlockWarning, NOTIFICATION_IDS.unlockEnd, NOTIFICATION_IDS.expiring, ...NOTIFICATION_IDS.move,
];

export interface PlannedNotification {
  id: number;
  /** When to show it (ms). */
  at: number;
  title: string;
  body: string;
}

export interface NotificationInput {
  now: number;
  /** End of the running unlock (ms), 0 or past when the phone is locked. */
  unlockEndsAt: number;
  /** End of skärmfri tid (ms), 0 when there is none: after it every app is open anyway. */
  lockEndsAt: number;
  /** When the next minutes of the balance run out (ms), and how many. */
  expiryAt: number | null;
  expiryMinutes: number;
  /** The child finished a pass today. */
  movedToday: boolean;
  prefs: NotificationPrefs;
}

const dayStart = (ms: number) => {
  const date = new Date(ms);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
};
const atHour = (ms: number, hour: number) => {
  const date = new Date(ms);
  date.setHours(hour, 0, 0, 0);
  return date.getTime();
};
const inQuietHours = (ms: number) => {
  const hour = new Date(ms).getHours();
  return hour >= QUIET_START_HOUR || hour < QUIET_END_HOUR;
};

/** "kl. 18:30", or "i morgon kl. 06:30" when it is the day after `from`. */
export function describeWhen(ms: number, from: number): string {
  const days = Math.round((dayStart(ms) - dayStart(from)) / 86_400_000);
  return `${days === 1 ? "i morgon " : ""}kl. ${formatClock(ms)}`;
}

/** The notifications to have scheduled right now, soonest first. */
export function planNotifications(input: NotificationInput): PlannedNotification[] {
  const { now, prefs } = input;
  const plan: PlannedNotification[] = [];

  // The unlock the child started: not when skärmfri tid ends with it, since every app is open after that.
  const end = input.unlockEndsAt;
  const opensAnyway = input.lockEndsAt > 0 && end >= input.lockEndsAt;
  if (prefs.unlockEnding && end > now && !opensAnyway) {
    const warning = end - UNLOCK_WARNING_MINUTES * 60_000;
    if (warning > now + 30_000) {
      plan.push({
        id: NOTIFICATION_IDS.unlockWarning,
        at: warning,
        title: `${UNLOCK_WARNING_MINUTES} minuter kvar`,
        body: `Skärmtiden tar slut ${describeWhen(end, warning)}. Spara det du håller på med.`,
      });
    }
    plan.push({
      id: NOTIFICATION_IDS.unlockEnd,
      at: end,
      title: "Skärmtiden är slut",
      body: "Apparna är låsta igen. Rör på dig eller gör uppgifter i GameRun för att tjäna mer tid.",
    });
  }

  // Minutes that run out, a few hours before; never at night.
  if (prefs.expiring && input.expiryAt !== null && input.expiryMinutes > 0 && input.expiryAt > now) {
    let at = input.expiryAt - EXPIRY_WARNING_HOURS * 3_600_000;
    if (inQuietHours(at)) {
      at = new Date(at).getHours() >= QUIET_START_HOUR ? atHour(at, QUIET_MOVE_HOUR) : atHour(at - 86_400_000, QUIET_MOVE_HOUR);
    }
    if (at > now) {
      plan.push({
        id: NOTIFICATION_IDS.expiring,
        at,
        title: `${input.expiryMinutes} min skärmtid går snart ut`,
        body: `Använd dem före ${describeWhen(input.expiryAt, at)}, annars försvinner de. Skärmtid gäller i 48 timmar.`,
      });
    }
  }

  // A reminder to move in the afternoon, not today when the child already did a pass.
  if (prefs.moveReminder) {
    NOTIFICATION_IDS.move.forEach((id, day) => {
      const at = atHour(dayStart(now) + day * 86_400_000 + 12 * 3_600_000, MOVE_REMINDER_HOUR);
      if (at <= now || (day === 0 && input.movedToday)) return;
      plan.push({
        id,
        at,
        title: "Dags att röra på dig?",
        body: "Starta ett pass i GameRun. Ju längre du rör dig, desto mer skärmtid får du.",
      });
    });
  }

  return plan.sort((a, b) => a.at - b.at);
}

// --- What the child chose, per account on this phone (one child per phone). ---

export interface NotificationSettings extends NotificationPrefs {
  /** The day (yyyy-MM-dd) of the last finished pass on this phone. */
  movedDay: string | null;
  /** GameRun has asked for permission once on its own (when the first unlock started). */
  asked: boolean;
}

const DEFAULT_SETTINGS: NotificationSettings = Object.freeze({ ...DEFAULT_NOTIFICATION_PREFS, movedDay: null, asked: false });
const listeners = new Set<() => void>();
const snapshots = new Map<string, { raw: string | null; settings: NotificationSettings }>();
// This app run's settings, so they hold when storage is unavailable; localStorage keeps them for next time.
const memory = new Map<string, string>();
const keyFor = (profileId: string) => `gamerun.notifications.${profileId}`;

export const localDay = (ms: number) => format(new Date(ms), "yyyy-MM-dd");

function readRaw(key: string): string | null {
  if (memory.has(key)) return memory.get(key) ?? null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function parse(raw: string | null): NotificationSettings {
  if (!raw) return DEFAULT_SETTINGS;
  try {
    const value = JSON.parse(raw) as Partial<Record<keyof NotificationSettings, unknown>>;
    const flag = (name: keyof NotificationPrefs) => (typeof value[name] === "boolean" ? (value[name] as boolean) : DEFAULT_SETTINGS[name]);
    return Object.freeze({
      unlockEnding: flag("unlockEnding"),
      expiring: flag("expiring"),
      moveReminder: flag("moveReminder"),
      movedDay: typeof value.movedDay === "string" ? value.movedDay : null,
      asked: value.asked === true,
    });
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function getNotificationSettings(profileId: string | undefined): NotificationSettings {
  if (!profileId) return DEFAULT_SETTINGS;
  const key = keyFor(profileId);
  const raw = readRaw(key);
  const last = snapshots.get(key);
  if (last && last.raw === raw) return last.settings;
  const settings = parse(raw);
  snapshots.set(key, { raw, settings });
  return settings;
}

export function updateNotificationSettings(profileId: string, change: Partial<NotificationSettings>) {
  const key = keyFor(profileId);
  const settings = Object.freeze({ ...getNotificationSettings(profileId), ...change });
  const raw = JSON.stringify(settings);
  memory.set(key, raw);
  try {
    localStorage.setItem(key, raw);
  } catch {
    // Kept for this app run only.
  }
  snapshots.set(key, { raw, settings });
  for (const listener of listeners) listener();
}

/** A pass was finished: no reminder to move today. */
export const markMovedToday = (profileId: string, now = Date.now()) => updateNotificationSettings(profileId, { movedDay: localDay(now) });

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The child's notification settings on this phone; every screen reads the same store. */
export function useNotificationSettings(profileId: string | undefined) {
  const settings = useSyncExternalStore(subscribe, () => getNotificationSettings(profileId), () => DEFAULT_SETTINGS);
  const update = useCallback((change: Partial<NotificationSettings>) => {
    if (profileId) updateNotificationSettings(profileId, change);
  }, [profileId]);
  return { settings, update };
}
