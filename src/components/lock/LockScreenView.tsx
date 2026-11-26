import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Clock, HandHeart, Hourglass, Lock, LockOpen, Moon, X } from "lucide-react";
import { SlideToUnlock } from "@/components/lock/SlideToUnlock";
import { TimeRequestChoices } from "@/components/TimeRequestChoices";
import { formatLockClock, formatLockDate, formatMinutes, type RequestChoice } from "@/lib/lock-screen";
import { cn } from "@/lib/utils";

export type LockScreenMode =
  /** Minutes can be unlocked now. */
  | { kind: "ready"; choices: { minutes: number; all: boolean }[]; selected: number; retry: boolean }
  /** Nothing left to unlock. */
  | { kind: "empty" }
  /** Downtime: locked until `until` ("07:00"). */
  | { kind: "downtime"; until: string | null }
  /** Downtime starts at `at`, too soon to unlock anything. */
  | { kind: "downtimeSoon"; at: string }
  /** Just unlocked; the screen slides away. */
  | { kind: "unlocked"; minutes: number }
  /** Balance not read yet. */
  | { kind: "loading" };

export interface LockScreenRequest {
  parentName: string | null;
  loading: boolean;
  /** Minutes of a request waiting for an answer. */
  pending: number | null;
  sending: boolean;
  send: (minutes: RequestChoice) => Promise<boolean>;
}

export interface LockScreenViewProps {
  now: Date;
  balance: number | null;
  mode: LockScreenMode;
  busy: boolean;
  error: string;
  onSelect: (minutes: number) => void;
  onUnlock: () => Promise<boolean>;
  request: LockScreenRequest;
  onOpenApp: () => void;
}

const glass = "bg-white/[0.08] ring-1 ring-inset ring-white/[0.14] backdrop-blur-xl";

/**
 * GameRun's lock screen, drawn like a phone's own: date and clock, the screen-time balance as a widget,
 * and at the bottom unlocking (slide), asking a parent for 5, 10 or 15 minutes, and "swipe up to open".
 * Purely presentational; LockScreen connects it to the app.
 */
export function LockScreenView({ now, balance, mode, busy, error, onSelect, onUnlock, request, onOpenApp }: LockScreenViewProps) {
  const [asking, setAsking] = useState(false);
  const unlocked = mode.kind === "unlocked";

  return (
    <div className="relative flex h-full w-full select-none flex-col overflow-hidden bg-[#03060d] text-white">
      <Wallpaper />

      <div className="relative flex flex-1 flex-col items-center px-6 pt-[calc(var(--safe-area-inset-top,env(safe-area-inset-top))+1.25rem)]">
        <motion.div
          key={unlocked ? "open" : "locked"}
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 420, damping: 22 }}
          className="flex h-8 items-center justify-center"
        >
          {unlocked
            ? <LockOpen className="h-[22px] w-[22px] text-white" aria-label="Upplåst" />
            : <Lock className="h-[22px] w-[22px] text-white/90" aria-label="Låst" />}
        </motion.div>

        <p className="mt-3 text-[17px] font-semibold tracking-[-0.01em] text-white/85">{formatLockDate(now)}</p>
        <p
          className="font-clock text-[clamp(5.5rem,27vw,7.25rem)] font-light leading-[0.95] tracking-[-0.045em] tabular-nums text-white"
          aria-label={`Klockan ${formatLockClock(now)}`}
        >
          {formatLockClock(now)}
        </p>

        <BalanceWidget balance={balance} mode={mode} />
      </div>

      <div className="relative mx-auto w-full max-w-md space-y-3 px-5 pb-[calc(var(--safe-area-inset-bottom,env(safe-area-inset-bottom))+0.25rem)]">
        <AnimatePresence mode="wait" initial={false}>
          {asking ? (
            <Panel key="ask">
              <RequestPanel request={request} onClose={() => setAsking(false)} />
            </Panel>
          ) : (
            <Panel key="unlock">
              <UnlockPanel mode={mode} busy={busy} error={error} onSelect={onSelect} onUnlock={onUnlock} />
              {!unlocked && <AskButton request={request} onAsk={() => setAsking(true)} prominent={mode.kind === "empty"} />}
            </Panel>
          )}
        </AnimatePresence>
        <HomeHandle onOpen={onOpenApp} disabled={unlocked} />
      </div>
    </div>
  );
}

