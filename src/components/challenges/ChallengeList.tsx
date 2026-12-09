import { useState } from "react";
import { Check, ChevronDown, Gift, Loader2, Pin, Plus, Trophy } from "lucide-react";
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
  claimKey,
  claimTimeLeft,
  collapsedList,
  formatProgress,
  groupByPeriod,
  isDone,
  liveProgress,
  orderForList,
  periodLabel,
  progressShare,
  type ChallengeClaim,
  type ChallengeProgress,
} from "@/lib/movement-challenges";
import { cn } from "@/lib/utils";

const NOT_READY = "Utmaningarna börjar räknas när databasen är uppdaterad.";

type ClaimTarget = { id: string; periodStart: string };

/**
 * Utmaningar on Tjäna → Rörelse: the first few of today's and this week's challenges (the pinned ones
 * first, the latest on top, then the ones ready to claim, then the ones still to do), "Visa alla" for
 * the rest, a pin button that moves a challenge to the top here and shows it on the pass screen, and Hämta on a done challenge, which gives its minutes (Lovable prompt 13). Done
 * challenges from an earlier day or week that can still be claimed are listed above.
 */
export function ChallengeList({
  challenges, ready, loading = false, pinned = [], onTogglePin, claims = [], claimsReady = false, onClaim, claiming = null,
}: {
  challenges: ChallengeProgress[];
  ready: boolean;
  loading?: boolean;
  pinned?: readonly string[];
  onTogglePin?: (id: string) => void;
  /** Done challenges waiting for Hämta (movement_challenge_claims). */
  claims?: ChallengeClaim[];
  /** The database has Hämta (Lovable prompt 13); before it a pass gives the minutes at once. */
  claimsReady?: boolean;
  onClaim?: ((claim: ClaimTarget) => void) | undefined;
  /** claimKey of the claim being saved. */
  claiming?: string | null;
}) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const current = new Set(challenges.map((challenge) => claimKey(challenge)));
  const earlier = claims.filter((claim) => !current.has(claimKey(claim)));

  return (
    <section aria-labelledby="challenges-heading" className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="challenges-heading" className="flex items-center gap-2 font-display text-lg font-semibold">
          <Trophy className="h-4 w-4 text-primary" aria-hidden="true" />
          Utmaningar
        </h2>
        <p className="text-xs text-muted-foreground">Fästa visas överst och under passet</p>
      </div>
      {!ready && !loading && challenges.length > 0 && <p className="text-xs text-muted-foreground">{NOT_READY}</p>}
      {earlier.length > 0 && onClaim && (
        <div className="space-y-2">
          <h3 id="challenges-earlier" className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Att hämta</h3>
          <ul aria-labelledby="challenges-earlier" className="divide-y divide-border overflow-hidden rounded-2xl border border-reward/30 bg-card">
            {earlier.map((claim) => (
              <li key={claimKey(claim)} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold leading-tight">{claim.title}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {claim.period === "day" ? "Klarad en tidigare dag" : "Klarad förra veckan"} · {claimTimeLeft(claim.expiresAt)}
                  </p>
                </div>
                <ClaimButton minutes={claim.minutes} title={claim.title} busy={claiming === claimKey(claim)} disabled={claiming !== null} onClick={() => onClaim(claim)} />
              </li>
            ))}
          </ul>
        </div>
      )}
      {loading ? (
        <p className="rounded-2xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">Hämtar utmaningar…</p>
      ) : challenges.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">Inga utmaningar just nu.</p>
      ) : (
        groupByPeriod(challenges).map((group) => {
          const ordered = orderForList(group.challenges, pinned);
          const open = expanded[group.period] ?? false;
          const collapsed = collapsedList(ordered, pinned);
          const shown = open ? ordered : collapsed;
          const hidden = ordered.length - collapsed.length;
          return (
            <div key={group.period} className="space-y-2">
              <h3 id={`challenges-${group.period}`} className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {group.label}
              </h3>
              <ul id={`challenges-list-${group.period}`} aria-labelledby={`challenges-${group.period}`} className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
                {shown.map((challenge) => (
                  <ChallengeRow
                    key={challenge.id}
                    challenge={challenge}
                    showPeriod={false}
                    pinned={pinned.includes(challenge.id)}
                    onTogglePin={onTogglePin}
                    claimsReady={claimsReady}
                    onClaim={onClaim}
                    claiming={claiming}
                  />
                ))}
              </ul>
              {hidden > 0 && (
                <Button
                  variant="ghost"
                  aria-expanded={open}
                  aria-controls={`challenges-list-${group.period}`}
                  className="h-11 w-full gap-1.5 text-primary hover:bg-primary/10 hover:text-primary"
                  onClick={() => setExpanded((value) => ({ ...value, [group.period]: !open }))}
                >
                  {open ? "Visa färre" : `Visa alla ${ordered.length}`}
                  <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} aria-hidden="true" />
                </Button>
              )}
            </div>
          );
        })
      )}
    </section>
  );
}

