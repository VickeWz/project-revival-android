import { addDays, format, startOfDay, subDays } from "date-fns";

/**
 * Faster than 25 km/h is not walking or running (a car, a bus, a moped). The GPS plugins
 * (GpsDistance in Swift and Java, 7 m/s) leave out the distance of such a stretch and report its
 * start and end; the app leaves out the steps taken then, in the pass and among the day's
 * everyday steps, and warns the child while it lasts.
 */
export const MAX_PASS_KMH = 25;

/** The warning shows while the last fast stretch ended at most this long ago… */
const FAST_RECENT_MS = 20_000;
/** …and lasted at least this long, so a single GPS jump does not show it. */
const FAST_MIN_MS = 3_000;

/** A stretch of the pass covered faster than 25 km/h, in ms since 1970. */
export interface FastStretch {
  start: number;
  end: number;
}

/** The plugin's list (start, end, start, end, …) as sorted stretches; anything malformed is dropped. */
export function parseFastStretches(raw: unknown): FastStretch[] {
  if (!Array.isArray(raw)) return [];
  const stretches: FastStretch[] = [];
  for (let i = 0; i + 1 < raw.length; i += 2) {
    const start: unknown = raw[i];
    const end: unknown = raw[i + 1];
    if (typeof start !== "number" || typeof end !== "number" || !Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    stretches.push({ start, end });
  }
  stretches.sort((a, b) => a.start - b.start);
  // Overlapping stretches become one, so no time is counted twice.
  const merged: FastStretch[] = [];
  for (const stretch of stretches) {
    const last = merged[merged.length - 1];
    if (last && stretch.start <= last.end) last.end = Math.max(last.end, stretch.end);
    else merged.push({ ...stretch });
  }
  return merged;
}

/** Whether the child is moving faster than 25 km/h right now (for the warning on the pass screen). */
export function movingTooFast(stretches: readonly FastStretch[], now: number): boolean {
  const last = stretches[stretches.length - 1];
  return !!last && now - last.end <= FAST_RECENT_MS && last.end - last.start >= FAST_MIN_MS;
}

/** The pass's step count at a moment: cumulative readings, read between the two nearest. */
export interface StepSample {
  at: number;
  steps: number;
}

function stepsAt(samples: readonly StepSample[], at: number): number {
  if (samples.length === 0) return 0;
  const first = samples[0]!;
  const last = samples[samples.length - 1]!;
  if (at <= first.at) return first.steps;
  if (at >= last.at) return last.steps;
  // Binary search (the pass screen asks every second, over hours of readings):
  // samples[low].at < at <= samples[high].at.
  let low = 0;
  let high = samples.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (samples[middle]!.at < at) low = middle;
    else high = middle;
  }
  const before = samples[low]!;
  const after = samples[high]!;
  const span = after.at - before.at;
  return span > 0 ? before.steps + ((after.steps - before.steps) * (at - before.at)) / span : after.steps;
}

/**
 * Live estimate of the steps taken during the fast stretches, from the readings the pass screen got.
 * The saved pass uses the steps in Hälsa or Health Connect instead (fastStepsByDay).
 */
export function stepsInStretches(samples: readonly StepSample[], stretches: readonly FastStretch[]): number {
  let steps = 0;
  for (const stretch of stretches) steps += Math.max(0, stepsAt(samples, stretch.end) - stepsAt(samples, stretch.start));
  return Math.round(steps);
}

/** The stretches cut at local midnight, each piece with its local day ("2026-12-08"). */
export function splitByDay(stretches: readonly FastStretch[]): { day: string; start: number; end: number }[] {
  const pieces: { day: string; start: number; end: number }[] = [];
  for (const stretch of stretches) {
    let start = stretch.start;
    while (start < stretch.end) {
      const nextDay = addDays(startOfDay(new Date(start)), 1).getTime();
      const end = Math.min(stretch.end, nextDay);
      pieces.push({ day: format(new Date(start), "yyyy-MM-dd"), start, end });
      start = end;
    }
  }
  return pieces;
}

