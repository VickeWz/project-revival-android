import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { useDeviceRules, type LimitInfo } from "@/hooks/useDeviceRules";
import { askForNotificationsOnce, useLocalNotifications } from "@/hooks/useLocalNotifications";
import { supabase } from "@/integrations/supabase/client";
import { shareInstalledAppsOnce } from "@/lib/child-apps";
import { claimDailyScreenTimeOnce, type DailyClaim } from "@/lib/daily-screen-time";
import { minutesUntil } from "@/lib/device-rules";
import { phoneLocked } from "@/lib/lock-screen";
import { remainingSeconds } from "@/lib/screen-time";
import { useSecondTicker } from "@/hooks/useSecondTicker";
import {
  activateTime, currentSession, endScreenTimeSession, endWindow, screenTimeAvailable, screenTimePlugin, type ScreenTimeStatus,
} from "@/services/screenTime";

export const MAX_ACTIVATION = 180;

export interface ScreenTimeState {
  /** The screen-time plugin exists (GameRun app on iPhone or Android). */
  available: boolean;
  balance: number | null;
  status: ScreenTimeStatus | null;
  setStatus: (status: ScreenTimeStatus) => void;
  now: number;
  /** Seconds left of the running unlock window, 0 when the phone is locked. */
  active: number;
  /** Start of the next downtime in ms, 0 when there is none. */
  nextDowntime: number;
  untilDowntime: number;
  /** Most minutes that can be unlocked now (balance, 180 and the next downtime). */
  maxMinutes: number;
  /** Minutes of an unlock the server already reserved but the phone has not applied. */
  pendingMinutes: number | null;
  busy: boolean;
  error: string;
  limits: LimitInfo[];
  syncError: string;
  /** When the parents' rules last reached the lock (ms), 0 before the first time. */
  syncedAt: number;
  /** Runs a native or server call with busy/error handling; resolves true when it succeeded. */
  perform: (action: () => Promise<void>) => Promise<boolean>;
  /** Redeems minutes and unlocks the phone (retries a reserved unlock with its own minutes). */
  activate: (minutes: number) => Promise<boolean>;
  /** Ends the running unlock now: the phone locks at once and the unused minutes go back. */
  endUnlock: () => Promise<boolean>;
  /** Plugin calls that leave GameRun for the phone's Settings; the lock screen skips that return. */
  authorize: () => Promise<boolean>;
  openSettings: () => Promise<boolean>;
  lockScreenOpen: boolean;
  closeLockScreen: () => void;
  /** Today's max, what counts towards it, and when minutes next run out (from claim_daily_screen_time). */
  budget: DailyClaim | null;
}

const ScreenTimeContext = createContext<ScreenTimeState | null>(null);

/**
 * One copy of the child's screen-time state for the whole app: the balance, the phone's lock status,
 * unlocking, the parents' rules and when the lock screen shows. Hem's balance card and the lock
 * screen both read it, so they never disagree or poll twice.
 */
