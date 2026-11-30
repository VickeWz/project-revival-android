import { Check, Trophy } from "lucide-react";
import {
  formatProgress,
  isDone,
  liveProgress,
  periodLabel,
  progressShare,
  type ChallengeProgress,
} from "@/lib/movement-challenges";
import { cn } from "@/lib/utils";

/**
 * Utmaningar under Rörelse. On Tjäna it shows saved progress; during a pass (compact) it adds the
 * running pass's GPS-confirmed meters, so the child sees a challenge fill up while moving.
 */
export function ChallengeList({ challenges, ready, loading = false, passMeters = 0, compact = false }: {
  challenges: ChallengeProgress[];
  ready: boolean;
  loading?: boolean;
  /** GPS-confirmed meters of the running pass (not saved yet). */
  passMeters?: number;
  compact?: boolean;
}) {
  return (
    <section aria-labelledby="challenges-heading" className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="challenges-heading" className="flex items-center gap-2 font-display text-lg font-semibold">
          <Trophy className="h-4 w-4 text-reward" aria-hidden="true" />
          Utmaningar
        </h2>
        <p className="text-xs text-muted-foreground">Räknas med GPS under pass</p>
      </div>
      {!ready && !loading && challenges.length > 0 && (
        <p className="text-xs text-muted-foreground">Utmaningarna börjar räknas när databasen är uppdaterad.</p>
      )}
      {loading ? (
        <p className="rounded-2xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">Hämtar utmaningar…</p>
      ) : challenges.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">Inga utmaningar just nu.</p>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
          {challenges.map((challenge) => (
            <ChallengeRow key={challenge.id} challenge={challenge} passMeters={passMeters} compact={compact} />
          ))}
        </ul>
      )}
    </section>
  );
}

function ChallengeRow({ challenge, passMeters, compact }: { challenge: ChallengeProgress; passMeters: number; compact: boolean }) {
  const saved = challenge.rewarded || isDone(challenge, challenge.progress);
  const progress = saved ? Math.max(challenge.progress, challenge.target) : liveProgress(challenge, passMeters);
  const doneNow = !saved && isDone(challenge, progress);
  const share = progressShare(challenge, progress);
  return (
    <li className={cn("px-4", compact ? "py-3" : "py-4")}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold leading-tight">{challenge.title}</p>
          {!compact && <p className="mt-0.5 text-sm text-muted-foreground">{challenge.description}</p>}
        </div>
        <p
          className={cn(
            "flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold tabular-nums",
            saved ? "bg-reward text-reward-foreground" : "bg-reward/15 text-reward",
          )}
        >
          {saved && <Check className="h-3.5 w-3.5" aria-hidden="true" />}+{challenge.rewardMinutes} min
        </p>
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
        <span className="tabular-nums">{formatProgress(challenge, progress)}</span>
        <span className={cn(doneNow || saved ? "font-semibold text-reward" : undefined)}>
          {saved ? "Klar" : doneNow ? "Klar när passet sparas" : periodLabel(challenge)}
        </span>
      </div>
    </li>
  );
}
