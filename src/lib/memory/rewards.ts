import { z } from "zod";
import { untypedRpc } from "@/lib/untyped-db";
import { missingInDatabase } from "@/lib/daily-screen-time";
import { isMemoryExercise, type MemoryExercise } from "./exercises";

/**
 * Minnesträning's screen time (keep in line with memory_minutes and save_memory_round in the
 * database, Lovable prompt 12): every sequence in a row gives 1 minute, and every fifth in a row 3
 * more (50 % of five, rounded up). Only sequences above today's record count: when the best play
 * today reached 7, a new play gives minutes from its 8th sequence. The parent's max per day still
 * caps what reaches the balance.
 */
export const MEMORY_MINUTES_PER_SEQUENCE = 1;
export const MEMORY_BONUS_EVERY = 5;
export const MEMORY_BONUS_MINUTES = 3;

/** Minutes for the sequences after `from` up to and including `to`. */
export function memoryMinutes(from: number, to: number): number {
  const start = Math.max(0, Math.floor(from));
  const end = Math.floor(to);
  if (end <= start) return 0;
  return (end - start) * MEMORY_MINUTES_PER_SEQUENCE
    + MEMORY_BONUS_MINUTES * (Math.floor(end / MEMORY_BONUS_EVERY) - Math.floor(start / MEMORY_BONUS_EVERY));
}

/** Whether sequence number `sequence` of a play gives the bonus. */
export const isBonusSequence = (sequence: number) => sequence > 0 && sequence % MEMORY_BONUS_EVERY === 0;

export interface MemoryStatus {
  /** The most sequences in one play today (0 before any). */
  record: number;
  /** Minutes from Minnesträning today. */
  todayMinutes: number;
  /** The child's best play ever per exercise, which sets where plays start. */
  best: Partial<Record<MemoryExercise, number>>;
}

const statusSchema = z.object({
  record: z.number().int().min(0),
  today_minutes: z.number().int().min(0),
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
  return { record: parsed.data.record, todayMinutes: parsed.data.today_minutes, best };
}

/** Minnesträning before the database has it (Lovable prompt 12). */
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
}

const saveSchema = z.object({
  sequences: z.number().int().min(0),
  earned_minutes: z.number().int().min(0),
  added_minutes: z.number().int().min(0),
  today_minutes: z.number().int().min(0),
  record: z.number().int().min(0),
  balance: z.number().int(),
});

/**
 * Saves how far a play has come, after every sequence the child gets right. The play's id is made
 * when it starts and the count only grows, so a retried or late save never credits twice.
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
  };
}
