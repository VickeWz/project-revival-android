import { Moon, Sun } from "lucide-react";
import { useTheme, type Theme } from "@/lib/theme";
import { cn } from "@/lib/utils";

const CHOICES: { value: Theme; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "Ljust", icon: Sun },
  { value: "dark", label: "Mörkt", icon: Moon },
];

/** Inställningar → Utseende: the white look or the earlier dark one, saved on this phone. */
export function ThemeChoice() {
  const [theme, setTheme] = useTheme();
  return (
    <section aria-labelledby="theme-heading" className="space-y-2.5">
      <h2 id="theme-heading" className="ml-1 text-xs font-extrabold uppercase tracking-wider text-muted-foreground">Utseende</h2>
      <div role="radiogroup" aria-labelledby="theme-heading" className="grid grid-cols-2 gap-1 rounded-2xl bg-muted p-1">
        {CHOICES.map(({ value, label, icon: Icon }) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={theme === value}
            onClick={() => setTheme(value)}
            className={cn(
              "flex min-h-12 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-colors",
              theme === value ? "bg-card text-foreground shadow-sm" : "text-muted-foreground",
            )}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
    </section>
  );
}
