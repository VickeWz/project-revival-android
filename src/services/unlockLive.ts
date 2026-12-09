import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";

/**
 * Unlocked screen time on the phone's lock screen, as its own live activity: the time left counting
 * down, when the apps lock, a bar that empties, the balance and "Avsluta och lås".
 *
 * Android: the GameRunScreenTime plugin shows it by itself when an unlock starts (`UnlockLive.java`, a
 * Live Update on Android 16), and "Avsluta och lås" ends the unlock there without opening GameRun; the
 * app hears of it through "unlockEnded" and gives back the unused minutes.
 * iPhone: a Live Activity (iOS 16.2+, the GameRunPassWidget extension) that the app starts and ends here;
 * "Avsluta och lås" opens GameRun, which ends the unlock ("unlockEndRequested").
 */
export interface UnlockLiveStart {
  sessionId: string;
  startedAt: number;
  expiresAt: number;
  minutes: number;
  /** The balance after the unlock, or -1 when unknown. */
  balance: number;
}

interface MotionLive {
  startUnlockLive(options: UnlockLiveStart): Promise<{ status: string }>;
  endUnlockLive(options: { sessionId?: string }): Promise<void>;
  addListener(event: "unlockEndRequested", callback: (data: { sessionId?: string }) => void): Promise<PluginListenerHandle>;
}

interface ScreenTimeLive {
  addListener(event: "unlockEnded", callback: (data: { sessionId?: string }) => void): Promise<PluginListenerHandle>;
}

const motion = registerPlugin<MotionLive>("GameRunMotion");
const screenTime = registerPlugin<ScreenTimeLive>("GameRunScreenTime");
const on = (platform: "ios" | "android", plugin: string) =>
  Capacitor.getPlatform() === platform && Capacitor.isPluginAvailable(plugin);

/** iPhone: shows (or keeps) the unlock on the lock screen. Never throws. */
export async function startUnlockLive(options: UnlockLiveStart): Promise<string> {
  if (!on("ios", "GameRunMotion")) return "unavailable";
  try {
    const { status } = await motion.startUnlockLive({
      ...options,
      minutes: Math.max(1, Math.round(options.minutes)),
      balance: Number.isFinite(options.balance) && options.balance >= 0 ? Math.floor(options.balance) : -1,
    });
    return status;
  } catch {
    return "unavailable";
  }
}

/** iPhone: the unlock ended, so it leaves the lock screen. Without an id every unlock shown does. */
export async function endUnlockLive(sessionId?: string): Promise<void> {
  if (!on("ios", "GameRunMotion")) return;
  try {
    await motion.endUnlockLive(sessionId ? { sessionId } : {});
  } catch {
    // An app build without it has nothing on the lock screen.
  }
}

function listen(
  add: () => Promise<PluginListenerHandle>,
): () => void {
  let handle: PluginListenerHandle | undefined;
  let stopped = false;
  void add()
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

const idOf = (data: { sessionId?: unknown } | undefined) => (typeof data?.sessionId === "string" ? data.sessionId : undefined);

/** iPhone: "Avsluta och lås" on the lock screen opened GameRun; the app should end this unlock. */
export function onUnlockEndRequested(callback: (sessionId: string | undefined) => void): () => void {
  if (!on("ios", "GameRunMotion")) return () => {};
  return listen(() => motion.addListener("unlockEndRequested", (data) => callback(idOf(data))));
}

/** Android: "Avsluta och lås" on the lock screen already ended this unlock on the phone. */
export function onUnlockEnded(callback: (sessionId: string | undefined) => void): () => void {
  if (!on("android", "GameRunScreenTime")) return () => {};
  return listen(() => screenTime.addListener("unlockEnded", (data) => callback(idOf(data))));
}
