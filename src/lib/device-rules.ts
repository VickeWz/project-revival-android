/**
 * Turns the parents' downtime schedules and app limits (database rows) into the rules the
 * iPhone plugin enforces. Pure functions so the mapping can be tested without a phone.
 */

export const DAY_KEYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
export type DayKey = (typeof DAY_KEYS)[number];
export const DAY_LABELS: Record<DayKey, string> = { Mon: "Mån", Tue: "Tis", Wed: "Ons", Thu: "Tor", Fri: "Fre", Sat: "Lör", Sun: "Sön" };
/** Apple's Calendar weekday numbers: 1 = Sunday … 7 = Saturday. */
const APPLE_WEEKDAY: Record<DayKey, number> = { Sun: 1, Mon: 2, Tue: 3, Wed: 4, Thu: 5, Fri: 6, Sat: 7 };

/** Apple's DeviceActivity intervals must be at least 15 minutes. */
export const MIN_DOWNTIME_MINUTES = 15;
export const MIN_LIMIT_MINUTES = 1;
export const MAX_LIMIT_MINUTES = 24 * 60;

export interface DowntimeRow {
  start_time: string;
  end_time: string;
  days_enabled: string[];
  is_enabled: boolean;
}
export interface NativeDowntime { weekdays: number[]; start: number; end: number }

export interface LimitRow {
  id: string;
  app_name: string;
  daily_limit_minutes: number;
  is_enabled: boolean;
  /** Android package names the parent picked in the parent app; empty when chosen on the phone. */
  app_packages?: string[] | null;
  /** "allow" = Alltid öppna, "block" = Aldrig öppna; anything else is a daily limit. */
  category?: string | null;
}
/** `apps` only when a parent picked apps in the parent app; the phone's own choice is used otherwise. */
export interface NativeLimit { id: string; minutes: number; apps?: string[] }

/**
 * An app_limits row is a daily limit, or one of a parent's two app lists (category "allow" or "block",
 * one row per parent and child, minutes 0): "Alltid öppna" apps are never locked (their app limits still
 * count) and "Aldrig öppna" apps are never open, not even while unlocked. Android only: the apps are
 * package names from the child's phone.
 */
export type AppRuleKind = "limit" | "allow" | "block";
export const APP_LIST_NAMES = { allow: "Alltid öppna", block: "Aldrig öppna" } as const;

export function appRuleKind(row: { category?: string | null }): AppRuleKind {
  return row.category === "allow" ? "allow" : row.category === "block" ? "block" : "limit";
}

export interface NativeAppRules { allow: string[]; block: string[] }

/** Both parents' lists together; an app in both is never open. */
export function toNativeAppRules(rows: readonly LimitRow[]): NativeAppRules {
  const allow = new Set<string>();
  const block = new Set<string>();
  for (const row of rows) {
    const kind = appRuleKind(row);
    if (!row.is_enabled || kind === "limit") continue;
    for (const pkg of cleanPackages(row.app_packages)) (kind === "allow" ? allow : block).add(pkg);
  }
  for (const pkg of block) allow.delete(pkg);
  return { allow: [...allow].sort(), block: [...block].sort() };
}

/** An Android package name such as "com.zhiliaoapp.musically". */
const PACKAGE_NAME = /^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)+$/;
export const MAX_LIMIT_APPS = 200;

/** Valid, unique, sorted package names (at most 200). */
export function cleanPackages(packages: readonly unknown[] | null | undefined): string[] {
  const valid = (packages ?? []).filter((pkg): pkg is string => typeof pkg === "string" && pkg.length <= 255 && PACKAGE_NAME.test(pkg));
  return [...new Set(valid)].sort().slice(0, MAX_LIMIT_APPS);
}

/** "21:00" or "21:00:00" → minutes after midnight, or null. */
export function clockToMinutes(value: string): number | null {
  const match = /^(\d{2}):(\d{2})(?::\d{2})?$/.exec(value);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours < 24 && minutes < 60 ? hours * 60 + minutes : null;
}

/** Length of a downtime; an end before the start means it ends the next morning. */
export function downtimeLength(start: number, end: number): number {
  return end > start ? end - start : 24 * 60 - start + end;
}

export function isValidDowntime(start: number | null, end: number | null, days: readonly string[]): boolean {
  return start !== null && end !== null && start !== end && days.some((day) => DAY_KEYS.includes(day as DayKey))
    && downtimeLength(start, end) >= MIN_DOWNTIME_MINUTES;
}

