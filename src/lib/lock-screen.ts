import { lockReady, remainingSeconds, type LockStatus } from "@/lib/screen-time";

/** What a child can ask a parent for, on the lock screen and on Hem. */
export const REQUEST_CHOICES = [5, 10, 15] as const;
export type RequestChoice = (typeof REQUEST_CHOICES)[number];

const UNLOCK_STEPS = [10, 15, 30, 60];

/**
 * The lock screen shows when GameRun's lock is set up and no unlock window is running,
 * i.e. when the phone is actually locked by GameRun.
 */
export function phoneLocked(status: (LockStatus & { expiresAt: number }) | null, now = Date.now()): boolean {
  return !!status && lockReady(status) && remainingSeconds(status.expiresAt, now) === 0;
}

/**
 * Quick choices for unlocking: up to three fixed steps below the maximum, then the maximum itself
 * ("Allt"). Returns [] when nothing can be unlocked.
 */
export function unlockChoices(maxMinutes: number): { minutes: number; all: boolean }[] {
  const max = Math.floor(maxMinutes);
  if (!Number.isFinite(max) || max < 1) return [];
  const steps = UNLOCK_STEPS.filter((minutes) => minutes < max).slice(0, 3);
  return [...steps.map((minutes) => ({ minutes, all: false })), { minutes: max, all: steps.length > 0 }];
}

/** The default choice: 15 minutes when possible, otherwise everything that is left. */
export function defaultUnlock(maxMinutes: number): number {
  return Math.max(1, Math.min(15, Math.floor(maxMinutes)));
}

/** "Onsdag 26 november", like the date above the clock on a phone's lock screen. */
export function formatLockDate(date: Date): string {
  const text = new Intl.DateTimeFormat("sv-SE", { weekday: "long", day: "numeric", month: "long" }).format(date);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "14:05" in 24-hour time. */
export function formatLockClock(date: Date): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/** "45 min", "1 h", "1 h 30 min". */
export function formatMinutes(minutes: number): string {
  const whole = Math.max(0, Math.floor(minutes));
  const hours = Math.floor(whole / 60);
  const rest = whole % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}
