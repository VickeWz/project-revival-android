import { useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { supabase } from "@/integrations/supabase/client";
import { appRuleKind, toNativeAppRules, toNativeDowntimes, toNativeLimits, type LimitRow } from "@/lib/device-rules";
import { screenTimePlugin, type NativeLimitStatus, type ScreenTimeStatus } from "@/services/screenTime";

export interface LimitInfo {
  id: string;
  name: string;
  minutes: number;
  selectionCount: number;
  reached: boolean;
  /** Whole minutes used today (Android), 0 when unknown. */
  usedMinutes: number;
}

// Realtime pushes a parent's change at once; this poll is the fallback (and catches deletions).
const SYNC_INTERVAL_MS = 15_000;
let channelCount = 0;

/**
 * On the child's phone: keeps the parents' skärmfri tid and app limits in the Screen Time plugin, right
 * after a parent changes them (realtime), when GameRun comes to the front, and every 15 seconds. Rules are
 * only sent when they differ from what the phone last received, because restarting app limits resets
 * today's usage.
 *
 * Skärmfri tid (downtime_schedules) is when the lock applies: inside the times the apps are locked and the
 * child unlocks them with earned time; outside them, or when a parent turned it off, every app is open.
 * Android gets the times with setLockTimes and also syncs while GameRun is in the background (the lock
 * service keeps the app running); it needs only the lock service, usage access is for app limits.
 * The old downtime rules (a lock without unlocking) are not used any more and are cleared once. The iPhone
 * lock does not know the times yet and stays locked outside unlock windows, as before.
 */
export function useDeviceRules(profileId: string | undefined, status: ScreenTimeStatus | null, setStatus: (status: ScreenTimeStatus) => void) {
  const [rows, setRows] = useState<LimitRow[]>([]);
  const [syncError, setSyncError] = useState("");
  // When the parents' rules last reached the lock (ms), 0 before the first time.
  const [syncedAt, setSyncedAt] = useState(0);
  const statusRef = useRef(status);
  statusRef.current = status;
  const ready = Boolean(profileId && status?.lockMode && (status.authorized || status.accessibilityEnabled));

  useEffect(() => {
    if (!ready || !profileId) return;
    const android = Capacitor.getPlatform() === "android";
    let cancelled = false;
    let running = false;
    let again = false;
    const apply = (next: ScreenTimeStatus) => {
      if (!cancelled) { statusRef.current = next; setStatus(next); }
    };
    const sync = async (): Promise<void> => {
      if (document.visibilityState === "hidden" && !android) return;
      // A change that arrives during a sync is read right after it, never dropped.
      if (running) { again = true; return; }
      running = true;
      again = false;
      try {
        const [downtime, limits] = await Promise.all([
          supabase.from("downtime_schedules").select("start_time, end_time, days_enabled, is_enabled").eq("child_id", profileId),
          // "*" also reads app_packages (apps a parent picked) once the database has that column.
          supabase.from("app_limits").select("*").eq("child_id", profileId),
        ]);
        if (downtime.error) throw downtime.error;
        if (cancelled) return;

        if ((statusRef.current?.downtimeJson ?? "") !== "[]") apply(await screenTimePlugin.setDowntime({ json: "[]" }));
        if (android) {
          const lockJson = JSON.stringify(toNativeDowntimes(downtime.data ?? []));
          if (lockJson !== (statusRef.current?.lockTimesJson ?? "")) apply(await screenTimePlugin.setLockTimes({ json: lockJson }));
        }
        // A failed app-limit read must not prevent turning skärmfri tid off or on.
        if (limits.error) throw limits.error;
        const appRows = (limits.data ?? []) as LimitRow[];
        const limitRows = appRows.filter((row) => appRuleKind(row) === "limit");
        setRows(limitRows);
        // "Alltid öppna" and "Aldrig öppna" (Android): need only the lock service.
        if (android) {
          const rulesJson = JSON.stringify(toNativeAppRules(appRows));
          if (rulesJson !== (statusRef.current?.appRulesJson ?? "")) apply(await screenTimePlugin.setAppRules({ json: rulesJson }));
        }
        const limitsJson = JSON.stringify(toNativeLimits(limitRows));
        // App limits need usage access (Android's second switch); skärmfri tid does not.
        if (statusRef.current?.authorized && limitsJson !== (statusRef.current?.limitsJson ?? "")) {
          apply(await screenTimePlugin.setLimits({ json: limitsJson }));
        }
        if (!cancelled) { setSyncError(""); setSyncedAt(Date.now()); }
      } catch (error) {
        console.error("Kunde inte synka skärmfri tid och appgränser:", error);
        if (!cancelled) setSyncError("Skärmfri tid och appgränser kunde inte uppdateras på telefonen.");
      } finally {
        running = false;
        if (again && !cancelled) void sync();
      }
    };
    const onEvent = () => void sync();
    void sync();
    const timer = setInterval(onEvent, SYNC_INTERVAL_MS);
    window.addEventListener("focus", onEvent);
    document.addEventListener("visibilitychange", onEvent);
    // A parent turning skärmfri tid on or off, or changing a limit, reaches the phone at once.
    const channel = supabase
      .channel(`device-rules-${profileId}-${++channelCount}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "downtime_schedules", filter: `child_id=eq.${profileId}` }, onEvent)
      .on("postgres_changes", { event: "*", schema: "public", table: "app_limits", filter: `child_id=eq.${profileId}` }, onEvent)
      .subscribe();
    return () => {
      cancelled = true;
      clearInterval(timer);
      window.removeEventListener("focus", onEvent);
      document.removeEventListener("visibilitychange", onEvent);
      void supabase.removeChannel(channel);
    };
  }, [ready, profileId, setStatus]);

  const native = new Map<string, NativeLimitStatus>((status?.limits ?? []).map((limit): [string, NativeLimitStatus] => [limit.id, limit]));
  const limits: LimitInfo[] = rows
    .filter((row) => row.is_enabled)
    .map((row) => ({
      id: row.id,
      name: row.app_name,
      minutes: row.daily_limit_minutes,
      selectionCount: native.get(row.id)?.selectionCount ?? 0,
      reached: native.get(row.id)?.reached ?? false,
      usedMinutes: native.get(row.id)?.usedMinutes ?? 0,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "sv"));

  return { limits, syncError, syncedAt };
}