function Wallpaper() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="lock-drift absolute -left-1/3 -top-1/4 h-[70%] w-[110%] rounded-full bg-[radial-gradient(closest-side,hsl(200_100%_50%/0.55),transparent)]" />
      <div className="lock-drift-slow absolute -right-1/3 top-[18%] h-[60%] w-[95%] rounded-full bg-[radial-gradient(closest-side,hsl(238_84%_62%/0.5),transparent)]" />
      <div className="lock-drift absolute -bottom-1/4 -left-1/4 h-[55%] w-[90%] rounded-full bg-[radial-gradient(closest-side,hsl(152_76%_45%/0.22),transparent)]" />
      <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgba(0,0,0,0.05),rgba(0,0,0,0)_35%,rgba(0,0,0,0.55))]" />
    </div>
  );
}

function BalanceWidget({ balance, mode }: { balance: number | null; mode: LockScreenMode }) {
  const note =
    mode.kind === "unlocked" ? `Upplåst i ${formatMinutes(mode.minutes)}`
    : mode.kind === "downtime" ? (mode.until ? `Skärmfri tid till ${mode.until}` : "Skärmfri tid pågår")
    : mode.kind === "downtimeSoon" ? `Skärmfri tid börjar ${mode.at}`
    : mode.kind === "empty" ? "Slut på tid just nu"
    : mode.kind === "loading" ? "Hämtar…"
    : balance !== null && balance >= 60 ? `${formatMinutes(balance)} att använda`
    : "Redo att använda";

  return (
    <section aria-label="Skärmtid" className={cn("mt-7 w-full max-w-sm rounded-[28px] px-5 py-4 text-left", glass)}>
      <p className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.12em] text-white/60">
        <Hourglass className="h-3.5 w-3.5" aria-hidden="true" />
        Skärmtid
      </p>
      <p className="mt-1.5 flex items-baseline gap-2">
        <span className="font-clock text-[3.5rem] font-semibold leading-none tracking-[-0.03em] tabular-nums">
          {balance === null ? "—" : balance}
        </span>
        <span className="text-xl font-semibold text-white/70">min</span>
      </p>
      <p className={cn("mt-1.5 text-[15px] font-medium", mode.kind === "unlocked" ? "text-reward" : "text-white/70")}>{note}</p>
    </section>
  );
}

function Panel({ children }: { children: ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 16 }}
      transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
      className="space-y-3"
    >
      {children}
    </motion.div>
  );
}

function UnlockPanel({ mode, busy, error, onSelect, onUnlock }: Pick<LockScreenViewProps, "mode" | "busy" | "error" | "onSelect" | "onUnlock">) {
  if (mode.kind === "unlocked") {
    return (
      <div role="status" className={cn("flex items-center gap-3 rounded-[28px] p-4", glass)}>
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-reward text-black">
          <Check className="h-6 w-6" strokeWidth={3} aria-hidden="true" />
        </span>
        <p className="text-[15px] font-semibold">Upplåst! Mycket nöje i {formatMinutes(mode.minutes)}.</p>
      </div>
    );
  }
  if (mode.kind === "loading") return null;
  if (mode.kind !== "ready") {
    const [title, text] =
      mode.kind === "empty" ? ["Slut på skärmtid", "Rör på dig eller lös uppgifter i GameRun för att tjäna mer."]
      : mode.kind === "downtime" ? ["Skärmfri tid", mode.until ? `Telefonen är låst till ${mode.until}.` : "Telefonen är låst just nu."]
      : ["Skärmfri tid snart", `Den börjar ${mode.at}. Du kan låsa upp igen efter den.`];
    return (
      <div className={cn("flex items-start gap-3 rounded-[28px] p-4", glass)}>
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10">
          {mode.kind === "empty" ? <Hourglass className="h-5 w-5" aria-hidden="true" /> : <Moon className="h-5 w-5" aria-hidden="true" />}
        </span>
        <div>
          <p className="text-[15px] font-semibold">{title}</p>
          <p className="text-sm text-white/65">{text}</p>
        </div>
      </div>
    );
  }

  return (
    <>
      {error && <p role="alert" className="rounded-2xl bg-red-500/20 px-4 py-2.5 text-center text-sm font-medium text-red-100">{error}</p>}
      {!mode.retry && mode.choices.length > 1 && (
        <div role="radiogroup" aria-label="Minuter att låsa upp" className="flex gap-2">
          {mode.choices.map(({ minutes, all }) => {
            const selected = minutes === mode.selected;
            return (
              <button
                key={minutes}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={all ? `All tid, ${minutes} minuter` : `${minutes} minuter`}
                disabled={busy}
                onClick={() => onSelect(minutes)}
                className={cn(
                  "h-11 flex-1 rounded-full text-[15px] font-semibold transition duration-200 active:scale-[0.97]",
                  selected ? "bg-white text-black" : cn("text-white", glass),
                )}
              >
                {all ? "Allt" : `${minutes} min`}
              </button>
            );
          })}
        </div>
      )}
      <SlideToUnlock
        label={mode.retry ? `Dra för att slutföra ${mode.selected} min` : `Dra för att låsa upp ${formatMinutes(mode.selected)}`}
        actionLabel={`Lås upp ${mode.selected} minuter`}
        busy={busy}
        onComplete={onUnlock}
      />
    </>
  );
}

