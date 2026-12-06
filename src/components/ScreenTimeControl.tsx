import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { AskParentTime } from '@/components/AskParentTime';
import { EndUnlockButton } from '@/components/EndUnlockButton';
import { LockSettingsDrawer } from '@/components/LockSettingsDrawer';
import { MinutePicker } from '@/components/MinutePicker';
import { Lock, LockKeyhole, LockOpen, Moon, ShieldCheck, Unlock, Loader2 } from 'lucide-react';
import { useScreenTime, MAX_ACTIVATION } from '@/hooks/useScreenTime';
import { formatClock, formatWhen } from '@/lib/device-rules';
import { dailyMaxReached, formatExpiry, type DailyClaim } from '@/lib/daily-screen-time';
import { isAndroid } from '@/lib/platform';
import { formatCountdown, lockModeOf } from '@/lib/screen-time';
import { screenTimePlugin } from '@/services/screenTime';
import { cn } from '@/lib/utils';

/**
 * The balance card on Hem: how much time you have, unlocking it on the phone (iPhone or Android),
 * and asking a parent for more. State and native calls live in useScreenTime (shared with the lock screen).
 */
export function ScreenTimeControl() {
  const {
    available, balance, status, setStatus, active, nextDowntime, untilDowntime, maxMinutes, pendingMinutes,
    busy, error, limits, syncError, syncedAt, perform, activate, endUnlock, authorize, openSettings, budget,
  } = useScreenTime();
  const [minutes, setMinutes] = useState(15);
  const android = isAndroid();
  const chosen = pendingMinutes ?? Math.max(1, Math.min(minutes, maxMinutes));
  const canActivate = pendingMinutes !== null || (Number.isInteger(chosen) && chosen >= 1 && chosen <= maxMinutes);
  const mode = status ? lockModeOf(status) : 'selected';
  const allowed = status?.allowedCount ?? 0;
  // Every change to the lock goes through the sheet, which asks for a parent's code first.
  const [settingsOpen, setSettingsOpen] = useState(false);
  const pickAllowed = () => void perform(async () => setStatus(await screenTimePlugin.selectAllowedApps()));
  const pickBlocked = () => void perform(async () => setStatus(await screenTimePlugin.selectApps()));

  return (
    <section aria-labelledby="balance-heading" className="relative overflow-hidden rounded-[28px] border border-border bg-card p-5">
      <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-24 hidden h-60 w-60 rounded-full bg-primary/15 blur-3xl dark:block" />
      <div className="relative space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="balance-heading" className="text-sm font-semibold text-muted-foreground">Din skärmtid</h2>
            <p className="mt-1 font-display text-[3.25rem] font-bold leading-none tabular-nums text-primary">
              {balance === null ? '—' : balance}
              <span className="ml-2 text-xl font-semibold text-muted-foreground">min</span>
            </p>
            <BudgetNote budget={budget} balance={balance} />
          </div>
          {available && status?.authorized && (
            <LockBadge state={status.downtimeActive ? 'downtime' : status.lockActive === false ? 'free' : active > 0 ? 'open' : 'locked'} />
          )}
        </div>

        {error && <p role="alert" className="text-sm text-destructive">{available ? error : 'Kunde inte läsa saldot.'}</p>}

        {!available ? (
          <p className="text-sm text-muted-foreground">Upplåsning av appar fungerar bara i GameRun-appen på telefonen.</p>
        ) : !status?.authorized ? (
          <div className="space-y-2">
            <Button variant="outline" className="h-12 w-full" disabled={busy} onClick={() => void authorize()}>
              <ShieldCheck className="h-4 w-4" />
              {android ? (status?.accessibilityEnabled ? 'Slå på användningsåtkomst' : 'Slå på skärmtidslåset') : 'Godkänn med förälder'}
            </Button>
            <p className="text-xs text-muted-foreground">
              {android
                ? `Steg ${status?.accessibilityEnabled ? 2 : 1} av 3. Gör det tillsammans med en förälder: GameRun öppnar rätt ställe i Inställningar.`
                : 'Första gången behöver en förälder godkänna Skärmtid på den här telefonen.'}
            </p>
          </div>
        ) : mode === 'all' && status.needsAllowedApps ? (
          <div className="space-y-2">
            <Button variant="outline" className="h-12 w-full" disabled={busy} onClick={() => setSettingsOpen(true)}>
              <ShieldCheck className="h-4 w-4" />Välj alltid tillåtna appar med förälder
            </Button>
            <p className="text-xs text-muted-foreground">
              Telefonen låses utom de appar ni väljer. GameRun måste vara med, annars kan du inte tjäna tid.
            </p>
          </div>
        ) : mode === 'selected' && status.selectionCount === 0 ? (
          <Button variant="outline" className="h-12 w-full" disabled={busy} onClick={() => setSettingsOpen(true)}>
            <LockKeyhole className="h-4 w-4" />Välj appar med förälder
          </Button>
        ) : status.lockActive === false && !status.downtimeActive ? (
          // Outside skärmfri tid, or a parent turned it off: nothing is locked, so there is nothing to unlock.
          <div role="status" className="rounded-2xl bg-reward/10 p-4 text-center">
            <p className="font-semibold">Alla appar är öppna</p>
            <p className="text-sm text-muted-foreground">
              {status.nextLockAt
                ? `Skärmfri tid börjar ${formatWhen(status.nextLockAt)}. Då låses apparna och du låser upp dem med din skärmtid.`
                : 'Skärmfri tid är av. Du sparar din skärmtid tills den behövs.'}
            </p>
          </div>
        ) : status.downtimeActive ? (
          <div role="status" className="rounded-2xl bg-muted/60 p-4 text-center">
            <p className="font-semibold">Skärmfri tid</p>
            <p className="text-sm text-muted-foreground">
              {status.downtimeEndsAt
                ? `Telefonen är låst till ${formatClock(status.downtimeEndsAt)}. ${active > 0 ? 'Tiden du låste upp fortsätter efter det, om den inte har gått ut.' : 'Du kan låsa upp igen efter det.'}`
                : 'Telefonen är låst just nu. Du kan låsa upp igen efter skärmfri tid.'}
            </p>
          </div>
        ) : active > 0 ? (
          <div className="rounded-2xl bg-reward/10 p-4 text-center">
            <p className="text-sm font-medium text-muted-foreground">Apparna är upplåsta</p>
            {/* role="timer": updates every second without being read aloud each time. */}
            <p role="timer" aria-label="Tid kvar" className="font-display text-4xl font-bold tabular-nums text-foreground">
              {formatCountdown(active)}
            </p>
            <p className="text-xs text-muted-foreground">kvar</p>
            <EndUnlockButton expiresAt={status.expiresAt} busy={busy} onEnd={() => void endUnlock()} />
          </div>
        ) : maxMinutes < 1 && pendingMinutes === null ? (
          <p className="rounded-2xl bg-muted/60 p-4 text-sm text-muted-foreground">
            {(balance ?? 0) >= 1 && untilDowntime < 1
              ? `Skärmfri tid börjar ${formatClock(nextDowntime)}. Du kan låsa upp igen efter den.`
              : 'Du har ingen tid att låsa upp just nu. Rör på dig eller lös uppgifter för att tjäna mer.'}
          </p>
        ) : (
          <div className="space-y-4">
            <MinutePicker
              label="Minuter att låsa upp"
              value={chosen}
              onChange={setMinutes}
              min={1}
              max={Math.max(1, maxMinutes)}
              disabled={busy || pendingMinutes !== null}
            />
            <Button size="lg" className="w-full" disabled={busy || !canActivate} onClick={() => void activate(chosen)}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Unlock className="h-4 w-4" />}
              {pendingMinutes !== null ? 'Försök igen' : `Lås upp ${chosen} min`}
            </Button>
            <p className="text-center text-xs text-muted-foreground">
              {mode === 'all'
                ? `Telefonen är låst utanför tiden, utom ${allowed} alltid ${allowed === 1 ? 'tillåten' : 'tillåtna'}.`
                : `${status.selectionCount} valda appar${android ? '' : ' och kategorier'} är spärrade utanför tiden.`}
              {untilDowntime <= MAX_ACTIVATION && ` Skärmfri tid börjar ${formatClock(nextDowntime)}.`}
              {!!status.lockEndsAt && ` Skärmfri tid pågår till ${formatClock(status.lockEndsAt)}, sedan är alla appar öppna.`}
            </p>
          </div>
        )}

        {/* Android's last step: until it is on, GameRun can be uninstalled. Older builds do not report it. */}
        {available && android && status?.authorized && status.uninstallProtected === false && (
          <div className="space-y-2 rounded-2xl border border-dashed border-border p-4">
            <Button variant="outline" className="h-12 w-full bg-card" disabled={busy} onClick={() => void authorize()}>
              <ShieldCheck className="h-4 w-4" />Skydda GameRun
            </Button>
            <p className="text-xs text-muted-foreground">
              Steg 3 av 3. Gör det tillsammans med en förälder: då kan GameRun inte tas bort från telefonen utan förälderns kod.
            </p>
          </div>
        )}

        {/* Today's app limits, so the child (and a parent testing) sees them count and lock. */}
        {available && status?.authorized && limits.length > 0 && (
          <ul aria-label="Appgränser i dag" className="space-y-1 rounded-2xl bg-muted/40 px-4 py-3 text-sm">
            {limits.map((limit) => (
              <li key={limit.id} className="flex items-center justify-between gap-3">
                <span className="min-w-0 truncate text-muted-foreground">{limit.name}</span>
                <span className={cn('shrink-0 tabular-nums', limit.reached ? 'font-semibold text-destructive' : 'text-foreground')}>
                  {limit.selectionCount === 0 ? 'Inga appar valda'
                    : limit.reached ? 'Slut för i dag'
                    : `${Math.min(limit.usedMinutes, limit.minutes)} av ${limit.minutes} min`}
                </span>
              </li>
            ))}
          </ul>
        )}

        {syncError && available && (status?.authorized || status?.accessibilityEnabled) && <p className="text-xs text-destructive">{syncError}</p>}
        {/* Shows that a parent's change has reached this phone: it updates within seconds. */}
        {!syncError && available && syncedAt > 0 && status?.lockActive !== undefined && (
          <p className="text-xs text-muted-foreground">
            Skärmfri tid: {status.lockActive
              ? (status.lockEndsAt ? `på till ${formatClock(status.lockEndsAt)}` : 'på')
              : 'av just nu'} · hämtad {formatClock(syncedAt)}
          </p>
        )}

        <div className="space-y-1 border-t border-border pt-3">
          <AskParentTime />
          {available && status?.authorized && active === 0 && status.lockMode && (
            <LockSettingsDrawer
              status={status}
              busy={busy}
              error={error}
              open={settingsOpen}
              onOpenChange={setSettingsOpen}
              onSetMode={(next) => void perform(async () => setStatus(await screenTimePlugin.setLockMode({ mode: next })))}
              onSelectAllowed={pickAllowed}
              onSelectBlocked={pickBlocked}
              limits={limits}
              onSelectLimit={(limit) => void perform(async () => setStatus(await screenTimePlugin.selectLimitApps({ limitId: limit.id, name: limit.name })))}
              onOpenSettings={android ? () => void openSettings() : undefined}
            />
          )}
        </div>
      </div>
    </section>
  );
}

