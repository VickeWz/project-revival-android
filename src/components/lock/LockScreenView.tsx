import { useEffect, useRef, useState } from "react";
import { GameRunLogo } from "@/components/GameRunLogo";
import { AnimatePresence, motion } from "framer-motion";
import { Ban, Check, Clock, HandHeart, Home, Hourglass, Lock, Moon, Settings, type LucideIcon } from "lucide-react";
import { TimeRequestChoices } from "@/components/TimeRequestChoices";
import { formatMinutes, type LockMessage, type LockReason, type RequestChoice } from "@/lib/lock-screen";
import { cn } from "@/lib/utils";

export interface LockScreenRequest {
  parentName: string | null;
  loading: boolean;
  /** Minutes of a request waiting for an answer. */
  pending: number | null;
  sending: boolean;
  send: (minutes: RequestChoice) => Promise<boolean>;
}

export interface LockScreenViewProps {
  message: LockMessage;
  balance: number | null;
  request: LockScreenRequest;
  onGoToGameRun: () => void;
}

const ICONS: Record<LockReason, LucideIcon> = { locked: Lock, limit: Hourglass, downtime: Moon, blocked: Ban, settings: Settings };
const glass = "bg-white/[0.08] ring-1 ring-inset ring-white/[0.14] backdrop-blur-xl";
const safeTop = "pt-[calc(var(--safe-area-inset-top,env(safe-area-inset-top))+1rem)]";
const safeBottom = "pb-[calc(var(--safe-area-inset-bottom,env(safe-area-inset-bottom))+1.25rem)]";

/**
 * What the child sees when a locked app sends them to GameRun: which app is locked and why, the
 * screen time they have, and two choices: go to GameRun or ask a parent for more time (a bottom sheet
 * with 5, 10 or 15 minutes). Purely presentational; LockScreen connects it to the app.
 */
export function LockScreenView({ message, balance, request, onGoToGameRun }: LockScreenViewProps) {
  const [asking, setAsking] = useState(false);
  const Icon = ICONS[message.reason];

  return (
    <div className="dark relative flex h-full w-full select-none flex-col overflow-hidden bg-background text-white">
      <Wallpaper />

      <p className={cn("relative flex items-center justify-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-white/45", safeTop)}>
        <GameRunLogo variant="mark" label={null} className="h-4 w-4" />
        GameRun
      </p>

      <main className="relative flex flex-1 flex-col items-center justify-center px-8 text-center">
        <motion.div
          initial={{ scale: 0.85, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 300, damping: 22 }}
          className="relative"
        >
          <div aria-hidden="true" className="absolute inset-0 scale-[1.6] rounded-full bg-primary/25 blur-2xl" />
          <div className={cn("relative flex h-24 w-24 items-center justify-center rounded-[30px]", glass)}>
            <Icon className="h-11 w-11 text-primary" strokeWidth={1.75} aria-hidden="true" />
          </div>
        </motion.div>

        <h1 className="mt-8 font-display text-[1.75rem] font-bold leading-tight tracking-[-0.02em]">{message.title}</h1>
        <p className="mt-2 max-w-[20rem] text-[15px] leading-relaxed text-white/70">{message.text}</p>

        {balance !== null && (
          <p className={cn("mt-6 flex h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold", glass)}>
            <Hourglass className="h-4 w-4 text-primary" aria-hidden="true" />
            <span><span className="tabular-nums text-primary">{formatMinutes(balance)}</span> skärmtid kvar</span>
          </p>
        )}
      </main>

      <div className={cn("relative mx-auto w-full max-w-md space-y-3 px-5", safeBottom)}>
        <button
          type="button"
          onClick={onGoToGameRun}
          className="flex h-14 w-full items-center justify-center gap-2 rounded-full bg-primary text-base font-bold text-primary-foreground shadow-glow-primary transition active:scale-[0.98]"
        >
          <Home className="h-5 w-5" aria-hidden="true" />
          Gå till GameRun
        </button>
        {request.pending !== null ? (
          <p role="status" className={cn("flex h-14 items-center justify-center gap-2 rounded-full px-4 text-[15px] font-semibold text-white/80", glass)}>
            <Clock className="h-5 w-5" aria-hidden="true" />
            Väntar på svar om {request.pending} min
          </p>
        ) : (
          <button
            type="button"
            onClick={() => setAsking(true)}
            className={cn("flex h-14 w-full items-center justify-center gap-2 rounded-full text-base font-bold text-white transition active:scale-[0.98]", glass)}
          >
            <HandHeart className="h-5 w-5" aria-hidden="true" />
            Be om mer skärmtid
          </button>
        )}
      </div>

      <AnimatePresence>
        {asking && <RequestSheet key="sheet" request={request} onClose={() => setAsking(false)} />}
      </AnimatePresence>
    </div>
  );
}

