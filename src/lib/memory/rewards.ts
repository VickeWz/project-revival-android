import { z } from "zod";
import { untypedRpc } from "@/lib/untyped-db";
import { missingInDatabase } from "@/lib/daily-screen-time";
import { isMemoryExercise, type MemoryExercise } from "./exercises";

/**
 * Minnesträning's screen time (keep in line with memory_play_minutes and save_memory_round in the
 * database, Lovable prompt 16). The child's first three attempts of the day give 1 minute per right
 * sequence. From the fourth attempt, only sequences above today's record (the best of the day's
 * earlier attempts) give time, 3 minutes each: with a record of 7, an attempt gives minutes from its
 * 8th sequence. An attempt counts from when it starts, also when the first sequence goes wrong. The
 * parent's max per day still caps what reaches the balance.
 */
export const MEMORY_EASY_ATTEMPTS = 3;
export const MEMORY_EASY_MINUTES = 1;
export const MEMORY_RECORD_MINUTES = 3;

/** Whether attempt number `attempt` (1, 2, …) of the day pays for every right sequence. */
export const isEasyAttempt = (attempt: number) => attempt <= MEMORY_EASY_ATTEMPTS;

/** All minutes attempt number `attempt` gives for `sequences` right in a row, with today's record before it. */
export function memoryPlayMinutes(attempt: number, recordBefore: number, sequences: number): number {
  const reached = Math.max(0, Math.floor(sequences));
  if (reached === 0) return 0;
  if (isEasyAttempt(attempt)) return reached * MEMORY_EASY_MINUTES;
  return MEMORY_RECORD_MINUTES * Math.max(0, reached - Math.max(0, Math.floor(recordBefore)));
}

/** Minutes sequence number `sequence` adds on its own. */
export const memorySequenceMinutes = (attempt: number, recordBefore: number, sequence: number) =>
  memoryPlayMinutes(attempt, recordBefore, sequence) - memoryPlayMinutes(attempt, recordBefore, sequence - 1);

/** A short line on what the attempt gives, for the intro and the end of a play. */
export function memoryRules(attempt: number, recordBefore: number): string {
  if (isEasyAttempt(attempt)) {
    return `Försök ${attempt} av ${MEMORY_EASY_ATTEMPTS} idag: ${MEMORY_EASY_MINUTES} min per rätt sekvens.`;
  }
  return recordBefore > 0
    ? `Slå dagens rekord på ${recordBefore} i rad: ${MEMORY_RECORD_MINUTES} min för varje sekvens över rekordet.`
    : `Klara en sekvens för att sätta dagens rekord: ${MEMORY_RECORD_MINUTES} min per sekvens.`;
}

export interface MemoryStatus {
  /** The most sequences in one play today (0 before any). */
  record: number;
  /** Minutes from Minnesträning today. */
  todayMinutes: number;
  /** Attempts started today (0 before any, and before Lovable prompt 16 when only plays with a right sequence are known). */
  plays: number;
  /** The child's best play ever per exercise, which sets where plays start. */
  best: Partial<Record<MemoryExercise, number>>;
}

const statusSchema = z.object({
  record: z.number().int().min(0),
  today_minutes: z.number().int().min(0),
  plays: z.number().int().min(0).optional(),
  best: z.record(z.string(), z.number().int().min(0)).nullable().optional(),
});

/** Today's record and minutes and the best per exercise, or null when they cannot be read. */
export async function loadMemoryStatus(): Promise<MemoryStatus | null> {
  let response: { data: unknown; error: unknown };
  try {
    response = await untypedRpc("memory_status", {});
  } catch {
    return null;
  }
  if (!response || response.error) return null;
  const parsed = statusSchema.safeParse(response.data);
  if (!parsed.success) return null;
  const best: Partial<Record<MemoryExercise, number>> = {};
  for (const [exercise, sequences] of Object.entries(parsed.data.best ?? {})) {
    if (isMemoryExercise(exercise)) best[exercise] = sequences;
  }
  return { record: parsed.data.record, todayMinutes: parsed.data.today_minutes, plays: parsed.data.plays ?? 0, best };
}

/** Minnesträning before the database has it (Lovable prompt 12; prompt 16 brings the current rewards). */
export class MemoryNotReadyError extends Error {
  constructor() {
    super("Minnesträningen är inte aktiverad i databasen än.");
    this.name = "MemoryNotReadyError";
  }
}

export interface MemorySaveResult {
  sequences: number;
  /** All minutes this play has given. */
  earnedMinutes: number;
  /** Minutes this save added. */
  addedMinutes: number;
  todayMinutes: number;
  record: number;
  balance: number;
  /** Which attempt of the day this play is, and today's record before it (null before Lovable prompt 16). */
  attempt: number | null;
  recordBefore: number | null;
  /** Attempts started today (null before Lovable prompt 16). */
  plays: number | null;
}

const saveSchema = z.object({
  sequences: z.number().int().min(0),
  earned_minutes: z.number().int().min(0),
  added_minutes: z.number().int().min(0),
  today_minutes: z.number().int().min(0),
  record: z.number().int().min(0),
  balance: z.number().int(),
  play_number: z.number().int().min(1).optional(),
  record_before: z.number().int().min(0).optional(),
  plays: z.number().int().min(0).optional(),
});

/**
 * Saves how far a play has come: with 0 when it starts (so it counts as an attempt) and after every
 * sequence the child gets right. The play's id is made when it starts and the count only grows, so a
 * retried or late save never credits twice.
 */
export async function saveMemoryRound(play: { id: string; exercise: MemoryExercise; sequences: number; startedAt: Date }): Promise<MemorySaveResult> {
  const { data, error } = await untypedRpc("save_memory_round", {
    p_id: play.id,
    p_exercise: play.exercise,
    p_sequences: play.sequences,
    p_started_at: play.startedAt.toISOString(),
  });
  if (error) {
    if (missingInDatabase(error)) throw new MemoryNotReadyError();
    throw Object.assign(new Error(error.message), { code: error.code });
  }
  const saved = saveSchema.parse(data);
  return {
    sequences: saved.sequences,
    earnedMinutes: saved.earned_minutes,
    addedMinutes: saved.added_minutes,
    todayMinutes: saved.today_minutes,
    record: saved.record,
    balance: saved.balance,
    attempt: saved.play_number ?? null,
    recordBefore: saved.record_before ?? null,
    plays: saved.plays ?? null,
  };
}
