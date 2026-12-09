import { useEffect, useState } from "react";
import { Gauge, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  MAX_LEVELS,
  MINUTES_LAST_HOURS,
  formatHours,
  formatMaxLevel,
  loadScreenTimeSettings,
  missingInDatabase,
  setMaxDailyScreenTime,
  type MaxLevel,
} from "@/lib/daily-screen-time";
import { cn } from "@/lib/utils";

const NOT_READY = "Den här inställningen är inte aktiverad i databasen än.";

/**
 * On the parent's child screen: the most screen time the child can earn per day (steps, passes,
 * tasks and challenges). One tap saves; the database applies it. Time the parent gives always goes
 * through. There is no daily base time any more (Lovable prompt 17).
 */
export function MaxEarnedTimeCard({ childId, childName }: { childId: string; childName: string }) {
  const [max, setMax] = useState<MaxLevel | undefined>(undefined);
  const [saving, setSaving] = useState<MaxLevel | undefined>(undefined);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setMax(undefined);
    setError("");
    loadScreenTimeSettings(childId)
      .then((settings) => { if (!cancelled) setMax(settings.max); })
      .catch((e) => { if (!cancelled) setError(missingInDatabase(e) ? NOT_READY : "Kunde inte hämta inställningen."); });
    return () => { cancelled = true; };
  }, [childId]);

  const choose = async (minutes: MaxLevel) => {
    if (saving !== undefined || minutes === max) return;
    const previous = max;
    setSaving(minutes);
    setMax(minutes);
    setError("");
    try {
      await setMaxDailyScreenTime(childId, minutes);
      toast.success(minutes === null ? `${childName} kan tjäna hur mycket som helst` : `${childName} kan tjäna högst ${formatHours(minutes)} per dag`, {
        description: "Gäller tid som tjänas från nu. Tid du själv ger räknas inte.",
      });
    } catch (e) {
      setMax(previous);
      setError(missingInDatabase(e) ? NOT_READY : "Kunde inte spara. Försök igen.");
    } finally {
      setSaving(undefined);
    }
  };

  const loading = max === undefined;

  return (
    <section aria-labelledby="max-earned-heading" className="space-y-5 rounded-3xl border border-border bg-card p-5">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl icon-tile">
          <Gauge className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h2 id="max-earned-heading" className="font-display text-lg font-semibold leading-tight">Max intjänad tid per dag</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Hur mycket skärmtid {childName} som mest kan tjäna på en dag med rörelse, uppgifter och utmaningar. Det som tjänas över gränsen ges inte.
          </p>
        </div>
      </div>

      <div role="radiogroup" aria-label="Max intjänad tid per dag" className="flex gap-2">
        {MAX_LEVELS.map((minutes) => {
          const isSelected = max === minutes;
          return (
            <button
              key={String(minutes)}
              type="button"
              role="radio"
              aria-checked={isSelected}
              aria-label={formatMaxLevel(minutes)}
              disabled={loading || saving !== undefined}
              onClick={() => void choose(minutes)}
              className={cn(
                "flex h-[4.25rem] min-w-0 flex-1 flex-col items-center justify-center rounded-2xl transition duration-200 active:scale-[0.97] disabled:cursor-default",
                isSelected ? "bg-primary text-primary-foreground" : "bg-muted text-foreground",
                loading && "opacity-50",
              )}
            >
              {saving !== undefined && saving === minutes ? (
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              ) : (
                <span className="font-display text-xl font-bold leading-none tabular-nums">{minutes === null ? "∞" : `${minutes / 60} h`}</span>
              )}
              <span className={cn("mt-1 text-[11px] font-semibold", isSelected ? "opacity-80" : "text-muted-foreground")}>
                {minutes === null ? "Ingen gräns" : `${minutes} min`}
              </span>
            </button>
          );
        })}
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive">{error}</p>
      ) : (
        <p className="text-xs text-muted-foreground">
          Tid du själv ger eller godkänner räknas inte mot gränsen. Intjänad tid gäller i {MINUTES_LAST_HOURS} timmar, så {childName} kan inte spara ihop mycket och använda allt på en dag.
        </p>
      )}
    </section>
  );
}
