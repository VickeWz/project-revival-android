import { useState } from "react";
import { Check, Pin, Plus, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import {
  formatProgress,
  groupByPeriod,
  isDone,
  liveProgress,
  periodLabel,
  progressShare,
  type ChallengeProgress,
} from "@/lib/movement-challenges";
import { cn } from "@/lib/utils";

const NOT_READY = "Utmaningarna börjar räknas när databasen är uppdaterad.";

/**
 * Utmaningar on Tjäna → Rörelse: every challenge with its saved progress, and a pin button to show it
 * on the pass screen.
 */
export function ChallengeList({ challenges, ready, loading = false, pinned = [], onTogglePin }: {
  challenges: ChallengeProgress[];
  ready: boolean;
  loading?: boolean;
  pinned?: readonly string[];
  onTogglePin?: (id: string) => void;
}) {
  return (
    <section aria-labelledby="challenges-heading" className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="challenges-heading" className="flex items-center gap-2 font-display text-lg font-semibold">
          <Trophy className="h-4 w-4 text-reward" aria-hidden="true" />
          Utmaningar
        </h2>
        <p className="text-xs text-muted-foreground">Fäst dem du vill se under passet</p>
      </div>
      {!ready && !loading && challenges.length > 0 && <p className="text-xs text-muted-foreground">{NOT_READY}</p>}
      {loading ? (
        <p className="rounded-2xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">Hämtar utmaningar…</p>
      ) : challenges.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">Inga utmaningar just nu.</p>
      ) : (
        groupByPeriod(challenges).map((group) => (
          <div key={group.period} className="space-y-2">
            <h3 id={`challenges-${group.period}`} className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {group.label}
            </h3>
            <ul aria-labelledby={`challenges-${group.period}`} className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
              {group.challenges.map((challenge) => (
                <ChallengeRow
                  key={challenge.id}
                  challenge={challenge}
                  showPeriod={false}
                  pinned={pinned.includes(challenge.id)}
                  onTogglePin={onTogglePin}
                />
              ))}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}

/**
 * The pass screen shows only the pinned challenges, filling up live with the running pass's
 * GPS-confirmed meters. "Lägg till" opens a list of all challenges to pin more without leaving the
 * pass; a newly pinned one counts the meters of this pass at once.
 */
export function PassChallenges({ challenges, ready, loading = false, passMeters, pinned, onTogglePin }: {
  challenges: ChallengeProgress[];
  ready: boolean;
  loading?: boolean;
  /** GPS-confirmed meters of the running pass (not saved yet). */
  passMeters: number;
  pinned: readonly string[];
  onTogglePin: (id: string) => void;
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const shown = challenges.filter((challenge) => pinned.includes(challenge.id));

  return (
    <section aria-labelledby="pass-challenges-heading" className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 id="pass-challenges-heading" className="flex items-center gap-2 font-display text-lg font-semibold">
          <Trophy className="h-4 w-4 text-reward" aria-hidden="true" />
          Fästa utmaningar
        </h2>
        {shown.length > 0 && (
          <Button variant="ghost" size="sm" className="h-9 gap-1 px-2 text-primary" onClick={() => setPickerOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Lägg till
          </Button>
        )}
      </div>
      {!ready && !loading && challenges.length > 0 && <p className="text-xs text-muted-foreground">{NOT_READY}</p>}
      {loading ? (
        <p className="rounded-2xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">Hämtar utmaningar…</p>
      ) : shown.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-5 text-center">
          <p className="font-semibold">Inga fästa utmaningar</p>
          <p className="mt-1 text-sm text-muted-foreground">Fäst de utmaningar du vill följa medan du rör dig.</p>
          <Button variant="outline" className="mt-3 h-11 bg-card" disabled={challenges.length === 0} onClick={() => setPickerOpen(true)}>
            <Pin className="h-4 w-4" aria-hidden="true" />
            Fäst en utmaning
          </Button>
        </div>
      ) : (
        <ul aria-label="Fästa utmaningar" className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
          {shown.map((challenge) => (
            <ChallengeRow key={challenge.id} challenge={challenge} passMeters={passMeters} compact pinned onTogglePin={onTogglePin} />
          ))}
        </ul>
      )}

      <Drawer open={pickerOpen} onOpenChange={setPickerOpen}>
        <DrawerContent className="border-border bg-card">
          <div className="mx-auto w-full max-w-lg px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            <DrawerHeader className="px-0 text-left">
              <DrawerTitle className="font-display text-xl">Fäst utmaningar</DrawerTitle>
              <DrawerDescription>De fästa syns medan passet pågår. Passet fortsätter som vanligt.</DrawerDescription>
            </DrawerHeader>
            <ul aria-label="Alla utmaningar" className="max-h-[55vh] divide-y divide-border overflow-y-auto rounded-2xl border border-border bg-background">
              {challenges.map((challenge) => (
                <ChallengeRow
                  key={challenge.id}
                  challenge={challenge}
                  passMeters={passMeters}
                  compact
                  pinned={pinned.includes(challenge.id)}
                  onTogglePin={onTogglePin}
                />
              ))}
            </ul>
            <DrawerClose asChild>
              <Button className="mt-4 h-12 w-full">Klar</Button>
            </DrawerClose>
          </div>
        </DrawerContent>
      </Drawer>
    </section>
  );
}

function ChallengeRow({ challenge, passMeters = 0, compact = false, showPeriod = true, pinned, onTogglePin }: {
  challenge: ChallengeProgress;
  passMeters?: number;
  compact?: boolean;
  /** "I dag" or "Den här veckan" under the bar; off where a heading already says it. */
  showPeriod?: boolean;
  pinned: boolean;
  onTogglePin?: ((id: string) => void) | undefined;
}) {
  const saved = challenge.rewarded || isDone(challenge, challenge.progress);
  const progress = saved ? Math.max(challenge.progress, challenge.target) : liveProgress(challenge, passMeters);
  const doneNow = !saved && isDone(challenge, progress);
  const share = progressShare(challenge, progress);
  return (
    <li className={cn("px-4", compact ? "py-3" : "py-4", doneNow && "bg-reward/5")}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-semibold leading-tight">{challenge.title}</p>
          {!compact && <p className="mt-0.5 text-sm text-muted-foreground">{challenge.description}</p>}
        </div>
        <p
          className={cn(
            "flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold tabular-nums",
            saved || doneNow ? "bg-reward text-reward-foreground" : "bg-reward/15 text-reward",
          )}
        >
          {(saved || doneNow) && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
          {doneNow ? "Avklarad" : `+${challenge.rewardMinutes} min`}
        </p>
        {onTogglePin && (
          <button
            type="button"
            aria-pressed={pinned}
            aria-label={pinned ? `Lossa ${challenge.title} från passet` : `Fäst ${challenge.title} i passet`}
            onClick={() => onTogglePin(challenge.id)}
            className={cn(
              "-mr-2 -mt-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors",
              pinned ? "text-primary hover:bg-primary/10" : "text-muted-foreground hover:bg-muted",
            )}
          >
            <Pin className={cn("h-4 w-4", pinned && "fill-current")} aria-hidden="true" />
          </button>
        )}
      </div>
      <div
        className="mt-2.5 h-2 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-label={challenge.title}
        aria-valuemin={0}
        aria-valuemax={challenge.target}
        aria-valuenow={Math.min(progress, challenge.target)}
        aria-valuetext={formatProgress(challenge, progress)}
      >
        <div className="h-full rounded-full bg-reward transition-[width] duration-500" style={{ width: `${share * 100}%` }} />
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-3 text-xs text-muted-foreground">
        <span className="tabular-nums">
          {formatProgress(challenge, progress)}
          {!saved && !doneNow && <span className="ml-1.5">· {Math.floor(share * 100)} %</span>}
        </span>
        <span className={cn(doneNow || saved ? "font-semibold text-reward" : undefined)}>
          {saved ? "Klar" : doneNow ? `+${challenge.rewardMinutes} min när passet sparas` : showPeriod ? periodLabel(challenge) : null}
        </span>
      </div>
    </li>
  );
}
