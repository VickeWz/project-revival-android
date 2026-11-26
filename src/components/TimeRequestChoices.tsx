import { REQUEST_CHOICES, type RequestChoice } from "@/lib/lock-screen";
import { cn } from "@/lib/utils";

interface TimeRequestChoicesProps {
  value: RequestChoice;
  onChange: (minutes: RequestChoice) => void;
  disabled?: boolean;
  /** "glass" on the lock screen's wallpaper, "card" in the app. */
  tone?: "glass" | "card";
}

/** The three amounts a child can ask a parent for: 5, 10 or 15 minutes, as large tiles. */
export function TimeRequestChoices({ value, onChange, disabled = false, tone = "card" }: TimeRequestChoicesProps) {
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
              tone === "glass"
                ? selected
                  ? "bg-white text-black shadow-[0_10px_30px_-12px_rgba(255,255,255,0.6)]"
                  : "bg-white/10 text-white ring-1 ring-inset ring-white/15"
                : selected
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-foreground",
            )}
          >
            <span className={cn("text-3xl leading-none tabular-nums", tone === "glass" ? "font-clock font-semibold" : "font-display font-bold")}>
              {minutes}
            </span>
            <span className="mt-1 text-xs font-semibold opacity-70">min</span>
          </button>
        );
      })}
    </div>
  );
}