export function toNativeDowntimes(rows: readonly DowntimeRow[]): NativeDowntime[] {
  return rows.flatMap((row) => {
    const start = clockToMinutes(row.start_time);
    const end = clockToMinutes(row.end_time);
    if (!row.is_enabled || start === null || end === null || !isValidDowntime(start, end, row.days_enabled)) return [];
    const weekdays = [...new Set(row.days_enabled.filter((day): day is DayKey => DAY_KEYS.includes(day as DayKey)).map((day) => APPLE_WEEKDAY[day]))].sort((a, b) => a - b);
    return [{ weekdays, start, end }];
  });
}

export function toNativeLimits(rows: readonly LimitRow[]): NativeLimit[] {
  return rows
    .filter((row) => row.is_enabled && appRuleKind(row) === "limit" && Number.isInteger(row.daily_limit_minutes)
      && row.daily_limit_minutes >= MIN_LIMIT_MINUTES && row.daily_limit_minutes <= MAX_LIMIT_MINUTES)
    .map((row): NativeLimit => {
      const apps = cleanPackages(row.app_packages);
      return apps.length ? { id: row.id, minutes: row.daily_limit_minutes, apps } : { id: row.id, minutes: row.daily_limit_minutes };
    })
    .sort((a, b) => a.id.localeCompare(b.id));
}

/** "HH:MM" in Swedish time format for a timestamp in milliseconds. */
export function formatClock(ms: number): string {
  return new Date(ms).toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" });
}

/** Whole minutes from now until `ms`, never negative. */
export function minutesUntil(ms: number, now = Date.now()): number {
  return Math.max(0, Math.floor((ms - now) / 60000));
}

/** "21:00" today, "07:00 i morgon", "21:00 på lördag" later in the week. */
export function formatWhen(ms: number, now = Date.now()): string {
  const midnight = (t: number) => new Date(t).setHours(0, 0, 0, 0);
  const days = Math.round((midnight(ms) - midnight(now)) / 86_400_000);
  const clock = formatClock(ms);
  if (days === 0) return clock;
  if (days === 1) return `${clock} i morgon`;
  return `${clock} på ${new Date(ms).toLocaleDateString("sv-SE", { weekday: "long" })}`;
}

export interface DowntimeNow {
  /** A downtime runs right now. */
  active: boolean;
  /** When the running downtime ends (ms), null when none runs. */
  until: number | null;
  /** When the next downtime starts (ms), null when none starts in the coming week. */
  next: number | null;
}

/**
 * Whether the parents' downtime runs at `now` on this device's clock, when it ends and when the next
 * one starts. Same rules as the phone (LockRules.java, ScreenTimeState.swift): a period belongs to the
 * day it starts and may end the next morning.
 */
export function downtimeNow(rows: readonly DowntimeRow[], now = Date.now()): DowntimeNow {
  const today = new Date(now);
  const day = (offset: number, minutes = 0) =>
    new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset, Math.floor(minutes / 60), minutes % 60);
  let until: number | null = null;
  let next: number | null = null;
  for (const rule of toNativeDowntimes(rows)) {
    for (let offset = -1; offset <= 7; offset++) {
      if (!rule.weekdays.includes(day(offset).getDay() + 1)) continue;
      const start = day(offset, rule.start).getTime();
      const end = day(rule.end > rule.start ? offset : offset + 1, rule.end).getTime();
      if (start <= now && now < end) until = Math.max(until ?? end, end);
      if (start > now) next = Math.min(next ?? start, start);
    }
  }
  return { active: until !== null, until, next };
}

/**
 * For the parent: "21:00–07:00 alla dagar", "vardagar", "helger" or a list of days, and
 * " · pågår nu" when `now` is given and it runs right now.
 */
export function describeDowntime(row: DowntimeRow | null, now?: number): string {
  if (!row || !row.is_enabled) return "Av";
  const running = now !== undefined && downtimeNow([row], now).active ? " · pågår nu" : "";
  const days = DAY_KEYS.filter((day) => row.days_enabled.includes(day));
  const range = `${row.start_time.slice(0, 5)}–${row.end_time.slice(0, 5)}`;
  const weekdays: readonly DayKey[] = ["Mon", "Tue", "Wed", "Thu", "Fri"];
  const label = days.length === 7 ? "alla dagar"
    : days.length === 5 && weekdays.every((day) => days.includes(day)) ? "vardagar"
    : days.length === 2 && days.includes("Sat") && days.includes("Sun") ? "helger"
    : days.map((day) => DAY_LABELS[day].toLowerCase()).join(", ");
  return days.length ? `${range} ${label}${running}` : "Inga dagar valda";
}
