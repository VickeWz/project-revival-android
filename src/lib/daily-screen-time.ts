import { z } from "zod";
import { untypedFrom, untypedRpc } from "@/lib/untyped-db";
import type { Level, Subject } from "@/lib/tasks/questions";

/**
 * The parent's screen-time rules for a child, kept by the database:
 * - Daily base screen time ("grundtid"): 0, 1, 2 or 3 hours, added once per Swedish day; what is left
 *   unused of the previous day's base time is removed.
 * - Max per day: 1–4 hours or none. Steps, tasks and base time count towards it; what goes over is not
 *   given. Time a parent gives (extra time, approved requests) always goes through.
 * - Every minute in the balance lasts 48 hours; the minutes that expire first are used first.
 * - Boosted subjects: those tasks give 2 minutes per right answer.
 * claim_daily_screen_time applies the day's base time and the 48-hour expiry and reports the day's
 * totals; the child's app and the parent's overview call it at most once a minute.
 */
export const DAILY_LEVELS = [0, 60, 120, 180] as const;
export type DailyLevel = (typeof DAILY_LEVELS)[number];

/** Max per day; null = no limit. */
export const MAX_LEVELS = [null, 60, 120, 180, 240] as const;
export type MaxLevel = (typeof MAX_LEVELS)[number];

/** How long minutes in the balance last. */
export const MINUTES_LAST_HOURS = 48;

export const isDailyLevel = (minutes: unknown): minutes is DailyLevel =>
  typeof minutes === "number" && (DAILY_LEVELS as readonly number[]).includes(minutes);

const isMaxLevel = (minutes: unknown): minutes is MaxLevel =>
  minutes === null || (typeof minutes === "number" && (MAX_LEVELS as readonly (number | null)[]).includes(minutes));

/** "Ingen grundtid", "1 timme", "2 timmar". */
export function formatDailyLevel(minutes: number): string {
  if (minutes <= 0) return "Ingen grundtid";
  const hours = minutes / 60;
  return hours === 1 ? "1 timme" : `${hours} timmar`;
}

/** "Ingen gräns", "1 timme", "4 timmar". */
export const formatMaxLevel = (minutes: MaxLevel) => (minutes === null ? "Ingen gräns" : formatDailyLevel(minutes));

/** Today's date in Sweden ("2026-11-27"), the day the database gives base time for. */
export function stockholmDay(date = new Date()): string {
  // Built from parts: how a locale writes whole dates differs between browsers.
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Stockholm", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export interface DailyClaim {
  day: string;
  /** Base time counted for today (may differ from the level if a parent changed it or the max applied). */
  dayMinutes: number;
  /** Base time added to the balance by this call. */
  grantedMinutes: number;
  /** Unused base time from the previous day removed by this call. */
  expiredMinutes: number;
  /** Minutes older than 48 hours removed by this call. */
  expiredOldMinutes: number;
  /** The parent's max per day, or null for no limit. */
  maxDailyMinutes: number | null;
  /** Minutes received today that count towards the max (steps, tasks, base time). */
  receivedToday: number;
  /** When the next minutes run out (ms), and how many; null when the balance is empty. */
  nextExpiryAt: number | null;
  nextExpiryMinutes: number;
  balance: number;
}

const claimSchema = z.object({
  day: z.string(),
  day_minutes: z.number().int().min(0),
  granted_minutes: z.number().int().min(0),
  expired_minutes: z.number().int().min(0),
  // Databases from before the 48-hour rule and the max send none of these.
  expired_old_minutes: z.number().int().min(0).optional(),
  max_daily_minutes: z.number().int().nullable().optional(),
  received_today: z.number().int().min(0).optional(),
  next_expiry_at: z.string().nullable().optional(),
  next_expiry_minutes: z.number().int().min(0).optional(),
  balance: z.number().int(),
});

/** Applies today's base time and the 48-hour expiry (child or linked parent). Safe to repeat. */
export async function claimDailyScreenTime(childId: string): Promise<DailyClaim> {
  const { data, error } = await untypedRpc("claim_daily_screen_time", { p_child_id: childId });
  if (error) throw error;
  const saved = claimSchema.parse(data);
  const expiry = saved.next_expiry_at ? Date.parse(saved.next_expiry_at) : NaN;
  return {
    day: saved.day,
    dayMinutes: saved.day_minutes,
    grantedMinutes: saved.granted_minutes,
    expiredMinutes: saved.expired_minutes,
    expiredOldMinutes: saved.expired_old_minutes ?? 0,
    maxDailyMinutes: saved.max_daily_minutes ?? null,
    receivedToday: saved.received_today ?? 0,
    nextExpiryAt: Number.isFinite(expiry) ? expiry : null,
    nextExpiryMinutes: saved.next_expiry_minutes ?? 0,
    balance: saved.balance,
  };
}

/** "i dag 14:05", "i morgon 09:30", or the weekday ("lördag 18:00") further ahead, in Swedish time. */
export function formatExpiry(ms: number, now = Date.now()): string {
  const clock = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Stockholm", hour: "2-digit", minute: "2-digit" }).format(new Date(ms));
  const day = stockholmDay(new Date(ms));
  if (day === stockholmDay(new Date(now))) return `i dag ${clock}`;
  if (day === stockholmDay(new Date(now + 24 * 60 * 60 * 1000))) return `i morgon ${clock}`;
  const weekday = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Stockholm", weekday: "long" }).format(new Date(ms));
  return `${weekday} ${clock}`;
}