function ClaimButton({ minutes, title, busy, disabled, onClick, className }: {
  minutes: number; title: string; busy: boolean; disabled: boolean; onClick: () => void; className?: string;
}) {
  return (
    <Button
      variant="reward"
      size="sm"
      className={cn("h-10 shrink-0 gap-1.5 rounded-full px-3.5 font-bold", className)}
      disabled={disabled}
      aria-label={`Hämta ${minutes} minuter för ${title}`}
      onClick={onClick}
    >
      {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Gift className="h-4 w-4" aria-hidden="true" />}
      Hämta {minutes} min
    </Button>
  );
}

/**
 * The pass screen shows only the pinned challenges, filling up live with the running pass's
 * GPS-confirmed meters. "Lägg till" opens a list of all challenges to pin more without leaving the
 * pass; a newly pinned one counts the meters of this pass at once.
 */
export function PassChallenges({ challenges, ready, loading = false, passMeters, pinned, onTogglePin, claimsReady = false }: {
  challenges: ChallengeProgress[];
  ready: boolean;
  /** The database has Hämta (Lovable prompt 13): done challenges show "Att hämta". */
  claimsReady?: boolean;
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
          <Trophy className="h-4 w-4 text-primary" aria-hidden="true" />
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
            <ChallengeRow key={challenge.id} challenge={challenge} passMeters={passMeters} compact pinned onTogglePin={onTogglePin} claimsReady={claimsReady} />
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
                  claimsReady={claimsReady}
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

function ChallengeRow({
  challenge, passMeters = 0, compact = false, showPeriod = true, pinned, onTogglePin, claimsReady = false, onClaim, claiming = null,
}: {
  challenge: ChallengeProgress;
  passMeters?: number;
  compact?: boolean;
  /** "I dag" or "Den här veckan" under the bar; off where a heading already says it. */
  showPeriod?: boolean;
  pinned: boolean;
  onTogglePin?: ((id: string) => void) | undefined;
  claimsReady?: boolean;
  onClaim?: ((claim: ClaimTarget) => void) | undefined;
  claiming?: string | null;
}) {
  const saved = challenge.rewarded || isDone(challenge, challenge.progress);
  const progress = saved ? Math.max(challenge.progress, challenge.target) : liveProgress(challenge, passMeters);
  const doneNow = !saved && isDone(challenge, progress);
  const share = progressShare(challenge, progress);
  const canClaim = claimsReady && challenge.claimable && Boolean(onClaim);
  const waiting = claimsReady && challenge.claimable && !onClaim;
  const expired = claimsReady && challenge.rewarded && !challenge.claimable && !challenge.claimed;
  const pill = doneNow ? "Avklarad"
    : waiting ? "Att hämta"
    : claimsReady && challenge.claimed ? "Hämtad"
    : expired ? "Gick ut"
    : `+${challenge.rewardMinutes} min`;
  const status = canClaim || waiting ? claimTimeLeft(challenge.claimExpiresAt)
    : expired ? "Tiden för att hämta gick ut"
    : saved ? (claimsReady && challenge.claimed ? `+${challenge.rewardMinutes} min hämtade` : "Klar")
    : doneNow ? (claimsReady ? `Hämta ${challenge.rewardMinutes} min när passet är sparat` : `+${challenge.rewardMinutes} min när passet sparas`)
    : showPeriod ? periodLabel(challenge) : null;
  return (
    <li className={cn("px-4", compact ? "py-3" : "py-4", (doneNow || canClaim) && "bg-reward/5")}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-semibold leading-tight">{challenge.title}</p>
          {!compact && <p className="mt-0.5 text-sm text-muted-foreground">{challenge.description}</p>}
        </div>
        {canClaim && onClaim ? (
          <ClaimButton
            className="-mt-1"
            minutes={challenge.rewardMinutes}
            title={challenge.title}
            busy={claiming === claimKey(challenge)}
            disabled={claiming !== null}
            onClick={() => onClaim(challenge)}
          />
        ) : (
          <p
            className={cn(
              "flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold tabular-nums",
              expired ? "bg-muted text-muted-foreground" : saved || doneNow ? "bg-reward text-reward-foreground" : "bg-reward/15 text-reward",
            )}
          >
            {(saved || doneNow) && !expired && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
            {pill}
          </p>
        )}
        {onTogglePin && (
          <button
            type="button"
            aria-pressed={pinned}
            aria-label={pinned ? `Lossa ${challenge.title}` : `Fäst ${challenge.title}`}
            onClick={() => onTogglePin(challenge.id)}
            className={cn(
              "-mr-2 -mt-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors",
              pinned ? "bg-secondary text-primary" : "text-muted-foreground hover:bg-muted",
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
        <div className="progress-fill h-full rounded-full transition-[width] duration-500" style={{ width: `${share * 100}%` }} />
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-3 text-xs text-muted-foreground">
        <span className="tabular-nums">
          {formatProgress(challenge, progress)}
          {!saved && !doneNow && <span className="ml-1.5">· {Math.floor(share * 100)} %</span>}
        </span>
        <span className={cn((doneNow || saved) && !expired ? "font-semibold text-reward" : undefined)}>{status}</span>
      </div>
    </li>
  );
}
