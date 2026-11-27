import { Component, useEffect, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { LockScreenView } from "@/components/lock/LockScreenView";
import { useScreenTime } from "@/hooks/useScreenTime";
import { useTimeRequest } from "@/hooks/useTimeRequest";
import { formatClock } from "@/lib/device-rules";
import { lockMessage, recentlyBlocked, type LockReason } from "@/lib/lock-screen";
import { reportLovableError } from "@/lib/lovable-error-reporting";
import { useNavigate } from "@/lib/router-compat";

/**
 * The screen the child meets when GameRun opens while the phone is locked, including when the lock
 * sends them here from a locked app. Shown by ScreenTimeProvider over any child screen; "Gå till GameRun"
 * opens Hem and slides it away.
 */
export function LockScreen() {
  const { lockScreenOpen, closeLockScreen } = useScreenTime();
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
          exit={{ y: "-100%", transition: { duration: 0.45, ease: [0.32, 0.72, 0, 1] } }}
        >
          <LockScreenBoundary onError={closeLockScreen}>
            <LockScreenContent />
          </LockScreenBoundary>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function LockScreenContent() {
  const { balance, status, closeLockScreen } = useScreenTime();
  const request = useTimeRequest();
  const navigate = useNavigate();
  const [blocked, setBlocked] = useState<{ app: string; reason: LockReason } | null>(null);

  // Name the app the lock just sent the child away from. Kept while the screen stays open,
  // and replaced when the child tries another locked app.
  useEffect(() => {
    const recent = recentlyBlocked(status);
    if (recent) setBlocked(recent);
  }, [status?.blockedAt, status?.blockedApp]); // eslint-disable-line react-hooks/exhaustive-deps

  const message = lockMessage({
    app: blocked?.app ?? null,
    reason: blocked?.reason ?? null,
    balance,
    downtime: !!status?.downtimeActive,
    downtimeUntil: status?.downtimeActive && status.downtimeEndsAt ? formatClock(status.downtimeEndsAt) : null,
  });

  return (
    <LockScreenView
      message={message}
      balance={balance}
      request={{
        parentName: request.parent?.name ?? null,
        loading: request.loading,
        pending: request.pending,
        sending: request.sending,
        send: request.send,
      }}
      onGoToGameRun={() => {
        navigate("/child");
        closeLockScreen();
      }}
    />
  );
}

/** If the lock screen itself fails, close it and keep the rest of GameRun working. */
class LockScreenBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: unknown) {
    console.error("Låsskärmen kunde inte visas:", error);
    reportLovableError(error, { boundary: "lock_screen" });
    this.props.onError();
  }

  override render() {
    return this.state.failed ? null : this.props.children;
  }
}