/** The max per day is set and today's minutes have reached it. */
export const dailyMaxReached = (claim: Pick<DailyClaim, "maxDailyMinutes" | "receivedToday"> | null) =>
  !!claim && claim.maxDailyMinutes !== null && claim.receivedToday >= claim.maxDailyMinutes;

const setSchema = z.object({ minutes: z.number().int(), today_change: z.number().int(), balance: z.number().int() });

/** Saves a parent's choice. If today's base time was already given, the difference applies right away. */
export async function setDailyScreenTime(childId: string, minutes: DailyLevel) {
  const { data, error } = await untypedRpc("set_daily_screen_time", { p_child_id: childId, p_minutes: minutes });
  if (error) throw error;
  const saved = setSchema.parse(data);
  return { minutes: saved.minutes, todayChange: saved.today_change, balance: saved.balance };
}

/** Saves the parent's max per day (null = no limit). It applies to minutes received from now on. */
export async function setMaxDailyScreenTime(childId: string, minutes: MaxLevel): Promise<void> {
  const { error } = await untypedRpc("set_max_daily_screen_time", { p_child_id: childId, p_minutes: minutes });
  if (error) throw error;
}

/** Saves which task subjects give 2 minutes per right answer. */
export async function setTaskBoosts(childId: string, subjects: Subject[]): Promise<void> {
  const { error } = await untypedRpc("set_task_boosts", { p_child_id: childId, p_subjects: subjects });
  if (error) throw error;
}

export interface ScreenTimeSettings {
  base: DailyLevel;
  max: MaxLevel;
  boosted: Subject[];
  /** The task level a parent locked for the child; null lets the child choose. */
  taskLevel: Level | null;
}

/** A task level from the database (1–3), or null. */
export const asTaskLevel = (value: unknown): Level | null => (value === 1 || value === 2 || value === 3 ? value : null);

/** Locks the child's tasks to one level, or (null) lets the child choose again. */
export async function setTaskLevel(childId: string, level: Level | null): Promise<void> {
  const { error } = await untypedRpc("set_task_level", { p_child_id: childId, p_level: level });
  if (error) throw error;
}

/** The parent's choices for a child; defaults (0 h, no limit, no boosts) when none have been made. */
export async function loadScreenTimeSettings(childId: string): Promise<ScreenTimeSettings> {
  // "*" also reads max_daily_minutes and boosted_subjects once the database has them.
  const { data, error } = await untypedFrom("daily_screen_time_settings").select("*").eq("child_id", childId).maybeSingle();
  if (error) throw error;
  const row = (data ?? {}) as { minutes?: unknown; max_daily_minutes?: unknown; boosted_subjects?: unknown; task_level?: unknown };
  const boosted = Array.isArray(row.boosted_subjects)
    ? row.boosted_subjects.filter((s): s is Subject => s === "matte" || s === "svenska" || s === "engelska")
    : [];
  return {
    base: isDailyLevel(row.minutes) ? row.minutes : 0,
    max: isMaxLevel(row.max_daily_minutes ?? null) ? (row.max_daily_minutes ?? null) as MaxLevel : null,
    boosted,
    taskLevel: asTaskLevel(row.task_level),
  };
}

/** The parent's base time choice for a child; 0 when none has been made. */
export async function loadDailyScreenTime(childId: string): Promise<DailyLevel> {
  return (await loadScreenTimeSettings(childId)).base;
}

/** The database is missing a part of this (its migration has not been run). */
export function missingInDatabase(error: unknown): boolean {
  const { code, message } = (error ?? {}) as { code?: string; message?: string };
  return code === "PGRST202" || code === "PGRST204" || code === "PGRST205" || code === "42P01" || code === "42883" || code === "42703"
    || /could not find the (function|table|.*column)|does not exist/i.test(message ?? "");
}

const RETRY_MS = 60_000;
/** Minutes run out at any time of day (48 hours after they came in), so check every minute. */
const CLAIM_INTERVAL_MS = 60_000;

/**
 * Calls claim_daily_screen_time for each child at most once a minute (and at once on a new Swedish
 * day). Never throws: a failure (offline, or the database function not added yet) is retried after a minute.
 */
export function createDailyClaimer(claim = claimDailyScreenTime, now = () => Date.now(), today = () => stockholmDay()) {
  const done = new Map<string, { day: string; at: number }>();
  const retryAt = new Map<string, number>();
  const running = new Set<string>();
  return async (childId: string): Promise<DailyClaim | null> => {
    const day = today();
    const last = done.get(childId);
    if (last && last.day === day && now() - last.at < CLAIM_INTERVAL_MS) return null;
    if (running.has(childId) || now() < (retryAt.get(childId) ?? 0)) return null;
    running.add(childId);
    try {
      const result = await claim(childId);
      done.set(childId, { day, at: now() });
      retryAt.delete(childId);
      return result;
    } catch (error) {
      retryAt.set(childId, now() + RETRY_MS);
      if (!missingInDatabase(error)) console.warn("Kunde inte hämta dagens skärmtid:", error);
      return null;
    } finally {
      running.delete(childId);
    }
  };
}

/** Shared by the child's app (ScreenTimeProvider) and the parent's overview. */
export const claimDailyScreenTimeOnce = createDailyClaimer();