function AskButton({ request, onAsk, prominent }: { request: LockScreenRequest; onAsk: () => void; prominent: boolean }) {
  if (request.pending !== null) {
    return (
      <p role="status" className={cn("flex h-12 items-center justify-center gap-2 rounded-full px-4 text-[15px] font-medium text-white/80", glass)}>
        <Clock className="h-4 w-4" aria-hidden="true" />
        Väntar på svar om {request.pending} min
      </p>
    );
  }
  return (
    <button
      type="button"
      onClick={onAsk}
      className={cn(
        "flex w-full items-center justify-center gap-2 rounded-full font-semibold transition active:scale-[0.98]",
        prominent ? "h-14 bg-white text-[16px] text-black" : cn("h-12 text-[15px] text-white", glass),
      )}
    >
      <HandHeart className="h-5 w-5" aria-hidden="true" />
      Be om mer tid
    </button>
  );
}

function RequestPanel({ request, onClose }: { request: LockScreenRequest; onClose: () => void }) {
  const [minutes, setMinutes] = useState<RequestChoice>(10);
  const [sent, setSent] = useState<RequestChoice | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(closeTimer.current), []);

  const submit = async () => {
    if (await request.send(minutes)) {
      setSent(minutes);
      closeTimer.current = setTimeout(onClose, 2200);
    }
  };

  if (sent !== null) {
    return (
      <div role="status" className={cn("rounded-[28px] p-5 text-center", glass)}>
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-white text-black">
          <Check className="h-6 w-6" strokeWidth={3} aria-hidden="true" />
        </span>
        <p className="mt-3 text-lg font-semibold">Skickat!</p>
        <p className="mt-1 text-sm text-white/70">
          {request.parentName ?? "Din förälder"} får din fråga om {sent} min. Du ser svaret här.
        </p>
      </div>
    );
  }

  return (
    <section aria-labelledby="lock-ask-title" className={cn("rounded-[28px] p-5", glass)}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="lock-ask-title" className="font-clock text-lg font-semibold">Be om mer tid</h2>
          <p className="mt-0.5 text-sm text-white/65">
            {request.parentName
              ? `Hur mycket extra tid? ${request.parentName} får frågan i sin app.`
              : request.loading ? "Hämtar din förälder…" : "Ditt konto är inte kopplat till en förälder än."}
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label="Stäng" className="-mr-1 -mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 active:scale-95">
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      {request.parentName || request.loading ? (
        <>
          <div className="mt-4">
            <TimeRequestChoices tone="glass" value={minutes} onChange={setMinutes} disabled={request.sending || !request.parentName} />
          </div>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={request.sending || !request.parentName}
            className="mt-4 flex h-14 w-full items-center justify-center rounded-full bg-white text-[16px] font-semibold text-black transition active:scale-[0.98] disabled:opacity-50"
          >
            {request.sending ? "Skickar…" : `Skicka – ${minutes} min`}
          </button>
        </>
      ) : (
        <p className="mt-3 rounded-2xl bg-white/[0.06] p-3 text-sm text-white/70">
          Be en förälder lägga till dig i sin GameRun-app. Sedan kan du be om tid här.
        </p>
      )}
    </section>
  );
}

/** "Svep uppåt för att öppna", like the bar at the bottom of a phone's lock screen. Tapping works too. */
function HomeHandle({ onOpen, disabled }: { onOpen: () => void; disabled: boolean }) {
  return (
    <motion.button
      type="button"
      onClick={onOpen}
      disabled={disabled}
      drag={disabled ? false : "y"}
      dragConstraints={{ top: 0, bottom: 0 }}
      dragElastic={{ top: 0.6, bottom: 0 }}
      onDragEnd={(_, info) => { if (info.offset.y < -40 || info.velocity.y < -300) onOpen(); }}
      className="flex w-full touch-none flex-col items-center gap-2.5 pb-2 pt-3 disabled:opacity-0"
      aria-label="Öppna GameRun"
    >
      <span className="text-[13px] font-medium text-white/60">Svep uppåt för att öppna GameRun</span>
      <span className="h-[5px] w-32 rounded-full bg-white/80" aria-hidden="true" />
    </motion.button>
  );
}
