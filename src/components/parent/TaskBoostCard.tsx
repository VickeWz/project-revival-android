import { useEffect, useState, type ComponentType } from "react";
import { BookOpen, Brain, Calculator, Languages, Lightbulb, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { loadScreenTimeSettings, missingInDatabase, setTaskBoosts, setTaskLevel } from "@/lib/daily-screen-time";
import { LEVELS, SUBJECTS, type Level, type Subject } from "@/lib/tasks/questions";
import { BOOSTED_MINUTES_PER_CORRECT, MINUTES_PER_CORRECT } from "@/lib/tasks/rewards";
import { cn } from "@/lib/utils";

const ICONS: Record<Subject, ComponentType<{ className?: string }>> = {
  matte: Calculator,
  svenska: BookOpen,
  engelska: Languages,
  fragesport: Lightbulb,
};
const ORDER: Subject[] = ["matte", "svenska", "engelska", "fragesport"];
const LEVEL_CHOICES: (Level | null)[] = [null, 1, 2, 3];

/**
 * On the parent's child screen, everything about the child's tasks: lock them to one level (or let
 * the child choose), and boost subjects so they give more screen time (2 minutes per right answer
 * instead of 1), to steer the child towards what they need to practise.
 */
export function TaskBoostCard({ childId, childName }: { childId: string; childName: string }) {
  const [boosted, setBoosted] = useState<Subject[] | null>(null);
  const [level, setLevel] = useState<Level | null | undefined>(undefined);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setBoosted(null);
    setLevel(undefined);
    setError("");
    loadScreenTimeSettings(childId)
      .then((settings) => {
        if (cancelled) return;
        setBoosted(settings.boosted);
        setLevel(settings.taskLevel);
      })
      .catch((e) => {
        if (cancelled) return;
        setBoosted([]);
        setLevel(null);
        setError(missingInDatabase(e) ? "Inställningarna för uppgifter är inte aktiverade i databasen än." : "Kunde inte hämta inställningarna.");
      });
    return () => { cancelled = true; };
  }, [childId]);

  const chooseLevel = async (next: Level | null) => {
    if (level === undefined || saving !== null || next === level) return;
    const previous = level;
    setLevel(next);
    setSaving(`level-${next}`);
    setError("");
    try {
      await setTaskLevel(childId, next);
      toast.success(next === null ? `${childName} väljer nivå själv` : `${childName} gör uppgifter på nivån ${LEVELS[next].title.toLowerCase()}`, {
        description: next === null ? "Alla tre nivåer går att välja." : `${LEVELS[next].grades}. Gäller från nästa runda.`,
      });
    } catch (e) {
      setLevel(previous);
      setError(missingInDatabase(e) ? "Att låsa nivån är inte aktiverat i databasen än." : "Kunde inte spara. Försök igen.");
    } finally {
      setSaving(null);
    }
  };

  const toggle = async (subject: Subject, on: boolean) => {
    if (!boosted || saving !== null) return;
    const previous = boosted;
    const next = on ? [...boosted, subject] : boosted.filter((s) => s !== subject);
    setBoosted(next);
    setSaving(`boost-${subject}`);
    setError("");
    try {
      await setTaskBoosts(childId, next);
      toast.success(on ? `${SUBJECTS[subject].title} ger dubbel tid` : `${SUBJECTS[subject].title} ger vanlig tid`, {
        description: on ? `${BOOSTED_MINUTES_PER_CORRECT} min per rätt svar för ${childName}.` : `${MINUTES_PER_CORRECT} min per rätt svar.`,
      });
    } catch (e) {
      setBoosted(previous);
      setError(missingInDatabase(e) ? "Boost är inte aktiverad i databasen än." : "Kunde inte spara. Försök igen.");
    } finally {
      setSaving(null);
    }
  };

  return (
    <section aria-labelledby="task-settings-heading" className="space-y-5 rounded-3xl border border-border bg-card p-5">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-reward/15">
          <Brain className="h-5 w-5 text-reward" />
        </span>
        <div className="min-w-0">
          <h2 id="task-settings-heading" className="font-display text-lg font-semibold leading-tight">Uppgifter</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Varje rätt svar ger {MINUTES_PER_CORRECT} min skärmtid. Din maxgräns per dag gäller fortfarande.
          </p>
        </div>
      </div>

      <div className="space-y-2">
        <div>
          <p className="text-sm font-semibold">Nivå</p>
          <p className="text-xs text-muted-foreground">Låser du en nivå kan {childName} bara göra uppgifter på den.</p>
        </div>
        <div role="radiogroup" aria-label="Nivå på uppgifter" className="grid grid-cols-4 gap-1.5">
          {LEVEL_CHOICES.map((choice) => {
            const selected = level === choice;
            const busy = saving === `level-${choice}`;
            return (
              <button
                key={String(choice)}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={choice === null ? "Barnet väljer" : `${LEVELS[choice].title}, ${LEVELS[choice].grades}`}
                disabled={level === undefined || saving !== null}
                onClick={() => void chooseLevel(choice)}
                className={cn(
                  "flex min-h-[4.25rem] min-w-0 flex-col items-center justify-center rounded-2xl px-1 text-center transition duration-200 active:scale-[0.97] disabled:cursor-default",
                  selected ? "bg-primary text-primary-foreground" : "bg-muted text-foreground",
                  level === undefined && "opacity-50",
                )}
              >
                {busy ? (
                  <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                ) : (
                  <span className="text-sm font-bold leading-tight">{choice === null ? "Barnet väljer" : LEVELS[choice].title}</span>
                )}
                {choice !== null && (
                  <span className={cn("mt-0.5 text-[11px] font-medium", selected ? "opacity-80" : "text-muted-foreground")}>{LEVELS[choice].grades}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-2">
        <div>
          <p className="text-sm font-semibold">Boosta ämnen</p>
          <p className="text-xs text-muted-foreground">
            Ett boostat ämne ger {BOOSTED_MINUTES_PER_CORRECT} min per rätt svar, och {childName} ser det med en grön ram och {BOOSTED_MINUTES_PER_CORRECT}x.
          </p>
        </div>
        <ul className="divide-y divide-border overflow-hidden rounded-2xl bg-muted/40">
          {ORDER.map((subject) => {
            const Icon = ICONS[subject];
            const on = boosted?.includes(subject) ?? false;
            return (
              <li key={subject} className="flex min-h-14 items-center gap-3 px-4 py-2">
                <Icon className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{SUBJECTS[subject].title}</span>
                  <span className="block text-xs text-muted-foreground">{on ? `${BOOSTED_MINUTES_PER_CORRECT}× tid` : "Vanlig tid"}</span>
                </span>
                <Switch
                  aria-label={`Boosta ${SUBJECTS[subject].title}`}
                  checked={on}
                  disabled={boosted === null || saving !== null}
                  onCheckedChange={(checked) => void toggle(subject, checked)}
                />
              </li>
            );
          })}
        </ul>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}
