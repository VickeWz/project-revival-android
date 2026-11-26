import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { LockScreenView, type LockScreenMode } from "@/components/lock/LockScreenView";
import { useScreenTime } from "@/hooks/useScreenTime";
import { useTimeRequest } from "@/hooks/useTimeRequest";
import { formatClock } from "@/lib/device-rules";
import { defaultUnlock, unlockChoices } from "@/lib/lock-screen";

/**
 * The lock screen the child meets when GameRun opens while the phone is locked, including when the
 * lock sends them here from a locked app. Shown by ScreenTimeProvider; slides up when they unlock
 * or swipe up into the app.
 */
export function LockScreen() {
  const { lockScreenOpen } = useScreenTime();
  return (
    <AnimatePresence>
      {lockScreenOpen && (
        <motion.div
          key="lock-screen"
          role="dialog"
          aria-modal="true"
          aria-label="Låsskärm"
          className="fixed inset-0 z-[100]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: 0.2 } }}
          exit={{ y: "-100%", transition: { duration: 0.5, ease: [0.32, 0.72, 0, 1] } }}
        >
          <LockScreenContent />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function LockScreenContent() {
  const { balance, status, maxMinutes, untilDowntime, nextDowntime, pendingMinutes, busy, error, activate, closeLockScreen } = useScreenTime();
  const request = useTimeRequest();
  const [now, setNow] = useState(() => new Date());
  const [selected, setSelected] = useState<number | null>(null);
  const [unlockedFor, setUnlockedFor] = useState<number | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => { clearInterval(timer); clearTimeout(closeTimer.current); };
  }, []);

  const choices = unlockChoices(maxMinutes);
  const chosen = pendingMinutes
    ?? (selected !== null && choices.some((choice) => choice.minutes === selected) ? selected : defaultUnlock(maxMinutes));

  const mode: LockScreenMode =
    unlockedFor !== null ? { kind: "unlocked", minutes: unlockedFor }
    : status?.downtimeActive ? { kind: "downtime", until: status.downtimeEndsAt ? formatClock(status.downtimeEndsAt) : null }
    : pendingMinutes !== null ? { kind: "ready", choices, selected: pendingMinutes, retry: true }
    : balance === null ? { kind: "loading" }
    : maxMinutes >= 1 ? { kind: "ready", choices, selected: chosen, retry: false }
    : balance >= 1 && untilDowntime < 1 ? { kind: "downtimeSoon", at: formatClock(nextDowntime) }
    : { kind: "empty" };

  const unlock = async () => {
    const minutes = chosen;
    if (!(await activate(minutes))) return false;
    setUnlockedFor(minutes);
    closeTimer.current = setTimeout(closeLockScreen, 1200);
    return true;
  };

  return (
    <LockScreenView
      now={now}
      balance={balance}
      mode={mode}
      busy={busy}
      error={error}
      onSelect={setSelected}
      onUnlock={unlock}
      request={{
        parentName: request.parent?.name ?? null,
        loading: request.loading,
        pending: request.pending,
        sending: request.sending,
        send: request.send,
      }}
      onOpenApp={closeLockScreen}
    />
  );
}
