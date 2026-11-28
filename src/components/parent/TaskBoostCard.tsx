import { useEffect, useState, type ComponentType } from "react";
import { BookOpen, Calculator, Languages, Zap } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { loadScreenTimeSettings, missingInDatabase, setTaskBoosts } from "@/lib/daily-screen-time";
import { SUBJECTS, type Subject } from "@/lib/tasks/questions";
import { BOOSTED_MINUTES_PER_CORRECT, MINUTES_PER_CORRECT } from "@/lib/tasks/rewards";

const ICONS: Record<Subject, ComponentType<{ className?: string }>> = {
  matte: Calculator,
  svenska: BookOpen,
  engelska: Languages,
};
const ORDER: Subject[] = ["matte", "svenska", "engelska"];

/**
 * On the parent's child screen: boost task subjects so they give more screen time
 * (2 minutes per right answer instead of 1), to steer the child towards what they need to practise.
 */
export function TaskBoostCard({ childId, childName }: { childId: string; childName: string }) {
  const [boosted, setBoosted] = useState<Subject[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setBoosted(null);
    setError("");
    loadScreenTimeSettings(childId)
      .then((settings) => { if (!cancelled) setBoosted(settings.boosted); })
      .catch((e) => { if (!cancelled) { setBoosted([]); setError(missingInDatabase(e) ? "Boost är inte aktiverad i databasen än." : "Kunde inte hämta boost."); } });
    return () => { cancelled = true; };
  }, [childId]);

  const toggle = async (subject: Subject, on: boolean) => {
    if (!boosted || saving) return;
    const previous = boosted;
    const next = on ? [...boosted, subject] : boosted.filter((s) => s !== subject);
    setBoosted(next);
    setSaving(true);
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
      setSaving(false);
    }
  };

  return (
    <section aria-labelledby="task-boost-heading" className="space-y-4 rounded-3xl border border-border bg-card p-5">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-reward/15">
          <Zap className="h-5 w-5 text-reward" />
        </span>
        <div className="min-w-0">
          <h2 id="task-boost-heading" className="font-display text-lg font-semibold leading-tight">Boosta uppgifter</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Ett boostat ämne ger {BOOSTED_MINUTES_PER_CORRECT} min per rätt svar i stället för {MINUTES_PER_CORRECT}, och barnet ser det med en grön ram och {BOOSTED_MINUTES_PER_CORRECT}x. Varje rätt svar ger tid; din maxgräns per dag gäller fortfarande.
          </p>
        </div>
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
                disabled={boosted === null || saving}
                onCheckedChange={(checked) => void toggle(subject, checked)}
              />
            </li>
          );
        })}
      </ul>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}
