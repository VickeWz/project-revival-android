import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { untypedFrom } from "@/lib/untyped-db";
import { buildRound, isSubject, type Level, type Rng, type Subject, type TaskQuestion } from "./questions";
import { createQuizRound } from "./fragesport";
import { MATH } from "./math";
import { SWEDISH } from "./svenska";
import { ENGLISH } from "./engelska";

// Keep in line with complete_task_round in the database.
export const TASK_ROUND_SIZE = 5;
export const MINUTES_PER_CORRECT = 1;
/** A subject a parent boosted gives this many minutes per right answer. */
export const BOOSTED_MINUTES_PER_CORRECT = 2;
// Every right answer gives minutes: there is no daily cap on tasks (Lovable prompt 6). A parent's
// max per day (daily_screen_time_settings.max_daily_minutes) still caps what reaches the balance.

export const minutesPerCorrect = (boosted: boolean) => (boosted ? BOOSTED_MINUTES_PER_CORRECT : MINUTES_PER_CORRECT);

const GENERATORS = { matte: MATH, svenska: SWEDISH, engelska: ENGLISH } as const;

/** A round of the subject's questions; Frågesport takes questions from its library not asked yet. */
export function createTaskRound(subject: Subject, level: Level, rng: Rng = Math.random): TaskQuestion[] {
  if (subject === "fragesport") return createQuizRound(level, TASK_ROUND_SIZE, rng);
  return buildRound(GENERATORS[subject][level], TASK_ROUND_SIZE, rng);
}

/** What the server will credit: every right answer times the subject's rate. */
export function taskRoundMinutes(correct: number, rate = MINUTES_PER_CORRECT): number {
  return Math.max(0, correct) * rate;
}

export interface TaskRoundResult {
  earnedMinutes: number;
  todayMinutes: number;
  /** Right answers that gave minutes today. */
  todayAnswers: number;
  balance: number;
}

const resultSchema = z.object({
  earned_minutes: z.number().int().min(0),
  today_minutes: z.number().int().min(0),
  // Databases from before subject boosts do not send it; then answers equal minutes.
  today_answers: z.number().int().min(0).optional(),
  balance: z.number().int(),
});

/**
 * Saves a finished round. The id is created when the round starts and reused on retry,
 * so a retried save returns the first result instead of crediting twice.
 */
export async function completeTaskRound(round: {
  id: string;
  subject: Subject;
  level: Level;
  correct: number;
  total: number;
  startedAt: Date;
}): Promise<TaskRoundResult> {
  const { data, error } = await supabase.rpc("complete_task_round", {
    p_id: round.id,
    p_subject: round.subject,
    p_level: round.level,
    p_correct: round.correct,
    p_total: round.total,
    p_started_at: round.startedAt.toISOString(),
  });
  if (error) {
    if (/Level locked/i.test(error.message)) throw new TaskLevelLockedError();
    // Before Lovable prompt 12 the database knows only the school subjects.
    if (round.subject === "fragesport" && /Invalid task round/i.test(error.message)) throw new QuizNotReadyError();
    throw error;
  }
  const saved = resultSchema.parse(data);
  return {
    earnedMinutes: saved.earned_minutes,
    todayMinutes: saved.today_minutes,
    todayAnswers: saved.today_answers ?? saved.today_minutes,
    balance: saved.balance,
  };
}

export interface TaskProgress {
  minutes: number;
  /** Right answers that gave minutes today. */
  answers: number;
}

/** Minutes and counted answers from tasks today, or null when they cannot be read. */
export async function loadTaskProgressToday(profileId: string): Promise<TaskProgress | null> {
  // "*" also reads minutes_per_correct once the database has it.
  const { data, error } = await supabase.from("task_rounds")
    .select("*")
    .eq("profile_id", profileId)
    .eq("day", new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Stockholm" }));
  if (error) return null;
  const rows = (data ?? []) as Array<{ earned_minutes: number; minutes_per_correct?: number | null }>;
  return rows.reduce(
    (sum, row) => ({ minutes: sum.minutes + row.earned_minutes, answers: sum.answers + Math.floor(row.earned_minutes / (row.minutes_per_correct || 1)) }),
    { minutes: 0, answers: 0 },
  );
}

/** Frågesport before the database has it (Lovable prompt 12): the round cannot be saved. */
export class QuizNotReadyError extends Error {
  constructor() {
    super("Frågesporten är inte aktiverad i databasen än.");
    this.name = "QuizNotReadyError";
  }
}

/** The parent locked another level while the round was played; the round is not saved. */
export class TaskLevelLockedError extends Error {
  constructor() {
    super("Din förälder har ändrat nivån på uppgifterna.");
    this.name = "TaskLevelLockedError";
  }
}

export interface TaskSettings {
  /** Subjects a parent boosted ([] when none, or before the database has boosts). */
  boosted: Subject[];
  /** The level a parent locked the tasks to; null lets the child choose (also before the database has it). */
  lockedLevel: Level | null;
}

/** What a parent chose for this child's tasks; nothing chosen when it cannot be read. */
export async function loadTaskSettings(profileId: string): Promise<TaskSettings> {
  const { data, error } = await untypedFrom("daily_screen_time_settings").select("*").eq("child_id", profileId).maybeSingle();
  if (error) return { boosted: [], lockedLevel: null };
  const row = (data ?? {}) as { boosted_subjects?: unknown; task_level?: unknown };
  const boosted = Array.isArray(row.boosted_subjects)
    ? row.boosted_subjects.filter(isSubject)
    : [];
  const level = row.task_level;
  return { boosted, lockedLevel: level === 1 || level === 2 || level === 3 ? level : null };
}

/** Subjects a parent boosted for this child ([] when none, or before the database has boosts). */
export async function loadBoostedSubjects(profileId: string): Promise<Subject[]> {
  return (await loadTaskSettings(profileId)).boosted;
}