function Wallpaper() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="lock-drift absolute -left-1/3 -top-1/4 h-[70%] w-[110%] rounded-full bg-[radial-gradient(closest-side,hsl(200_100%_50%/0.45),transparent)]" />
      <div className="lock-drift-slow absolute -right-1/3 top-[20%] h-[60%] w-[95%] rounded-full bg-[radial-gradient(closest-side,hsl(238_84%_62%/0.4),transparent)]" />
      <div className="lock-drift absolute -bottom-1/4 -left-1/4 h-[55%] w-[90%] rounded-full bg-[radial-gradient(closest-side,hsl(152_76%_45%/0.18),transparent)]" />
      <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgba(0,0,0,0.1),rgba(0,0,0,0)_35%,rgba(0,0,0,0.6))]" />
    </div>
  );
}

/** Android-style bottom sheet: pick 5, 10 or 15 minutes and send the request to the parent. */
function RequestSheet({ request, onClose }: { request: LockScreenRequest; onClose: () => void }) {
  const [minutes, setMinutes] = useState<RequestChoice>(10);
  const [sent, setSent] = useState<RequestChoice | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(closeTimer.current), []);
  const parent = request.parentName;

  const submit = async () => {
    if (await request.send(minutes)) {
      setSent(minutes);
      closeTimer.current = setTimeout(onClose, 2000);
    }
  };

  return (
    <>
      <motion.div
        aria-hidden="true"
        className="absolute inset-0 z-10 bg-black/60"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      />
      <motion.section
        role="dialog"
        aria-modal="true"
        aria-labelledby="lock-ask-title"
        className={cn("absolute inset-x-0 bottom-0 z-20 mx-auto max-w-lg rounded-t-[28px] bg-card px-5 pt-3 ring-1 ring-white/[0.06]", safeBottom)}
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ type: "spring", stiffness: 380, damping: 36 }}
        drag="y"
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.6 }}
        onDragEnd={(_, info) => { if (info.offset.y > 80 || info.velocity.y > 500) onClose(); }}
      >
        <div aria-hidden="true" className="mx-auto mb-5 h-1 w-9 rounded-full bg-white/25" />
        {sent !== null ? (
          <div role="status" className="pb-4 pt-2 text-center">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-reward text-reward-foreground">
              <Check className="h-7 w-7" strokeWidth={3} aria-hidden="true" />
            </span>
            <h2 id="lock-ask-title" className="mt-4 font-display text-xl font-bold">Skickat!</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {parent ?? "Din förälder"} får din fråga om {sent} min. Du ser svaret i GameRun.
            </p>
          </div>
        ) : (
          <>
            <h2 id="lock-ask-title" className="font-display text-xl font-bold">Be om mer skärmtid</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {parent
                ? `Hur mycket extra tid vill du ha? ${parent} får frågan i sin GameRun-app.`
                : request.loading ? "Hämtar din förälder…" : "Ditt konto är inte kopplat till en förälder än."}
            </p>
            {parent || request.loading ? (
              <>
                <div className="mt-5">
                  <TimeRequestChoices value={minutes} onChange={setMinutes} disabled={request.sending || !parent} />
                </div>
                <button
                  type="button"
                  onClick={() => void submit()}
                  disabled={request.sending || !parent}
                  className="mt-5 flex h-14 w-full items-center justify-center rounded-full bg-primary text-base font-bold text-primary-foreground transition active:scale-[0.98] disabled:opacity-50"
                >
                  {request.sending ? "Skickar…" : `Skicka förfrågan om ${minutes} min`}
                </button>
              </>
            ) : (
              <p className="mt-4 rounded-2xl bg-muted/60 p-4 text-sm text-muted-foreground">
                Be en förälder lägga till dig i sin GameRun-app. Sedan kan du be om tid här.
              </p>
            )}
            <button type="button" onClick={onClose} className="mt-2 flex h-12 w-full items-center justify-center text-sm font-semibold text-muted-foreground">
              Avbryt
            </button>
          </>
        )}
      </motion.section>
    </>
  );
}
