import { format, startOfDay, subDays } from "date-fns";
import { z } from "zod";
import { STEPS_PER_MINUTE } from "@/lib/pass-metrics";
import { missingInDatabase } from "@/lib/daily-screen-time";
import { untypedRpc } from "@/lib/untyped-db";

/** Same upper bound as claim_daily_steps in the database. */
export const MAX_DAILY_STEPS = 100000;

export interface StepClaim {
  /** Minutes added by this call. */
  earnedMinutes: number;
  /** All minutes from movement that day: passes and daily steps together. */
  dayMinutes: number;
  balance: number;
}

const inputSchema = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  steps: z.number().int().min(0),
});
const resultSchema = z.object({
  earned_minutes: z.number().int().min(0),
  day_minutes: z.number().int().min(0),
  balance: z.number().int(),
});

/**
 * Turns a day's HealthKit step total into screen time. The server only adds the whole minutes
 * not already earned that day (passes included), so repeated or retried claims never double-credit.
 */
export async function claimDailySteps(steps: number, day: string): Promise<StepClaim> {
  const input = inputSchema.parse({ day, steps });
  const { data, error } = await untypedRpc("claim_daily_steps", {
    p_day: input.day,
    p_steps: Math.min(input.steps, MAX_DAILY_STEPS),
  });
  if (error) throw error;
  const saved = resultSchema.parse(data);
  return { earnedMinutes: saved.earned_minutes, dayMinutes: saved.day_minutes, balance: saved.balance };
}

/**
 * Foreground claims from Hem: one call at a time, at most every 15 seconds, and only when the
 * day's total has passed a new whole minute (at the child's steps per minute) since the last claim.
 * The server decides what that gives (passes with GPS, the daily cap).
 */
export function createStepRewardSync(claim = claimDailySteps, now = Date.now, stepsPerMinute: () => number = () => STEPS_PER_MINUTE) {
  const claimed = new Map<string, number>();
  let pending = false;
  let lastAt = -Infinity;
  return async (steps: number, day: string): Promise<StepClaim | null> => {
    const known = claimed.get(day);
    const spm = stepsPerMinute();
    if (pending || now() - lastAt < 15000) return null;
    if (known !== undefined && Math.floor(steps / spm) <= Math.floor(known / spm)) return null;
    pending = true;
    lastAt = now();
    try {
      const result = await claim(steps, day);
      claimed.set(day, steps);
      return result;
    } finally {
      pending = false;
    }
  };
}

const yesterdayDone = new Set<string>();

/**
 * Steps taken after Hem was last open yesterday still count: claim yesterday's final total
 * once per app run. Failures are forgotten so the next visit to Hem tries again.
 */
export async function claimYesterdayOnce(
  profileId: string,
  readSteps: (start: Date, end: Date) => Promise<number>,
  claim = claimDailySteps,
  today = new Date(),
): Promise<StepClaim | null> {
  const start = startOfDay(subDays(today, 1));
  const day = format(start, "yyyy-MM-dd");
  const key = `${profileId}:${day}`;
  if (yesterdayDone.has(key)) return null;
  yesterdayDone.add(key);
  try {
    const steps = await readSteps(start, startOfDay(today));
    return steps > 0 ? await claim(steps, day) : null;
  } catch (error) {
    yesterdayDone.delete(key);
    throw error;
  }
}

export interface PassToSave {
  id: string;
  startedAt: Date;
  endedAt: Date;
  /** The local day the pass started. */
  day: string;
  steps: number;
  distance: number;
  activeMinutes: number;
  /** Meters measured with GPS during the pass, or null when the pass had no GPS. */
  gpsMeters: number | null;
}

const passResultSchema = z.object({
  earned_minutes: z.number().int().min(0),
  balance: z.number().int(),
  // Challenges the pass completed (Lovable prompt 7); older databases leave these out.
  challenge_minutes: z.number().int().min(0).optional(),
  // claim: the minutes wait until the child taps Hämta under Utmaningar (Lovable prompt 13).
  challenges: z.array(z.object({ id: z.string(), title: z.string(), minutes: z.number().int().min(0), claim: z.boolean().optional() })).optional(),
});

export interface PassSaved {
  /** Minutes for the pass itself. */
  earnedMinutes: number;
  /** Reward minutes given for challenges this pass completed (0 once they are claimed by hand, prompt 13). */
  challengeMinutes: number;
  /** claim: the minutes are not given yet; the child taps Hämta under Utmaningar. */
  challenges: { id: string; title: string; minutes: number; claim?: boolean | undefined }[];
  balance: number;
}

/**
 * Saves a pass once through complete_step_pass (the id makes retries safe). The server checks the
 * steps against the GPS distance (p_gps_meters). A database without that parameter (before Lovable
 * prompt 7) gets the old call instead, so passes keep saving until the update is in.
 */
export async function completeStepPass(pass: PassToSave): Promise<PassSaved> {
  const args = {
    p_id: pass.id,
    p_started_at: pass.startedAt.toISOString(),
    p_ended_at: pass.endedAt.toISOString(),
    p_day: pass.day,
    p_steps: Math.min(Math.max(0, Math.floor(pass.steps)), MAX_DAILY_STEPS),
    p_distance: Math.max(0, pass.distance),
    p_active_minutes: Math.max(0, Math.floor(pass.activeMinutes)),
  };
  const gps = pass.gpsMeters === null || !Number.isFinite(pass.gpsMeters) ? null : Math.min(Math.max(0, Math.round(pass.gpsMeters)), 200000);
  let { data, error } = await untypedRpc("complete_step_pass", { ...args, p_gps_meters: gps });
  if (error && missingInDatabase(error)) ({ data, error } = await untypedRpc("complete_step_pass", args));
  if (error) throw error;
  const saved = passResultSchema.parse(data);
  return {
    earnedMinutes: saved.earned_minutes,
    challengeMinutes: saved.challenge_minutes ?? 0,
    challenges: saved.challenges ?? [],
    balance: saved.balance,
  };
}
