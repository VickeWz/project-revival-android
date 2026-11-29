import { useState } from "react";
import { Footprints, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useMovementFormula } from "@/hooks/useMovementFormula";
import { missingInDatabase } from "@/lib/daily-screen-time";
import {
  DAILY_STEPS_MAX_CHOICES,
  DEFAULT_DAILY_STEPS_MAX_MINUTES,
  MINUTES_PER_KM_CHOICES,
  NO_DAILY_STEPS_CAP,
  STEPS_PER_MINUTE_CHOICES,
  ageFromBirthYear,
  birthYearChoices,
  describeDailyCap,
  describeKm,
  describeSteps,
  formulaForAge,
  type MovementSettings,
} from "@/lib/movement-formula";
import { cn } from "@/lib/utils";

const NOT_READY = "Rörelseformeln är inte aktiverad i databasen än.";

type Field = keyof MovementSettings;
type Option = { value: number | null; label: string; hint?: string; aria: string };

/**
 * On the parent's child screen: how steps and distance turn into screen time for this child. The
 * birth year sets the standard (older children need more steps); the parent can choose other
 * numbers and the cap for steps outside GPS passes. Every choice saves at once.
 */
export function MovementFormulaCard({ childId, childName }: { childId: string; childName: string }) {
  const { settings, formula, loading, error: loadError, save } = useMovementFormula(childId);
  const [saving, setSaving] = useState<{ field: Field; value: number | null } | null>(null);
  const [error, setError] = useState("");
  const standard = formulaForAge(formula.age);
  const disabled = loading || saving !== null;

  const change = async (field: Field, value: number | null, done: string) => {
    if (saving !== null || settings[field] === value) return;
    setSaving({ field, value });
    setError("");
    try {
      await save({ ...settings, [field]: value });
      toast.success(done, { description: "Gäller steg och pass från nu." });
    } catch (e) {
      setError(missingInDatabase(e) ? NOT_READY : "Kunde inte spara. Försök igen.");
    } finally {
      setSaving(null);
    }
  };

  const shown = (field: Field) => (saving?.field === field ? saving.value : settings[field]);
  const savingValue = (field: Field) => (saving?.field === field ? saving.value : undefined);

  const years = birthYearChoices();
  if (settings.birthYear !== null && !years.includes(settings.birthYear)) years.push(settings.birthYear);

  return (
    <section aria-labelledby="movement-formula-heading" className="space-y-5 rounded-3xl border border-border bg-card p-5">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-reward/15">
          <Footprints className="h-5 w-5 text-reward" />
        </span>
        <div className="min-w-0">
          <h2 id="movement-formula-heading" className="font-display text-lg font-semibold leading-tight">Skärmtid från rörelse</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {describeSteps(formula)} · {describeKm(formula)} · {describeDailyCap(formula)}.
          </p>
        </div>
      </div>

      <label className="block space-y-1.5">
        <span className="block text-sm font-semibold">Födelseår</span>
        <select
          value={shown("birthYear") ?? ""}
          disabled={disabled}
          onChange={(event) => {
            const year = event.target.value ? Number(event.target.value) : null;
            const age = ageFromBirthYear(year);
            void change("birthYear", year, age === null ? "Födelseåret är borttaget" : `${childName} räknas som ${age} år`);
          }}
          className="h-12 w-full rounded-2xl border border-border bg-muted px-4 text-base text-foreground disabled:opacity-60"
        >
          <option value="">Inte angivet</option>
          {years.map((year) => (
            <option key={year} value={year}>{year} ({ageFromBirthYear(year)} år i år)</option>
          ))}
        </select>
        <span className="block text-xs text-muted-foreground">
          Ju äldre, desto fler steg för en minut: 8–10 år 150 steg och 3 min per km, 11–13 år 200 och 2, 14 år och äldre 250 och 1.
        </span>
      </label>

      <Chips
        label="Steg för 1 minut"
        options={[
          { value: null, label: "Efter ålder", hint: String(standard.stepsPerMinute), aria: `Efter ålder: ${standard.stepsPerMinute} steg` },
          ...STEPS_PER_MINUTE_CHOICES.map((steps) => ({ value: steps, label: String(steps), aria: `${steps} steg` })),
        ]}
        selected={shown("stepsPerMinute")}
        saving={savingValue("stepsPerMinute")}
        disabled={disabled}
        onChoose={(value) => void change("stepsPerMinute", value, value === null ? "Steg per minut följer åldern" : `${value} steg ger 1 minut`)}
      />

      <Chips
        label="Extra minuter per km"
        hint="Sträckan mäts med GPS under pass. Steg på stället ger ingen sträcka och ingen tid i passet."
        options={[
          { value: null, label: "Efter ålder", hint: `${standard.minutesPerKm} min`, aria: `Efter ålder: ${standard.minutesPerKm} minuter per km` },
          ...MINUTES_PER_KM_CHOICES.map((minutes) => ({ value: minutes, label: `${minutes} min`, aria: `${minutes} minuter per km` })),
        ]}
        selected={shown("minutesPerKm")}
        saving={savingValue("minutesPerKm")}
        disabled={disabled}
        onChoose={(value) => void change("minutesPerKm", value, value === null ? "Minuter per km följer åldern" : `1 km ger ${value} min extra`)}
      />

      <Chips
        label="Steg utanför pass ger högst"
        hint="Vardagssteg (och pass utan GPS) kan inte kontrolleras, så de ger tid bara upp till taket per dag."
        options={DAILY_STEPS_MAX_CHOICES.map((minutes) => ({
          value: minutes,
          label: minutes === 0 ? "Inget" : minutes >= NO_DAILY_STEPS_CAP ? "Inget tak" : `${minutes} min`,
          aria: minutes === 0 ? "Ingen tid från steg utanför pass" : minutes >= NO_DAILY_STEPS_CAP ? "Inget tak" : `Högst ${minutes} minuter per dag`,
        }))}
        selected={shown("dailyStepsMaxMinutes") ?? DEFAULT_DAILY_STEPS_MAX_MINUTES}
        saving={savingValue("dailyStepsMaxMinutes")}
        disabled={disabled}
        onChoose={(value) => {
          const minutes = value ?? DEFAULT_DAILY_STEPS_MAX_MINUTES;
          void change("dailyStepsMaxMinutes", minutes, describeDailyCap({ ...formula, dailyStepsMaxMinutes: minutes }));
        }}
      />

      {error || loadError ? (
        <p role="alert" className="text-sm text-destructive">{error || "Kunde inte hämta inställningarna."}</p>
      ) : (
        <p className="text-xs text-muted-foreground">Max per dag ovan gäller fortfarande för all skärmtid.</p>
      )}
    </section>
  );
}

function Chips({ label, hint, options, selected, saving, disabled, onChoose }: {
  label: string;
  hint?: string;
  options: Option[];
  selected: number | null;
  /** The option being saved (undefined: none). */
  saving: number | null | undefined;
  disabled: boolean;
  onChoose: (value: number | null) => void;
}) {
  return (
    <div className="space-y-2">
      <div>
        <p className="text-sm font-semibold">{label}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
        {options.map((option) => {
          const isSelected = selected === option.value;
          return (
            <button
              key={String(option.value)}
              type="button"
              role="radio"
              aria-checked={isSelected}
              aria-label={option.aria}
              disabled={disabled}
              onClick={() => onChoose(option.value)}
              className={cn(
                "flex h-11 min-w-[3.25rem] items-center justify-center gap-1.5 rounded-full px-3.5 text-sm font-semibold transition duration-200 active:scale-[0.97] disabled:cursor-default",
                isSelected ? "bg-primary text-primary-foreground" : "bg-muted text-foreground",
              )}
            >
              {saving !== undefined && saving === option.value ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : option.label}
              {option.hint && <span className={cn("text-xs font-medium tabular-nums", isSelected ? "opacity-80" : "text-muted-foreground")}>{option.hint}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
