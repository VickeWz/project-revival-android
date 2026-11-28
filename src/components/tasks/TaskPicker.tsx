import type { ComponentType } from "react";
import { BookOpen, Calculator, ChevronRight, Languages, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import { LEVELS, SUBJECTS, type Level, type Subject } from "@/lib/tasks/questions";
import { BOOSTED_MINUTES_PER_CORRECT, MINUTES_PER_CORRECT, TASK_DAILY_LIMIT, TASK_ROUND_SIZE, type TaskProgress } from "@/lib/tasks/rewards";

const ICONS: Record<Subject, ComponentType<{ className?: string }>> = {
  matte: Calculator,
  svenska: BookOpen,
  engelska: Languages,
};

/**
 * Uppgifter in Tjäna: today's progress, a level, and one tap on a subject starts a round. Subjects a
 * parent boosted give twice the minutes; the daily limit counts right answers.
 */
export function TaskPicker({ level, onLevelChange, progress, boosted = [], onStart }: {
  level: Level;
  onLevelChange: (level: Level) => void;
  progress: TaskProgress | null;
  boosted?: Subject[];
  onStart: (subject: Subject) => void;
}) {
  const used = Math.min(TASK_DAILY_LIMIT, progress?.answers ?? 0);
  const limitReached = used >= TASK_DAILY_LIMIT;

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-reward/30 bg-reward/10 p-5">
        <h2 className="font-display text-lg font-bold">Lös {TASK_ROUND_SIZE} frågor</h2>
        <p className="text-sm text-muted-foreground">
          Varje rätt svar ger {MINUTES_PER_CORRECT} minut skärmtid
          {boosted.length > 0 && ` (${BOOSTED_MINUTES_PER_CORRECT} minuter i boostade ämnen)`}, upp till {TASK_DAILY_LIMIT} rätta svar per dag.
        </p>
        <div className="mt-4 flex items-baseline justify-between text-sm">
          <span className="font-semibold text-muted-foreground">Idag +{progress?.minutes ?? 0} min</span>
          <span className="font-display font-bold tabular-nums text-reward">{used} av {TASK_DAILY_LIMIT} svar</span>
        </div>
        <div
          className="mt-2 h-2.5 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-label="Rätta svar som gett tid idag"
          aria-valuemin={0}
          aria-valuemax={TASK_DAILY_LIMIT}
          aria-valuenow={used}
        >
          <div className="h-full rounded-full bg-reward transition-[width]" style={{ width: `${(used / TASK_DAILY_LIMIT) * 100}%` }} />
        </div>
        {limitReached && (
          <p className="mt-3 text-sm text-foreground">
            Du har nått dagens gräns. Du kan öva vidare, men det ger inga fler minuter idag. Rör på dig för mer tid!
          </p>
        )}
      </section>

      <fieldset className="space-y-2.5">
        <legend className="mb-2.5 font-display text-lg font-semibold">Nivå</legend>
        <div role="radiogroup" aria-label="Nivå" className="grid grid-cols-3 gap-1 rounded-2xl bg-muted p-1">
          {([1, 2, 3] as Level[]).map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={level === value}
              onClick={() => onLevelChange(value)}
              className={cn(
                "flex min-h-14 flex-col items-center justify-center rounded-xl px-1 py-1.5 text-sm font-semibold transition-colors",
                level === value ? "bg-card text-foreground shadow-sm" : "text-muted-foreground",
              )}
            >
              {LEVELS[value].title}
              <span className="text-[11px] font-medium text-muted-foreground">{LEVELS[value].grades}</span>
            </button>
          ))}
        </div>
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
                  className={cn(
                    "flex w-full items-center gap-4 rounded-3xl border bg-card p-4 text-left transition-colors hover:bg-muted/40 active:scale-[0.98]",
                    isBoosted ? "border-reward/50" : "border-border",
                  )}
                >
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-reward text-reward-foreground">
                    <Icon className="h-6 w-6" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 font-display text-lg font-bold">
                      {SUBJECTS[subject].title}
                      {isBoosted && (
                        <span className="flex items-center gap-1 rounded-full bg-reward/15 px-2 py-0.5 font-body text-xs font-bold text-reward">
                          <Zap className="h-3 w-3" aria-hidden="true" />
                          {BOOSTED_MINUTES_PER_CORRECT}× tid
                        </span>
                      )}
                    </span>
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
