import { useEffect } from "react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { endScreenTimeSession, endWindow, screenTimeAvailable, screenTimePlugin } from "@/services/screenTime";
import { endUnlockLive, onUnlockEnded, onUnlockEndRequested, startUnlockLive } from "@/services/unlockLive";

/**
 * "Avsluta och lås" on the lock screen, wherever the child is in GameRun. iPhone: the link opened GameRun,
 * so the unlock ends here as with the button on Hem (the phone first, then the database). Android: the
 * phone has already locked; the database is told so the unused minutes come back now. Hem's poll shows the
 * new balance; if the database cannot be reached, the next refresh tells it again (endedSessionId).
 * It also puts a running unlock back on an iPhone's lock screen when GameRun opens (after a restart the
 * phone keeps the unlock, but not always its Live Activity); on Android the phone does that by itself.
 */
export function UnlockLiveBridge() {
  const { profile } = useAuth();
  const child = profile?.role === "child";

  useEffect(() => {
    if (!child || !screenTimeAvailable()) return;
    const refund = async (id: string) => {
      try {
        const ended = await endScreenTimeSession(id);
        toast.success("Skärmtiden är avslutad", {
          description: ended && ended.refundedMinutes > 0 ? `${ended.refundedMinutes} min tillbaka till ditt saldo.` : "Apparna är låsta.",
        });
      } catch {
        toast("Skärmtiden är avslutad", { description: "Minuterna som var kvar kommer tillbaka när du har internet." });
      }
    };
    const stopRequested = onUnlockEndRequested((id) => {
      void (async () => {
        let status: Awaited<ReturnType<typeof screenTimePlugin.status>> | null = null;
        try {
          status = await screenTimePlugin.status();
        } catch {
          status = null;
        }
        const running = status && status.sessionId && status.expiresAt > Date.now() ? status.sessionId : null;
        if (!running || (id && id !== running)) {
          await endUnlockLive(id);
          return;
        }
        try {
          await endWindow(running);
        } catch {
          // The phone could not end it: the countdown on Hem still runs, and the button there tries again.
          return;
        }
        await endUnlockLive(running);
        await refund(running);
      })();
    });
    const stopEnded = onUnlockEnded((id) => {
      if (id) void refund(id);
    });
    const restore = () => {
      if (document.visibilityState === "hidden") return;
      void (async () => {
        let status: Awaited<ReturnType<typeof screenTimePlugin.status>> | null = null;
        try {
          status = await screenTimePlugin.status();
        } catch {
          return;
        }
        if (!status?.sessionId || status.expiresAt <= Date.now()) return;
        await startUnlockLive({
          sessionId: status.sessionId,
          startedAt: Date.now(),
          expiresAt: status.expiresAt,
          minutes: Math.ceil((status.expiresAt - Date.now()) / 60_000),
          balance: -1,
        });
      })();
    };
    restore();
    document.addEventListener("visibilitychange", restore);
    return () => {
      stopRequested();
      stopEnded();
      document.removeEventListener("visibilitychange", restore);
    };
  }, [child]);

  return null;
}
