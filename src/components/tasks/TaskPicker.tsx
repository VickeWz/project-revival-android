import type { ComponentType } from "react";
import { BookOpen, BrainCircuit, Calculator, ChevronRight, Languages, Lightbulb, Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import { LEVELS, SCHOOL_SUBJECTS, SUBJECTS, type Level, type Subject } from "@/lib/tasks/questions";
import { BOOSTED_MINUTES_PER_CORRECT, MINUTES_PER_CORRECT, TASK_ROUND_SIZE, type TaskProgress } from "@/lib/tasks/rewards";
import { MEMORY_EASY_ATTEMPTS, MEMORY_EASY_MINUTES, MEMORY_RECORD_MINUTES } from "@/lib/memory/rewards";

const ICONS: Record<Subject, ComponentType<{ className?: string }>> = {
  matte: Calculator,
  svenska: BookOpen,
  engelska: Languages,
  fragesport: Lightbulb,
};

/** One row to start something: icon, title, a line under it, and a boosted subject's "2x". */
function StartRow({ icon: Icon, title, text, boosted = false, onClick }: {
  icon: ComponentType<{ className?: string }>;
  title: string;
  text: string;
  boosted?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={boosted ? `${title}, boostat: ${BOOSTED_MINUTES_PER_CORRECT} minuter per rätt svar` : undefined}
      className={cn(
        "relative flex w-full items-center gap-4 rounded-3xl border bg-card p-4 text-left transition-colors hover:bg-muted/40 active:scale-[0.98]",
        // A boosted subject: a green outline, with "2x" in the same green in the corner.
        boosted ? "border-2 border-reward" : "border-border",
      )}
    >
      {boosted && (
        <span aria-hidden="true" className="absolute right-3 top-2.5 font-display text-sm font-extrabold leading-none text-reward">
          {BOOSTED_MINUTES_PER_CORRECT}x
        </span>
      )}
      <span className="icon-tile flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl">
        <Icon className="h-6 w-6" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-display text-lg font-bold">{title}</span>
        <span className="block text-sm text-muted-foreground">{text}</span>
      </span>
      <ChevronRight className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
    </button>
  );
}

/**
 * Uppgifter in Tjäna, in two parts. Skolämnen: today's progress, a level, and one tap on a subject
 * starts a round. IQ-träning: Frågesport (rounds like the school subjects, on the level for the
 * child's age) and Minnesträning (the day's memory exercise). Every right answer gives minutes; a
 * subject a parent boosted gives twice as many and has a green outline with "2x" in its corner.
 */
export function TaskPicker({ level, onLevelChange, progress, boosted = [], lockedLevel = null, onStart, quizLevel, memory, onStartMemory }: {
  level: Level;
  onLevelChange: (level: Level) => void;
  progress: TaskProgress | null;
  boosted?: Subject[];
  /** A level a parent locked the tasks to: the others cannot be chosen. */
  lockedLevel?: Level | null;
  onStart: (subject: Subject) => void;
  /** Frågesport's level: the parent's locked level, else the one for the child's age. */
  quizLevel: Level;
  /** Today's memory exercise, today's record (sequences in a row), minutes from it and attempts started. */
  memory: { title: string; record: number; minutes: number; plays?: number };
  onStartMemory: () => void;
}) {
  const answers = progress?.answers ?? 0;
  const shownLevel = lockedLevel ?? level;
  const quizLevelText = `${LEVELS[quizLevel].title} · ${lockedLevel !== null ? "vald av din förälder" : "efter din ålder"}`;
  const memoryText = (memory.plays ?? 0) < MEMORY_EASY_ATTEMPTS
    ? `${memory.title} · ${MEMORY_EASY_MINUTES} min per rätt sekvens`
    : memory.record > 0
      ? `${memory.title} · slå rekordet ${memory.record} i rad för ${MEMORY_RECORD_MINUTES} min per sekvens`
      : `Dagens övning: ${memory.title}`;
  return (
    <div className="space-y-8">
      <section className="rounded-3xl border border-reward/30 bg-reward/10 p-5">
        <h2 className="font-display text-lg font-bold">Lös {TASK_ROUND_SIZE} frågor</h2>
        <p className="text-sm text-muted-foreground">
          Varje rätt svar ger {MINUTES_PER_CORRECT} minut skärmtid
          {boosted.length > 0 && ` (${BOOSTED_MINUTES_PER_CORRECT} minuter i boostade ämnen)`}.
        </p>
        <div className="mt-4 flex items-baseline justify-between text-sm">
          <span className="font-semibold text-muted-foreground">Idag +{(progress?.minutes ?? 0) + memory.minutes} min</span>
          <span className="font-display font-bold tabular-nums text-reward">{answers} rätta svar</span>
        </div>
      </section>

      <section aria-labelledby="school-heading" className="space-y-4">
        <h2 id="school-heading" className="font-display text-lg font-semibold">Skolämnen</h2>
        <fieldset className="space-y-2.5">
          <legend className="sr-only">Nivå</legend>
          <div role="radiogroup" aria-label="Nivå" className="grid grid-cols-3 gap-1 rounded-2xl bg-muted p-1">
            {([1, 2, 3] as Level[]).map((value) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={shownLevel === value}
                disabled={lockedLevel !== null && value !== lockedLevel}
                onClick={() => { if (lockedLevel === null) onLevelChange(value); }}
                className={cn(
                  "flex min-h-14 flex-col items-center justify-center rounded-xl px-1 py-1.5 text-sm font-semibold transition-colors disabled:opacity-40",
                  shownLevel === value ? "bg-card text-foreground shadow-sm" : "text-muted-foreground",
                )}
              >
                {LEVELS[value].title}
                <span className="text-[11px] font-medium text-muted-foreground">{LEVELS[value].grades}</span>
              </button>
            ))}
          </div>
          {lockedLevel !== null && (
            <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Din förälder har valt nivån {LEVELS[lockedLevel].title.toLowerCase()}.
            </p>
          )}
        </fieldset>
        <ul className="space-y-3">
          {SCHOOL_SUBJECTS.map((subject) => (
            <li key={subject}>
              <StartRow
                icon={ICONS[subject]}
                title={SUBJECTS[subject].title}
                text={SUBJECTS[subject].description}
                boosted={boosted.includes(subject)}
                onClick={() => onStart(subject)}
              />
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="iq-heading" className="space-y-4">
        <h2 id="iq-heading" className="font-display text-lg font-semibold">IQ-träning</h2>
        <ul className="space-y-3">
          <li>
            <StartRow
              icon={ICONS.fragesport}
              title={SUBJECTS.fragesport.title}
              text={quizLevelText}
              boosted={boosted.includes("fragesport")}
              onClick={() => onStart("fragesport")}
            />
          </li>
          <li>
            <StartRow icon={BrainCircuit} title="Minnesträning" text={memoryText} onClick={onStartMemory} />
          </li>
        </ul>
      </section>
    </div>
  );
}
