import { useState } from "react";
import { ChevronDown, Footprints, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { MovementFormulaCard } from "@/components/parent/MovementFormulaCard";
import { useMovementFormula } from "@/hooks/useMovementFormula";
import { missingInDatabase } from "@/lib/daily-screen-time";
import {
  ageText,
  describeDailyCap,
  exampleWalkMinutes,
  movementFormula,
  movementLevel,
  settingsForLevel,
  type MovementLevel,
} from "@/lib/movement-formula";
import { cn } from "@/lib/utils";

const LEVELS: { id: Exclude<MovementLevel, "custom">; title: string; text: string }[] = [
  {
    id: "easier",
    title: "Lättare",
    text: "Färre steg för samma tid. Bra i början eller för den som rör sig lite.",
  },
  { id: "normal", title: "Normal", text: "Efter ålder. Äldre barn behöver röra sig lite mer." },
  {
    id: "harder",
    title: "Svårare",
    text: "Fler steg för samma tid. För den som redan rör sig mycket.",
  },
];

/**
 * Rörelse for the parent, simple: Lättare, Normal (by age) or Svårare, each with what a 30-minute walk
 * gives. "Anpassa själv" opens the detailed MovementFormulaCard; numbers chosen there show as Anpassad.
 */
export function MovementLevelCard({ childId, childName }: { childId: string; childName: string }) {
  const { settings, formula, loading, error: loadError, save } = useMovementFormula(childId);
  const [saving, setSaving] = useState<MovementLevel | null>(null);
  const [error, setError] = useState("");
  const [custom, setCustom] = useState(false);
  const level = movementLevel(settings);
  // "Elias" → "Elias", "Elsa" → "Elsas".
  const owner = /[sxz]$/i.test(childName) ? childName : `${childName}s`;
  const disabled = loading || Boolean(loadError) || saving !== null;

  const choose = async (next: Exclude<MovementLevel, "custom">) => {
    if (disabled || next === level) return;
    setSaving(next);
    setError("");
    try {
      await save(settingsForLevel(settings, next));
      toast.success(`Rörelse: ${LEVELS.find((item) => item.id === next)?.title}`, {
        description: `Gäller för ${childName} från nu.`,
      });
    } catch (e) {
      setError(
        missingInDatabase(e)
          ? "Det här är inte aktiverat i databasen än."
          : "Kunde inte spara. Försök igen.",
      );
    } finally {
      setSaving(null);
    }
  };

  return (
    <section aria-labelledby="movement-level" className="space-y-4">
      <div>
        <h2 id="movement-level" className="font-display text-2xl font-bold">
          Rörelse
        </h2>
        <p className="mt-1 text-muted-foreground">
          Hur lätt ska det vara för {childName} att tjäna skärmtid genom att röra på sig?
        </p>
      </div>
      {loadError && (
        <p role="alert" className="text-sm text-destructive">
          Kunde inte hämta inställningarna.
        </p>
      )}
      <div role="radiogroup" aria-labelledby="movement-level" className="space-y-2.5">
        {LEVELS.map((item) => {
          const on = item.id === level;
          const example = exampleWalkMinutes(
            movementFormula(settingsForLevel(settings, item.id)),
            30,
          );
          return (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={disabled}
              onClick={() => void choose(item.id)}
              className={cn(
                "flex w-full items-start gap-3.5 rounded-[20px] border-2 bg-card p-4 text-left transition-colors disabled:opacity-70",
                on ? "border-primary shadow-card" : "border-border",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "mt-0.5 h-[22px] w-[22px] shrink-0 rounded-full",
                  on ? "border-[7px] border-primary bg-card" : "border-2 border-input",
                )}
              />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 text-[17px] font-bold">
                  {item.title}
                  {item.id === "normal" && (
                    <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-bold text-primary">
                      Rekommenderas
                    </span>
                  )}
                  {saving === item.id && (
                    <Loader2 className="h-4 w-4 animate-spin text-primary" aria-label="Sparar" />
                  )}
                </span>
                <span className="mt-0.5 block text-sm text-muted-foreground">{item.text}</span>
                <span className="mt-2.5 flex items-center gap-1.5 text-[13px]">
                  <Footprints className="h-[15px] w-[15px] text-primary" aria-hidden="true" />
                  30 min promenad ≈ <strong className="text-reward">{example} min</strong> skärmtid
                </span>
              </span>
            </button>
          );
        })}
      </div>
      {level === "custom" && (
        <p className="rounded-2xl bg-muted px-4 py-3 text-sm text-muted-foreground">
          Du har valt egna siffror under Anpassa själv. Välj en nivå ovan för att gå tillbaka till
          en enkel inställning.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <p className="text-[13px] text-muted-foreground">
        {formula.age === null
          ? "Normal följer åldern när den är angiven."
          : `Normal följer ${owner} ålder, ${ageText(formula.age)}, och följer med när ${childName} blir äldre.`}{" "}
        {describeDailyCap(formula)}. Max intjänad tid per dag gäller alltid.
      </p>
      <button
        type="button"
        aria-expanded={custom}
        onClick={() => setCustom((open) => !open)}
        className="flex min-h-14 w-full items-center justify-between gap-3 rounded-[18px] border border-border bg-card px-4 py-2 text-left"
      >
        <span>
          <span className="block font-semibold">Anpassa själv</span>
          <span className="block text-[13px] text-muted-foreground">
            Steg per poäng, poäng per km och tak för vardagssteg
          </span>
        </span>
        <ChevronDown
          className={cn(
            "h-5 w-5 shrink-0 text-muted-foreground transition-transform",
            custom && "rotate-180",
          )}
          aria-hidden="true"
        />
      </button>
      {custom && <MovementFormulaCard childId={childId} childName={childName} />}
    </section>
  );
}