/**
 * The steps taken during the fast stretches of a pass, per local day, read from Hälsa or Health
 * Connect. Only the part of each stretch inside the pass counts.
 */
export async function fastStepsByDay(
  stretches: readonly FastStretch[],
  pass: { start: Date; end: Date },
  readSteps: (start: Date, end: Date) => Promise<number>,
): Promise<Record<string, number>> {
  const from = pass.start.getTime();
  const to = pass.end.getTime();
  const inside = stretches
    .map((stretch) => ({ start: Math.max(stretch.start, from), end: Math.min(stretch.end, to) }))
    .filter((stretch) => stretch.end > stretch.start);
  const perDay: Record<string, number> = {};
  for (const piece of splitByDay(inside)) {
    const steps = Math.max(0, Math.round(await readSteps(new Date(piece.start), new Date(piece.end))));
    if (steps > 0) perDay[piece.day] = (perDay[piece.day] ?? 0) + steps;
  }
  return perDay;
}

// Fast steps per account: { day: { passId: steps } }. One child account per phone, so they live on
// the phone; a retried save of the same pass overwrites its own entry instead of adding again.
type FastStore = Record<string, Record<string, number>>;
const KEEP_DAYS = 7;
const keyFor = (profileId: string) => `gamerun.fastSteps.${profileId}`;
// This app run's copy: the source of truth once written, so it holds when storage is unavailable.
const memory = new Map<string, FastStore>();

function readStore(profileId: string): FastStore {
  const known = memory.get(profileId);
  if (known) return known;
  try {
    const raw = localStorage.getItem(keyFor(profileId));
    const value: unknown = raw ? JSON.parse(raw) : null;
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    const store: FastStore = {};
    for (const [day, passes] of Object.entries(value as Record<string, unknown>)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !passes || typeof passes !== "object" || Array.isArray(passes)) continue;
      for (const [passId, steps] of Object.entries(passes as Record<string, unknown>)) {
        if (typeof steps === "number" && Number.isFinite(steps) && steps > 0) (store[day] ??= {})[passId] = Math.round(steps);
      }
    }
    return store;
  } catch {
    return {};
  }
}

/**
 * Remembers a pass's fast steps per day (before the pass is saved, so they stay out of the day's
 * everyday steps even if saving fails). Days older than a week are dropped.
 */
export function recordFastSteps(profileId: string, passId: string, perDay: Record<string, number>, now = new Date()) {
  const oldest = format(subDays(now, KEEP_DAYS), "yyyy-MM-dd");
  const store: FastStore = {};
  for (const [day, passes] of Object.entries(readStore(profileId))) {
    if (day >= oldest) store[day] = { ...passes };
  }
  for (const [day, steps] of Object.entries(perDay)) {
    if (day < oldest) continue;
    const passes = (store[day] ??= {});
    if (steps > 0) passes[passId] = Math.round(steps);
    else delete passes[passId];
  }
  memory.set(profileId, store);
  try {
    localStorage.setItem(keyFor(profileId), JSON.stringify(store));
  } catch {
    // Kept for this app run only.
  }
}

/** All steps the child took faster than 25 km/h during passes that day. */
export function fastStepsOn(profileId: string, day: string): number {
  return Object.values(readStore(profileId)[day] ?? {}).reduce((sum, steps) => sum + steps, 0);
}

/** A day's step total without the steps taken faster than 25 km/h: what Hem sends as everyday steps. */
export function countableSteps(profileId: string, day: string, steps: number): number {
  return Math.max(0, steps - fastStepsOn(profileId, day));
}

/** Most readings kept for the live estimate; past it every other one is dropped. */
const MAX_SAMPLES = 20_000;

/** Adds a live step reading (cumulative, never going backwards) to the pass's readings. */
export function addStepSample(samples: StepSample[], at: number, steps: number): StepSample[] {
  const last = samples[samples.length - 1];
  if (!Number.isFinite(steps) || (last && at < last.at)) return samples;
  samples.push({ at, steps: Math.max(steps, last?.steps ?? 0) });
  if (samples.length > MAX_SAMPLES) return samples.filter((_, index) => index % 2 === 0 || index === samples.length - 1);
  return samples;
}
