import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { supabase } from "@/integrations/supabase/client";
import { notificationPermission, requestNotificationPermission } from "@/services/localNotifications";

/**
 * The running pass on the phone's lock screen: a Live Activity on iPhone (iOS 16.2+, needs the
 * GameRunPassWidget extension, see docs/iphone-live-activity.md) and the pass notification on Android.
 * The phone itself counts the minutes from its own steps and GPS with the child's formula, so the lock
 * screen keeps up while GameRun is in the background; the app only tells it about steps it should leave
 * out (faster than 25 km/h) and steps Hälsa or Health Connect found when the phone's own counter has none.
 * "Avsluta pass" on the lock screen opens GameRun, which then ends and saves the pass as usual.
 */
export interface PassLiveStart {
  sessionId: string;
  startedAt: number;
  /** The balance when the pass started, or null when unknown. */
  balance: number | null;
  stepsPerMinute: number;
  minutesPerKm: number;
}

/** "shown"; "off" when the child turned it off for GameRun; "unavailable" on the web or without the extension. */
export type PassLiveStatus = "shown" | "off" | "unavailable";

interface PassLivePlugin {
  startLive(options: PassLiveStart): Promise<{ status: PassLiveStatus }>;
  keepLive(options: { sessionId?: string }): Promise<void>;
  updateLive(options: { sessionId: string; steps?: number; fastSteps?: number; balance?: number }): Promise<void>;
  endLive(options: { sessionId: string; minutes?: number; balance?: number }): Promise<void>;
  addListener(event: "passEndRequested", callback: (data: { sessionId?: string }) => void): Promise<PluginListenerHandle>;
}

const plugin = registerPlugin<PassLivePlugin>("GameRunMotion");
const native = () => ["ios", "android"].includes(Capacitor.getPlatform()) && Capacitor.isPluginAvailable("GameRunMotion");

/**
 * Android 13 and later show the pass on the lock screen only when GameRun may post notifications, so a
 * pass asks for that the first time (`force`: ask again, after the child tapped "Tillåt notiser"). An
 * iPhone needs no permission for a Live Activity. Never throws.
 */
export async function preparePassLive(force = false): Promise<void> {
  if (!native() || Capacitor.getPlatform() !== "android") return;
  try {
    if (force || (await notificationPermission()) === "prompt") await requestNotificationPermission();
  } catch {
    // The pass runs either way.
  }
}

/** What to tell the child when the pass is not on the lock screen; null when it is (or on the web). */
export function passLiveHelp(status: PassLiveStatus, platform = Capacitor.getPlatform()): { text: string; allow: boolean } | null {
  if (status === "shown" || !["ios", "android"].includes(platform)) return null;
  if (status === "off") {
    return platform === "android"
      ? { text: "Tillåt notiser för GameRun så visas tiden, minuterna och Avsluta pass på låsskärmen. Går det inte: Inställningar → Appar → GameRun → Aviseringar.", allow: true }
      : { text: "Slå på Live-aktiviteter för GameRun i Inställningar → GameRun så visas passet på låsskärmen.", allow: false };
  }
  return platform === "android"
    ? { text: "Den här versionen av GameRun kan inte visa passet på låsskärmen. Installera den senaste versionen av appen.", allow: false }
    : { text: "Den här versionen av GameRun kan inte visa passet på låsskärmen. Det kräver iOS 16.2 eller senare och den senaste versionen av appen.", allow: false };
}

/** Shows the pass on the lock screen. Never throws: an app build without it just has no lock screen pass. */
export async function startPassLive(options: PassLiveStart): Promise<PassLiveStatus> {
  if (!native()) return "unavailable";
  try {
    const { status } = await plugin.startLive({
      ...options,
      balance: options.balance === null ? -1 : Math.max(0, Math.floor(options.balance)),
      stepsPerMinute: Math.max(1, Math.floor(options.stepsPerMinute)),
      minutesPerKm: Math.max(0, Math.floor(options.minutesPerKm)),
    });
    return status === "shown" || status === "off" ? status : "unavailable";
  } catch {
    return "unavailable";
  }
}

const whole = (value: number | undefined) =>
  value === undefined || !Number.isFinite(value) ? undefined : Math.max(0, Math.floor(value));

/**
 * The app's own step count (the phone keeps the higher of its own and this), the steps to leave out
 * (faster than 25 km/h) and the balance once read. Leave a value out to keep the one the phone has.
 */
export async function updatePassLive(
  sessionId: string,
  values: { steps?: number; fastSteps?: number; balance?: number },
): Promise<void> {
  if (!native()) return;
  const steps = whole(values.steps);
  const fastSteps = whole(values.fastSteps);
  const balance = whole(values.balance);
  try {
    await plugin.updateLive({
      sessionId,
      ...(steps === undefined ? {} : { steps }),
      ...(fastSteps === undefined ? {} : { fastSteps }),
      ...(balance === undefined ? {} : { balance }),
    });
  } catch {
    // Older app build: the lock screen keeps the phone's own numbers.
  }
}

/**
 * Keeps only the running pass (or none) on the lock screen. The phone leaves a pass there when GameRun
 * is closed, since only "Avsluta pass" ends it; GameRun calls this when it starts, so a pass that is
 * no longer running does not stay behind. Never throws.
 */
export async function keepPassLive(sessionId: string | null): Promise<void> {
  if (!native()) return;
  try {
    await plugin.keepLive(sessionId ? { sessionId } : {});
  } catch {
    // Older app build: it ended every pass on the lock screen when it started.
  }
}

/** Saved: shows the result for a while. Without minutes (the pass was left unsaved) it goes at once. */
export async function endPassLive(sessionId: string, saved?: { minutes: number; balance: number }): Promise<void> {
  if (!native()) return;
  try {
    await plugin.endLive(saved ? { sessionId, minutes: saved.minutes, balance: saved.balance } : { sessionId });
  } catch {
    // Nothing on the lock screen to end.
  }
}

/** "Avsluta pass" was tapped on the lock screen. Returns a function that stops listening. */
export function onPassEndRequested(callback: (sessionId: string | undefined) => void): () => void {
  if (!native()) return () => {};
  let handle: PluginListenerHandle | undefined;
  let stopped = false;
  void plugin
    .addListener("passEndRequested", (data) => callback(typeof data?.sessionId === "string" ? data.sessionId : undefined))
    .then((found) => {
      if (stopped) void found.remove();
      else handle = found;
    })
    .catch(() => {});
  return () => {
    stopped = true;
    void handle?.remove();
  };
}

/** The child's balance now, for the lock screen ("Skärmtid 45 → 57 min"); null when it cannot be read. */
export async function loadBalance(profileId: string): Promise<number | null> {
  try {
    const { data, error } = await supabase
      .from("screen_time_balance")
      .select("minutes_remaining")
      .eq("user_id", profileId)
      .maybeSingle();
    if (error) return null;
    return typeof data?.minutes_remaining === "number" ? data.minutes_remaining : 0;
  } catch {
    return null;
  }
}
