import { useEffect, useState } from "react";
import { Loader2, Sunrise } from "lucide-react";
import { toast } from "sonner";
import {
  DAILY_LEVELS,
  MAX_LEVELS,
  MINUTES_LAST_HOURS,
  formatDailyLevel,
  formatMaxLevel,
  loadScreenTimeSettings,
  missingInDatabase,
  setDailyScreenTime,
  setMaxDailyScreenTime,
  type DailyLevel,
  type MaxLevel,
} from "@/lib/daily-screen-time";
import { cn } from "@/lib/utils";

const NOT_READY = "Den här inställningen är inte aktiverad i databasen än.";

/**
 * On the parent's child screen: base screen time at the start of every day, and the most screen time
 * the child can get per day. One tap saves each; the database applies them.
 */
export function DailyScreenTimeCard({ childId, childName }: { childId: string; childName: string }) {
  const [base, setBase] = useState<DailyLevel | null>(null);
  const [max, setMax] = useState<MaxLevel | undefined>(undefined);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setBase(null);
    setMax(undefined);
    setError("");
    loadScreenTimeSettings(childId)
      .then((settings) => { if (!cancelled) { setBase(settings.base); setMax(settings.max); } })
      .catch((e) => { if (!cancelled) setError(missingInDatabase(e) ? NOT_READY : "Kunde inte hämta inställningarna."); });
    return () => { cancelled = true; };
  }, [childId]);

  const chooseBase = async (minutes: DailyLevel) => {
    if (saving !== null || minutes === base) return;
    const previous = base;
    setSaving(`base-${minutes}`);
    setBase(minutes);
    setError("");
    try {
      const saved = await setDailyScreenTime(childId, minutes);
      const today = saved.todayChange > 0 ? ` I dag: +${saved.todayChange} min.` : saved.todayChange < 0 ? ` I dag: −${-saved.todayChange} min.` : "";
      toast.success(minutes === 0 ? `${childName} får ingen grundtid` : `${childName} får ${formatDailyLevel(minutes)} varje dag`, {
        description: `Gäller från nu.${today}`,
      });
    } catch (e) {
      setBase(previous);
      setError(missingInDatabase(e) ? NOT_READY : "Kunde inte spara. Försök igen.");
    } finally {
      setSaving(null);
    }
  };

  const chooseMax = async (minutes: MaxLevel) => {
    if (saving !== null || minutes === max) return;
    const previous = max;
    setSaving(`max-${minutes}`);
    setMax(minutes);
    setError("");
    try {
      await setMaxDailyScreenTime(childId, minutes);
      toast.success(minutes === null ? `Ingen maxgräns för ${childName}` : `${childName} kan få högst ${formatDailyLevel(minutes)} per dag`, {
        description: "Gäller tid som kommer in från nu. Extra tid från dig går alltid igenom.",
      });
    } catch (e) {
      setMax(previous);
      setError(missingInDatabase(e) ? NOT_READY : "Kunde inte spara. Försök igen.");
    } finally {
      setSaving(null);
    }
  };

  const loading = base === null || max === undefined;

  return (
    <section aria-labelledby="daily-base-heading" className="space-y-5 rounded-3xl border border-border bg-card p-5">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15">
          <Sunrise className="h-5 w-5 text-primary" />
        </span>
        <div className="min-w-0">
          <h2 id="daily-base-heading" className="font-display text-lg font-semibold leading-tight">Skärmtid varje dag</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            All skärmtid gäller i {MINUTES_LAST_HOURS} timmar, så {childName} kan inte spara ihop mycket och använda allt på en dag.
          </p>
        </div>
      </div>

      <Choices
        label="Grundtid när dagen börjar"
        hint="Det som inte används försvinner vid midnatt."
        options={DAILY_LEVELS.map((minutes) => ({ value: minutes, big: `${minutes / 60} h`, small: minutes === 0 ? "Ingen" : `${minutes} min`, label: formatDailyLevel(minutes) }))}
        selected={base}
        disabled={loading || saving !== null}
        saving={saving?.startsWith("base-") ? Number(saving.slice(5)) : null}
        onChoose={(value) => void chooseBase(value as DailyLevel)}
      />

      <Choices
        label="Max per dag"
        hint="Steg, uppgifter och grundtid räknas. Det som går över ges inte."
        options={MAX_LEVELS.map((minutes) => ({ value: minutes, big: minutes === null ? "∞" : `${minutes / 60} h`, small: minutes === null ? "Ingen" : `${minutes} min`, label: formatMaxLevel(minutes) }))}
        selected={max}
        disabled={loading || saving !== null}
        saving={saving?.startsWith("max-") ? (saving === "max-null" ? null : Number(saving.slice(4))) : undefined}
        onChoose={(value) => void chooseMax(value as MaxLevel)}
      />

      {error ? (
        <p role="alert" className="text-sm text-destructive">{error}</p>
      ) : (
        <p className="text-xs text-muted-foreground">
          Extra tid från dig går alltid igenom. Med 0 h grundtid kan {childName} fortfarande tjäna och be om tid.
        </p>
      )}
    </section>
  );
}

function Choices({ label, hint, options, selected, disabled, saving, onChoose }: {
  label: string;
  hint: string;
  options: { value: number | null; big: string; small: string; label: string }[];
  selected: number | null | undefined;
  disabled: boolean;
  /** The option being saved (undefined: none). */
  saving: number | null | undefined;
  onChoose: (value: number | null) => void;
}) {
  return (
    <div className="space-y-2">
      <div>
        <p className="text-sm font-semibold">{label}</p>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      <div role="radiogroup" aria-label={label} className="flex gap-2">
        {options.map((option) => {
          const isSelected = selected === option.value;
          return (
            <button
              key={String(option.value)}
              type="button"
              role="radio"
              aria-checked={isSelected}
              aria-label={option.label}
              disabled={disabled}
              onClick={() => onChoose(option.value)}
              className={cn(
                "flex h-[4.25rem] min-w-0 flex-1 flex-col items-center justify-center rounded-2xl transition duration-200 active:scale-[0.97] disabled:cursor-default",
                isSelected ? "bg-primary text-primary-foreground" : "bg-muted text-foreground",
                selected === undefined && "opacity-50",
              )}
            >
              {saving !== undefined && saving === option.value ? (
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              ) : (
                <span className="font-display text-xl font-bold leading-none tabular-nums">{option.big}</span>
              )}
              <span className={cn("mt-1 text-[11px] font-semibold", isSelected ? "opacity-80" : "text-muted-foreground")}>{option.small}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