/** When minutes next run out (they last 48 hours) and how far today's max has come. */
function BudgetNote({ budget, balance }: { budget: DailyClaim | null; balance: number | null }) {
  if (!budget) return null;
  const expiring = budget.nextExpiryAt !== null && budget.nextExpiryMinutes > 0 && (balance ?? 0) > 0;
  const max = budget.maxDailyMinutes;
  if (!expiring && max === null) return null;
  return (
    <div className="mt-2 space-y-0.5 text-sm">
      {expiring && (
        <p className="text-muted-foreground">
          {Math.min(budget.nextExpiryMinutes, balance ?? 0)} min går ut {formatExpiry(budget.nextExpiryAt!)}
        </p>
      )}
      {max !== null && (
        dailyMaxReached(budget)
          ? <p className="font-semibold text-foreground">Dagens max ({max} min) är nått. Ny tid sparas från i morgon.</p>
          : <p className="text-muted-foreground">Dagens max: {budget.receivedToday} av {max} min</p>
      )}
    </div>
  );
}

const BADGES = {
  locked: { icon: Lock, label: 'Låst', className: 'bg-muted text-muted-foreground' },
  open: { icon: LockOpen, label: 'Upplåst', className: 'bg-reward/15 text-reward' },
  free: { icon: LockOpen, label: 'Öppet', className: 'bg-reward/15 text-reward' },
  downtime: { icon: Moon, label: 'Skärmfri tid', className: 'bg-muted text-muted-foreground' },
} as const;

function LockBadge({ state }: { state: keyof typeof BADGES }) {
  const { icon: Icon, label, className } = BADGES[state];
  return (
    <span className={cn('flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-semibold', className)}>
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {label}
    </span>
  );
}
