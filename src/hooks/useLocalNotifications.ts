import { useEffect, useState } from "react";
import type { DailyClaim } from "@/lib/daily-screen-time";
import {
  getNotificationSettings, localDay, planNotifications, updateNotificationSettings, useNotificationSettings,
} from "@/lib/notifications";
import {
  clearNotifications, onNotificationsGranted, requestNotificationPermission, syncNotifications,
} from "@/services/localNotifications";
import type { ScreenTimeStatus } from "@/services/screenTime";

/**
 * The first time the child unlocks, GameRun asks once to be allowed to notify (so it can say when the
 * time is running out). After that only the switches under Inställningar → Notiser ask again.
 */
export async function askForNotificationsOnce(profileId: string | undefined): Promise<void> {
  if (!profileId || getNotificationSettings(profileId).asked) return;
  updateNotificationSettings(profileId, { asked: true });
  await requestNotificationPermission();
}

/**
 * Keeps the phone's scheduled notifications in step with the child's screen time: planned again when
 * an unlock starts or ends, when the next expiry changes, when a pass is finished, when a setting
 * changes and when GameRun comes back to the front. Without a child (signed out, a parent) nothing
 * stays scheduled. Mounted once, where the child's unlock and balance are read.
 */
export function useLocalNotifications(profileId: string | undefined, status: ScreenTimeStatus | null, budget: DailyClaim | null) {
  const { settings } = useNotificationSettings(profileId);
  // Bumped when GameRun comes back or notifications were just allowed: plan from the current time again.
  const [wake, setWake] = useState(0);

  useEffect(() => {
    const bump = () => {
      if (document.visibilityState === "visible") setWake((n) => n + 1);
    };
    document.addEventListener("visibilitychange", bump);
    const stop = onNotificationsGranted(() => setWake((n) => n + 1));
    return () => {
      document.removeEventListener("visibilitychange", bump);
      stop();
    };
  }, []);

  const unlockEndsAt = status?.expiresAt ?? 0;
  const lockEndsAt = status?.lockEndsAt ?? 0;
  const known = budget !== null;
  const expiryAt = budget?.nextExpiryAt ?? null;
  const expiryMinutes = budget?.nextExpiryMinutes ?? 0;

  useEffect(() => {
    if (!profileId) {
      void clearNotifications();
      return;
    }
    // Until the balance's expiry has been read (it needs the internet), keep what is scheduled.
    if (!known) return;
    const now = Date.now();
    void syncNotifications(planNotifications({
      now,
      unlockEndsAt,
      lockEndsAt,
      expiryAt,
      expiryMinutes,
      movedToday: settings.movedDay === localDay(now),
      prefs: settings,
    }));
  }, [profileId, known, unlockEndsAt, lockEndsAt, expiryAt, expiryMinutes, settings, wake]);
}
