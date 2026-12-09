import { REQUEST_CHOICES, type RequestChoice } from "@/lib/lock-screen";
import { cn } from "@/lib/utils";

interface TimeRequestChoicesProps {
  value: RequestChoice;
  onChange: (minutes: RequestChoice) => void;
  disabled?: boolean;
}

/** The three amounts a child can ask a parent for: 5, 10 or 15 minutes, as large tiles. */
export function TimeRequestChoices({ value, onChange, disabled = false }: TimeRequestChoicesProps) {
  return (
    <div role="radiogroup" aria-label="Extra tid att be om" className="grid grid-cols-3 gap-2.5">
      {REQUEST_CHOICES.map((minutes) => {
        const selected = value === minutes;
        return (
          <button
            key={minutes}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={`${minutes} minuter`}
            disabled={disabled}
            onClick={() => onChange(minutes)}
            className={cn(
              "flex h-20 flex-col items-center justify-center rounded-2xl transition duration-200 active:scale-[0.97] disabled:opacity-40",
              selected ? "bg-primary-gradient text-primary-foreground" : "bg-muted text-foreground",
            )}
          >
            <span className="font-display text-3xl font-bold leading-none tabular-nums">
              {minutes}
            </span>
            <span className="mt-1 text-xs font-semibold opacity-70">min</span>
          </button>
        );
      })}
    </div>
  );
}
