import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useMovementFormula } from "@/hooks/useMovementFormula";
import { missingInDatabase } from "@/lib/daily-screen-time";
import {
  birthYearForAge,
  ageChoiceFor,
  ageLabel,
  ageText,
  childAgeChoices,
  movementLevel,
  settingsForLevel,
} from "@/lib/movement-formula";
import { cn } from "@/lib/utils";

const NOT_READY = "Rörelseformeln är inte aktiverad i databasen än.";

/**
 * "Ålder" in the parent's "Regler för …" list on the child screen: the child's age this calendar year,
 * from the birth year given when the child's account was created. The parent picks another age in a
 * dialog; it is saved as a birth year through set_movement_formula (the same row and call as
 * MovementFormulaCard) with the parent's other formula choices unchanged, so both stay in step.
 */
export function ChildAgeRow({ childId, childName }: { childId: string; childName: string }) {
  const { settings, formula, loading, error: loadError, save } = useMovementFormula(childId);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState<number | null>(null);
  const [error, setError] = useState("");
  const age = formula.age;
  // Saving before the settings are read would overwrite the parent's own numbers with "by age".
  const unavailable = loading || Boolean(loadError);

  const choose = async (next: number) => {
    if (saving !== null || unavailable) return;
    if (next === ageChoiceFor(age)) {
      setOpen(false);
      return;
    }
    setSaving(next);
    setError("");
    try {
      // Lättare and Svårare are numbers for an age, so they move with the new age; own numbers stay.
      const level = movementLevel(settings);
      const aged = { ...settings, birthYear: birthYearForAge(next) };
      await save(level === "easier" || level === "harder" ? settingsForLevel(aged, level) : aged);
      toast.success(`${childName} räknas som ${ageText(next)}`, {
        description: "Gäller steg och pass från nu.",
      });
      setOpen(false);
    } catch (e) {
      setError(missingInDatabase(e) ? NOT_READY : "Kunde inte spara. Försök igen.");
    } finally {
      setSaving(null);
    }
  };

  const text = loading
    ? "Laddar…"
    : loadError
      ? "Kunde inte hämta åldern"
      : age === null
        ? "Inte angiven"
        : ageText(age);

  return (
    <li>
      <Button
        variant="ghost"
        disabled={unavailable}
        onClick={() => {
          setError("");
          setOpen(true);
        }}
        className="h-auto min-h-16 w-full justify-between rounded-none px-4 py-3 text-left"
      >
        <span>
          <span className="block font-semibold">Ålder</span>
          <span className="block text-sm text-muted-foreground">{text}</span>
        </span>
        <span className="text-primary">Ändra</span>
      </Button>

      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (saving === null) setOpen(next);
        }}
      >
        <DialogContent className="max-w-sm border-border bg-card">
          <DialogHeader>
            <DialogTitle className="font-display">Hur gammal är {childName}?</DialogTitle>
            <DialogDescription>
              Varje ålder från 8 till 18 år har sin egen rörelseformel. Äldre barn behöver fler steg
              för samma skärmtid. Från 18 år, också 20+, gäller samma som för 18 år.
            </DialogDescription>
          </DialogHeader>
          <div role="radiogroup" aria-label="Ålder" className="grid grid-cols-4 gap-2">
            {childAgeChoices().map((choice) => {
              const selected = choice === ageChoiceFor(age);
              return (
                <button
                  key={choice}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={ageText(choice)}
                  disabled={saving !== null}
                  onClick={() => void choose(choice)}
                  className={cn(
                    "flex h-11 items-center justify-center rounded-full text-sm font-semibold tabular-nums transition duration-200 active:scale-[0.97] disabled:cursor-default",
                    selected ? "bg-primary text-primary-foreground" : "bg-muted text-foreground",
                  )}
                >
                  {saving === choice ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    ageLabel(choice)
                  )}
                </button>
              );
            })}
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </DialogContent>
      </Dialog>
    </li>
  );
}
