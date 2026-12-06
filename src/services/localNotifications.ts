import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import { ALL_NOTIFICATION_IDS, type PlannedNotification } from "@/lib/notifications";

export type NotificationPermission = "granted" | "denied" | "prompt" | "unavailable";

/** Local notifications exist only in the GameRun app on the phone, not on the web. */
export const notificationsAvailable = () => Capacitor.isNativePlatform();

export async function notificationPermission(): Promise<NotificationPermission> {
  if (!notificationsAvailable()) return "unavailable";
  try {
    const { display } = await LocalNotifications.checkPermissions();
    return display === "granted" ? "granted" : display === "denied" ? "denied" : "prompt";
  } catch {
    return "unavailable";
  }
}

const grantedListeners = new Set<() => void>();

/** Called when the child allows notifications in GameRun, so the plan can be scheduled at once. */
export function onNotificationsGranted(listener: () => void): () => void {
  grantedListeners.add(listener);
  return () => {
    grantedListeners.delete(listener);
  };
}

/** Asks the phone (once; after a no the child turns them on in the phone's settings). */
export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (!notificationsAvailable()) return "unavailable";
  try {
    const { display } = await LocalNotifications.requestPermissions();
    if (display === "granted") for (const listener of grantedListeners) listener();
    return display === "granted" ? "granted" : display === "denied" ? "denied" : "prompt";
  } catch {
    return "unavailable";
  }
}

// What the phone has scheduled, as planned the last time, so a poll every few seconds asks the
// phone nothing when the plan is the same. Calls run one at a time, in order.
let scheduled: string | null = null;
let queue: Promise<void> = Promise.resolve();

function run(task: () => Promise<void>): Promise<void> {
  queue = queue.then(task).catch(() => {
    // Not scheduled now; the next plan tries again.
    scheduled = null;
  });
  return queue;
}

/** Makes GameRun's scheduled notifications on the phone exactly `plan` (only when permission is granted). */
export function syncNotifications(plan: readonly PlannedNotification[]): Promise<void> {
  if (!notificationsAvailable()) return Promise.resolve();
  const key = JSON.stringify(plan);
  return run(async () => {
    if (key === scheduled) return;
    const { display } = await LocalNotifications.checkPermissions();
    if (display !== "granted") return;
    await LocalNotifications.cancel({ notifications: ALL_NOTIFICATION_IDS.map((id) => ({ id })) });
    if (plan.length > 0) {
      await LocalNotifications.schedule({
        notifications: plan.map((n) => ({ id: n.id, title: n.title, body: n.body, schedule: { at: new Date(n.at), allowWhileIdle: true } })),
      });
    }
    scheduled = key;
  });
}

/** Removes everything GameRun scheduled (sign-out, or another account on the phone). */
export function clearNotifications(): Promise<void> {
  if (!notificationsAvailable()) return Promise.resolve();
  return run(async () => {
    if (scheduled === "[]") return;
    await LocalNotifications.cancel({ notifications: ALL_NOTIFICATION_IDS.map((id) => ({ id })) });
    scheduled = "[]";
  });
}
