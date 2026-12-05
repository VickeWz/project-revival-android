import type { ComponentType } from "react";
import { BookOpen, Calculator, ChevronRight, Languages, Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import { LEVELS, SUBJECTS, type Level, type Subject } from "@/lib/tasks/questions";
import { BOOSTED_MINUTES_PER_CORRECT, MINUTES_PER_CORRECT, TASK_ROUND_SIZE, type TaskProgress } from "@/lib/tasks/rewards";

const ICONS: Record<Subject, ComponentType<{ className?: string }>> = {
  matte: Calculator,
  svenska: BookOpen,
  engelska: Languages,
};

/**
 * Uppgifter in Tjäna: today's progress, a level, and one tap on a subject starts a round. Every right
 * answer gives minutes; a subject a parent boosted gives twice as many and has a green outline with
 * "2x" in its top right corner.
 */
export function TaskPicker({ level, onLevelChange, progress, boosted = [], lockedLevel = null, onStart }: {
  level: Level;
  onLevelChange: (level: Level) => void;
  progress: TaskProgress | null;
  boosted?: Subject[];
  /** A level a parent locked the tasks to: the others cannot be chosen. */
  lockedLevel?: Level | null;
  onStart: (subject: Subject) => void;
}) {
  const answers = progress?.answers ?? 0;
  const shownLevel = lockedLevel ?? level;

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-reward/30 bg-reward/10 p-5">
        <h2 className="font-display text-lg font-bold">Lös {TASK_ROUND_SIZE} frågor</h2>
        <p className="text-sm text-muted-foreground">
          Varje rätt svar ger {MINUTES_PER_CORRECT} minut skärmtid
          {boosted.length > 0 && ` (${BOOSTED_MINUTES_PER_CORRECT} minuter i boostade ämnen)`}.
        </p>
        <div className="mt-4 flex items-baseline justify-between text-sm">
          <span className="font-semibold text-muted-foreground">Idag +{progress?.minutes ?? 0} min</span>
          <span className="font-display font-bold tabular-nums text-reward">{answers} rätta svar</span>
        </div>
      </section>

      <fieldset className="space-y-2.5">
        <legend className="mb-2.5 font-display text-lg font-semibold">Nivå</legend>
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

      <section aria-labelledby="subjects-heading" className="space-y-3">
        <h2 id="subjects-heading" className="font-display text-lg font-semibold">Välj ämne</h2>
        <ul className="space-y-3">
          {(Object.keys(SUBJECTS) as Subject[]).map((subject) => {
            const Icon = ICONS[subject];
            const isBoosted = boosted.includes(subject);
            return (
              <li key={subject}>
                <button
                  type="button"
                  onClick={() => onStart(subject)}
                  aria-label={isBoosted ? `${SUBJECTS[subject].title}, boostat: ${BOOSTED_MINUTES_PER_CORRECT} minuter per rätt svar` : undefined}
                  className={cn(
                    "relative flex w-full items-center gap-4 rounded-3xl border bg-card p-4 text-left transition-colors hover:bg-muted/40 active:scale-[0.98]",
                    // A boosted subject: a green outline, with "2x" in the same green in the corner.
                    isBoosted ? "border-2 border-reward" : "border-border",
                  )}
                >
                  {isBoosted && (
                    <span aria-hidden="true" className="absolute right-3 top-2.5 font-display text-sm font-extrabold leading-none text-reward">
                      {BOOSTED_MINUTES_PER_CORRECT}x
                    </span>
                  )}
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-reward text-reward-foreground">
                    <Icon className="h-6 w-6" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-display text-lg font-bold">{SUBJECTS[subject].title}</span>
                    <span className="block text-sm text-muted-foreground">{SUBJECTS[subject].description}</span>
                  </span>
                  <ChevronRight className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
