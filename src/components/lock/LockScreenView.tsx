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
const safeTop = "pt-[calc(var(--safe-area-inset-top,env(safe-area-inset-top))+1.25rem)]";
const safeBottom = "pb-[calc(var(--safe-area-inset-bottom,env(safe-area-inset-bottom))+1.25rem)]";

/**
 * What the child sees when a locked app sends them to GameRun: which app is locked and why, the
 * screen time they have, and two choices: go to GameRun or ask a parent for more time (a bottom sheet
 * with 5, 10 or 15 minutes). In the app's own white, navy and silver look (design canvas "Låst app").
 * Purely presentational; LockScreen connects it to the app.
 */
export function LockScreenView({ message, balance, request, onGoToGameRun }: LockScreenViewProps) {
  const [asking, setAsking] = useState(false);
  const Icon = ICONS[message.reason];
  // Time left only helps when it can be used: not for an app that is never open or a used-up limit.
  const showBalance = balance !== null && (message.reason === "locked" || message.reason === "downtime");

  return (
    <div className="relative flex h-full w-full select-none flex-col overflow-hidden bg-background text-foreground">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[45%] bg-[radial-gradient(120%_80%_at_50%_0%,hsl(214_45%_94%),transparent_70%)]" />

      <p className={cn("relative flex items-center justify-center gap-2 text-[13px] font-semibold text-muted-foreground", safeTop)}>
        <GameRunLogo label={null} className="h-5 w-5" />
        GameRun
      </p>

      <main className="relative flex flex-1 flex-col items-center justify-center px-8 text-center">
        <motion.div
          initial={{ scale: 0.85, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 300, damping: 22 }}
          className="icon-tile flex h-24 w-24 items-center justify-center rounded-[30px] shadow-[0_14px_30px_-18px_hsl(214_68%_14%/0.45)]"
        >
          <Icon className={cn("h-11 w-11", message.reason === "blocked" ? "text-destructive" : "text-primary")} strokeWidth={1.75} aria-hidden="true" />
        </motion.div>

        <h1 className="mt-7 font-display text-[1.75rem] font-bold leading-tight tracking-[-0.02em] text-primary">{message.title}</h1>
        <p className="mt-2.5 max-w-[20rem] text-[15px] leading-relaxed text-muted-foreground">{message.text}</p>

        {showBalance && (
          <section aria-label="Skärmtid kvar" className="card-metal mt-7 flex w-full max-w-sm items-center gap-3.5 rounded-[22px] px-4 py-3.5 text-left">
            <span aria-hidden="true" className="icon-tile flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
              <Hourglass className="h-5 w-5 text-primary" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-semibold text-muted-foreground">Skärmtid kvar</span>
              <span className="block font-display text-[1.6rem] font-bold leading-tight tabular-nums text-primary">{formatMinutes(balance)}</span>
            </span>
            <span className="shrink-0 text-right text-[13px] leading-snug text-muted-foreground">
              Lås upp
              <br />
              på Hem
            </span>
          </section>
        )}
      </main>

      <div className={cn("relative mx-auto w-full max-w-md space-y-2.5 px-5", safeBottom)}>
        <button
          type="button"
          onClick={onGoToGameRun}
          className="bg-primary-gradient flex h-14 w-full items-center justify-center gap-2 rounded-2xl text-base font-bold text-primary-foreground shadow-[0_10px_24px_-14px_hsl(214_68%_14%/0.8)] transition active:scale-[0.98]"
        >
          <Home className="h-5 w-5" aria-hidden="true" />
          Gå till GameRun
        </button>
        {request.pending !== null ? (
          <p role="status" className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-muted px-4 text-[15px] font-semibold text-muted-foreground">
            <Clock className="h-5 w-5" aria-hidden="true" />
            Väntar på svar om {request.pending} min
          </p>
        ) : (
          <button
            type="button"
            onClick={() => setAsking(true)}
            className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl border border-border bg-card text-base font-bold text-primary transition hover:bg-muted/60 active:scale-[0.98]"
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
        className="absolute inset-0 z-10 bg-primary/45"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      />
      <motion.section
        role="dialog"
        aria-modal="true"
        aria-labelledby="lock-ask-title"
        className={cn("absolute inset-x-0 bottom-0 z-20 mx-auto max-w-lg rounded-t-[28px] bg-card px-5 pt-3 shadow-[0_-12px_40px_-20px_hsl(214_68%_14%/0.5)]", safeBottom)}
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ type: "spring", stiffness: 380, damping: 36 }}
        drag="y"
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.6 }}
        onDragEnd={(_, info) => { if (info.offset.y > 80 || info.velocity.y > 500) onClose(); }}
      >
        <div aria-hidden="true" className="mx-auto mb-5 h-1 w-9 rounded-full bg-input" />
        {sent !== null ? (
          <div role="status" className="pb-4 pt-2 text-center">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-reward text-reward-foreground">
              <Check className="h-7 w-7" strokeWidth={3} aria-hidden="true" />
            </span>
            <h2 id="lock-ask-title" className="mt-4 font-display text-xl font-bold text-primary">Skickat!</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {parent ?? "Din förälder"} får din fråga om {sent} min. Du ser svaret i GameRun.
            </p>
          </div>
        ) : (
          <>
            <h2 id="lock-ask-title" className="font-display text-xl font-bold text-primary">Be om mer skärmtid</h2>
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
                  className="bg-primary-gradient mt-5 flex h-14 w-full items-center justify-center rounded-2xl text-base font-bold text-primary-foreground transition active:scale-[0.98] disabled:opacity-50"
                >
                  {request.sending ? "Skickar…" : `Skicka förfrågan om ${minutes} min`}
                </button>
              </>
            ) : (
              <p className="mt-4 rounded-2xl bg-muted p-4 text-sm text-muted-foreground">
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
