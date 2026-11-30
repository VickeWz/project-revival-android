/**
 * Utmaningar under Rörelse: goals for movement in passes, counted only from GPS-confirmed meters
 * (the same meters the movement formula pays for), so shaking the phone never completes one.
 *
 * The database holds the challenges (table movement_challenges), counts progress
 * (movement_challenges_today) and gives the reward minutes when a pass completes one
 * (complete_step_pass, Lovable prompt 7). This file shows them and adds the running pass live;
 * keep the kinds aligned with movement_challenge_progress in the database.
 *
 * - distance: GPS meters in passes this period
 * - passes: passes with at least minMeters this period
 * - long_pass: the longest single pass this period
 * - streak: days in a row this period with at least minMeters in passes
 * Days follow Stockholm; weeks run Monday to Sunday.
 */

export type ChallengeKind = "distance" | "passes" | "long_pass" | "streak";
export type ChallengePeriod = "day" | "week";

export interface MovementChallenge {
  id: string;
  title: string;
  description: string;
  period: ChallengePeriod;
  kind: ChallengeKind;
  /** Meters for distance and long_pass; a count for passes and streak. */
  target: number;
  /** Meters a pass (passes) or a day (streak) needs to count. */
  minMeters: number;
  rewardMinutes: number;
}

export interface ChallengeProgress extends MovementChallenge {
  /** Saved progress in the challenge's unit (meters or a count). */
  progress: number;
  /** GPS meters already saved today (for streak). */
  todayMeters: number;
  /** The streak if today reaches minMeters (for streak). */
  progressWithToday: number;
  /** The reward minutes have been given for this period. */
  rewarded: boolean;
}

/** The challenges the database starts with (the seed in Lovable prompt 7); shown until it has them. */
export const DEFAULT_CHALLENGES: MovementChallenge[] = [
  { id: "dag-1km", title: "Dagens kilometer", description: "Rör dig 1 km i pass i dag.", period: "day", kind: "distance", target: 1000, minMeters: 0, rewardMinutes: 5 },
  { id: "vecka-5km", title: "5 km på en vecka", description: "Gå, jogga eller spring 5 km i pass den här veckan.", period: "week", kind: "distance", target: 5000, minMeters: 0, rewardMinutes: 20 },
  { id: "vecka-3pass", title: "Tre pass", description: "Gör tre pass på minst 1 km var den här veckan.", period: "week", kind: "passes", target: 3, minMeters: 1000, rewardMinutes: 15 },
  { id: "tre-dagar", title: "Tre dagar i rad", description: "Rör dig minst 1 km i pass tre dagar i rad.", period: "week", kind: "streak", target: 3, minMeters: 1000, rewardMinutes: 15 },
  { id: "langpass-3km", title: "Långpass", description: "Rör dig 3 km i ett och samma pass.", period: "week", kind: "long_pass", target: 3000, minMeters: 0, rewardMinutes: 15 },
  { id: "vecka-10km", title: "10 km på en vecka", description: "Klarar du dubbla? 10 km i pass den här veckan.", period: "week", kind: "distance", target: 10000, minMeters: 0, rewardMinutes: 30 },
];

export const withoutProgress = (challenges: MovementChallenge[]): ChallengeProgress[] =>
  challenges.map((challenge) => ({ ...challenge, progress: 0, todayMeters: 0, progressWithToday: 1, rewarded: false }));

const KINDS: ChallengeKind[] = ["distance", "passes", "long_pass", "streak"];
const whole = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0);

/** Reads movement_challenges_today; rows that do not make sense are left out. */
export function parseChallenges(data: unknown): ChallengeProgress[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap((item): ChallengeProgress[] => {
    const row = (item && typeof item === "object" ? item : {}) as {
      id?: unknown; title?: unknown; description?: unknown; period?: unknown; kind?: unknown; target?: unknown;
      min_meters?: unknown; reward_minutes?: unknown; progress?: unknown; today_meters?: unknown;
      progress_with_today?: unknown; rewarded?: unknown;
    };
    const kind = KINDS.find((k) => k === row.kind);
    const period = row.period === "day" || row.period === "week" ? row.period : null;
    const target = whole(row.target);
    if (typeof row.id !== "string" || typeof row.title !== "string" || !kind || !period || target <= 0) return [];
    return [{
      id: row.id,
      title: row.title,
      description: typeof row.description === "string" ? row.description : "",
      period,
      kind,
      target,
      minMeters: whole(row.min_meters),
      rewardMinutes: whole(row.reward_minutes),
      progress: whole(row.progress),
      todayMeters: whole(row.today_meters),
      progressWithToday: whole(row.progress_with_today),
      rewarded: row.rewarded === true,
    }];
  });
}

/** Progress with the running pass's GPS-confirmed meters added (it is saved when the pass ends). */
export function liveProgress(challenge: ChallengeProgress, passMeters: number): number {
  const meters = whole(passMeters);
  switch (challenge.kind) {
    case "distance":
      return challenge.progress + meters;
    case "passes":
      return challenge.progress + (meters >= challenge.minMeters ? 1 : 0);
    case "long_pass":
      return Math.max(challenge.progress, meters);
    case "streak":
      return challenge.todayMeters + meters >= challenge.minMeters
        ? Math.max(challenge.progress, challenge.progressWithToday)
        : challenge.progress;
  }
}

export const isDone = (challenge: MovementChallenge, progress: number) => progress >= challenge.target;

/** 0–1 for a progress bar. */
export const progressShare = (challenge: MovementChallenge, progress: number) =>
  Math.min(1, Math.max(0, progress / challenge.target));

const km = (meters: number) =>
  `${(Math.floor(whole(meters) / 100) / 10).toLocaleString("sv-SE", { maximumFractionDigits: 1 })} km`;

/** "3,2 av 5 km", "1 av 3 pass", "2 av 3 dagar". */
export function formatProgress(challenge: MovementChallenge, progress: number): string {
  const shown = Math.min(progress, challenge.target);
  switch (challenge.kind) {
    case "distance":
    case "long_pass":
      return `${km(shown).replace(" km", "")} av ${km(challenge.target)}`;
    case "passes":
      return `${shown} av ${challenge.target} pass`;
    case "streak":
      return `${shown} av ${challenge.target} dagar`;
  }
}

export const periodLabel = (challenge: MovementChallenge) => (challenge.period === "day" ? "I dag" : "Den här veckan");

/** Challenges the running pass would complete when it is saved. */
export function completedByPass(challenges: ChallengeProgress[], passMeters: number): ChallengeProgress[] {
  return challenges.filter((challenge) => !challenge.rewarded && !isDone(challenge, challenge.progress) && isDone(challenge, liveProgress(challenge, passMeters)));
}