export function ScreenTimeProvider({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  const isChild = profile?.role === "child";
  const profileId = isChild ? profile?.id : undefined;
  const available = screenTimeAvailable();
  const [balance, setBalance] = useState<number | null>(null);
  const [status, setStatus] = useState<ScreenTimeStatus | null>(null);
  const [statusVersion, setStatusVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now());
  const [pendingMinutes, setPendingMinutes] = useState<number | null>(null);
  const [lockScreenOpen, setLockScreenOpen] = useState(false);
  const [budget, setBudget] = useState<DailyClaim | null>(null);
  const pending = useRef<{ id: string; minutes: number } | null>(null);
  const busyRef = useRef(false);
  const versionRef = useRef(0);
  // The lock screen decides on the first phone status read after this version (0: app start).
  const decideAfter = useRef<number | null>(0);
  // Until when a return to GameRun comes from Settings that GameRun itself opened (ms).
  const leavingUntil = useRef(0);
  // When GameRun was last hidden, and (after a return) the moment the Android lock must have acted since.
  const hiddenAt = useRef(0);
  const blockedSince = useRef<number | null>(null);

  const active = status ? remainingSeconds(status.expiresAt, now) : 0;
  // An unlock window may not reach into the next downtime (the server refuses it too).
  const nextDowntime = status?.nextDowntimeAt ?? 0;
  const untilDowntime = nextDowntime > 0 ? minutesUntil(nextDowntime, now) : Infinity;
  // After skärmfri tid ends every app is open anyway, so an unlock never needs to last longer than that.
  const lockEndsAt = status?.lockEndsAt ?? 0;
  const untilLockEnds = lockEndsAt > 0 ? Math.max(1, minutesUntil(lockEndsAt, now)) : Infinity;
  const maxMinutes = Math.min(MAX_ACTIVATION, balance ?? 0, untilDowntime, untilLockEnds);
  const { limits, syncError, syncedAt } = useDeviceRules(profileId, status, setStatus);
  // The countdown moves every second, computed from the absolute end time (the 3-second poll below
  // only reads the lock's status).
  useSecondTicker(status?.expiresAt ?? 0, setNow);
  // Notifications on the phone: before the unlock ends, before minutes run out, and a reminder to move.
  useLocalNotifications(profileId, status, budget);

  useEffect(() => {
    if (!profileId) return;
    let cancelled = false;
    let refreshing = false;
    const refresh = async () => {
      if (refreshing || document.visibilityState === "hidden") return;
      refreshing = true;
      try {
        // The phone's own status first: it is instant and decides whether the lock screen shows.
        const native = available ? await screenTimePlugin.status() : null;
        if (cancelled) return;
        if (native) {
          setStatus(native);
          versionRef.current += 1;
          setStatusVersion(versionRef.current);
          // Android: let linked parents pick this phone's apps for app limits (every 6 hours at most).
          if (native.platform === "android") void shareInstalledAppsOnce(profileId);
        }
        // Today's base time and the 48-hour expiry, at most once a minute (the database never gives twice).
        const daily = await claimDailyScreenTimeOnce(profileId);
        if (daily && !cancelled) {
          setBudget(daily);
          if (daily.expiredMinutes > 0) toast(`${daily.expiredMinutes} min oanvänd grundtid från i går har gått ut`);
          if (daily.expiredOldMinutes > 0) toast(`${daily.expiredOldMinutes} min skärmtid har gått ut`, { description: "Tid gäller i 48 timmar." });
          if (daily.grantedMinutes > 0) toast.success(`+${daily.grantedMinutes} min grundtid för i dag`);
        }
        const { data, error: balanceError } = await supabase.from("screen_time_balance")
          .select("minutes_remaining").eq("user_id", profileId).maybeSingle();
        if (balanceError) throw balanceError;
        if (!cancelled) setBalance(data?.minutes_remaining ?? 0);
        if (native) {
          const session = await currentSession(profileId);
          // An unlock the child ended early that the database has not heard about yet (offline): tell it
          // again, so the minutes come back and a new unlock is possible. Never offered as a retry.
          if (session && session.id === native.endedSessionId) {
            const ended = await endScreenTimeSession(session.id).catch(() => null);
            if (ended && !cancelled) setBalance(ended.balance);
          } else if (session && session.device_id === native.deviceId && session.id !== native.sessionId && !cancelled) {
            pending.current = { id: session.id, minutes: session.minutes };
            setPendingMinutes(session.minutes);
            setError("Tiden är reserverad men telefonen är inte upplåst än. Försök igen för att slutföra.");
          }
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Kunde inte läsa skärmtiden.");
      } finally { refreshing = false; }
    };
    // Coming back to GameRun while the phone is locked shows the lock screen. On Android only when the
    // lock itself sent the child here from a locked app (blockedAt), not after Health Connect, a permission
    // dialog or the home button; that kept covering Tjäna and the tasks.
    const onVisibility = () => {
      if (document.visibilityState !== "visible") {
        hiddenAt.current = Date.now();
        return;
      }
      if (busyRef.current || Date.now() < leavingUntil.current) leavingUntil.current = 0;
      else {
        decideAfter.current = versionRef.current;
        blockedSince.current = hiddenAt.current;
      }
      void refresh();
    };
    void refresh();
    const interval = setInterval(() => { setNow(Date.now()); void refresh(); }, 3000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelled = true;
      clearInterval(interval);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [profileId, available]);

  useEffect(() => {
    if (decideAfter.current === null || statusVersion <= decideAfter.current) return;
    decideAfter.current = null;
    const since = blockedSince.current;
    blockedSince.current = null;
    if (!phoneLocked(status)) return;
    if (status?.platform === "android" && since !== null && (status.blockedAt ?? 0) < since - 2000) return;
    setLockScreenOpen(true);
  }, [statusVersion, status]);

  // Downtime that starts while GameRun is in front (a parent turned it on, or its time began) shows
  // the lock screen at once, so the child sees that the phone is now locked.
  const downtimeBefore = useRef<boolean | null>(null);
  useEffect(() => {
    if (!status) return;
    const on = !!status.downtimeActive;
    const before = downtimeBefore.current;
    downtimeBefore.current = on;
    if (before === false && on && document.visibilityState === "visible" && phoneLocked(status)) setLockScreenOpen(true);
  }, [status]);

  // When an unlock ends while GameRun is in front (its time ran out, or the child ended it early),
  // the lock screen shows at once, the same way in both cases.
  const wasUnlocked = useRef(false);
  useEffect(() => {
    const unlocked = active > 0;
    if (wasUnlocked.current && !unlocked && document.visibilityState === "visible" && phoneLocked(status, now)) {
      setLockScreenOpen(true);
    }
    wasUnlocked.current = unlocked;
  }, [active, status, now]);

  // Close it when the phone is no longer locked, e.g. downtime ended and a paused unlock window runs again.
  useEffect(() => {
    if (lockScreenOpen && status && !phoneLocked(status)) setLockScreenOpen(false);
  }, [lockScreenOpen, status, active]);

  const perform = async (action: () => Promise<void>) => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true); setError("");
    try { await action(); return true; }
    catch (e) { setError(e instanceof Error ? e.message : "Kunde inte ändra skärmtiden."); return false; }
    finally { busyRef.current = false; setBusy(false); }
  };

  const activate = (minutes: number) => perform(async () => {
    const request = pending.current ?? { id: crypto.randomUUID(), minutes };
    pending.current = request;
    setPendingMinutes(request.minutes);
    const session = await activateTime(request.id, request.minutes);
    setBalance(session.balance_after);
    setStatus(await screenTimePlugin.status());
    pending.current = null;
    setPendingMinutes(null);
    setNow(Date.now());
    void askForNotificationsOnce(profileId);
  });

  const endUnlock = () => perform(async () => {
    const id = status?.sessionId;
    if (!id || !status || status.expiresAt <= Date.now()) return;
    // The phone first, so the apps lock at once; then the database gives back the unused minutes.
    setStatus(await endWindow(id));
    setNow(Date.now());
    try {
      const ended = await endScreenTimeSession(id);
      if (ended) {
        setBalance(ended.balance);
        toast.success("Skärmtiden är avslutad", {
          description: ended.refundedMinutes > 0 ? `${ended.refundedMinutes} min tillbaka till ditt saldo.` : undefined,
        });
      } else {
        toast("Skärmtiden är avslutad", { description: "Minuterna som var kvar kunde inte läggas tillbaka." });
      }
    } catch {
      // Locked already; the next refresh tells the database again (endedSessionId).
      toast("Skärmtiden är avslutad", { description: "Minuterna som var kvar kommer tillbaka när du har internet." });
    }
  });

  const leaveFor = (call: () => Promise<ScreenTimeStatus>) => perform(async () => {
    leavingUntil.current = Date.now() + 10 * 60_000;
    setStatus(await call());
  });

  const value: ScreenTimeState = {
    available,
    balance,
    status,
    setStatus,
    now,
    active,
    nextDowntime,
    untilDowntime,
    maxMinutes,
    pendingMinutes,
    busy,
    error,
    limits,
    syncError,
    syncedAt,
    perform,
    activate,
    endUnlock,
    authorize: () => leaveFor(() => screenTimePlugin.authorize()),
    openSettings: () => leaveFor(() => screenTimePlugin.openSettings()),
    lockScreenOpen: lockScreenOpen && isChild,
    closeLockScreen: () => setLockScreenOpen(false),
    budget,
  };

  return <ScreenTimeContext.Provider value={value}>{children}</ScreenTimeContext.Provider>;
}

export function useScreenTime(): ScreenTimeState {
  const value = useContext(ScreenTimeContext);
  if (!value) throw new Error("useScreenTime must be used inside ScreenTimeProvider");
  return value;
}
