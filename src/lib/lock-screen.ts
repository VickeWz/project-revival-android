import { lockReady, remainingSeconds, type LockStatus } from "@/lib/screen-time";

/** What a child can ask a parent for, on the lock screen and on Hem. */
export const REQUEST_CHOICES = [5, 10, 15] as const;
export type RequestChoice = (typeof REQUEST_CHOICES)[number];

/**
 * Why the lock sent the child to GameRun (Android reports it; otherwise "locked"). "blocked": the app is
 * in a parent's "Aldrig öppna"; "settings": a screen that would turn the lock off or remove GameRun (an
 * uninstall dialog, the lock's page in Settings, the device admin screen); the rest of Settings is an ordinary app.
 */
export type LockReason = "locked" | "downtime" | "limit" | "blocked" | "settings";

/** How long after the lock sent the child away the lock screen still names that app (ms). */
export const BLOCKED_APP_MAX_AGE_MS = 60_000;

/**
 * The lock screen shows when GameRun's lock is set up, applies now (Android: inside skärmfri tid,
 * `lockActive`) and no unlock window is running, or downtime runs (it pauses an unlock window),
 * i.e. when the phone is actually locked by GameRun.
 */
export function phoneLocked(
  status: (LockStatus & { expiresAt: number; downtimeActive?: boolean; lockActive?: boolean }) | null,
  now = Date.now(),
): boolean {
  if (!status || !lockReady(status)) return false;
  if (status.downtimeActive) return true;
  return status.lockActive !== false && remainingSeconds(status.expiresAt, now) === 0;
}

/** The app the lock just sent the child away from, if it happened a moment ago. */
export function recentlyBlocked(
  status: { blockedApp?: string; blockedReason?: string; blockedAt?: number } | null,
  now = Date.now(),
): { app: string; reason: LockReason } | null {
  if (!status?.blockedApp || !status.blockedAt) return null;
  const age = now - status.blockedAt;
  if (age < 0 || age > BLOCKED_APP_MAX_AGE_MS) return null;
  const reason = (["locked", "downtime", "limit", "blocked", "settings"] as const).find((r) => r === status.blockedReason) ?? "locked";
  return { app: status.blockedApp, reason };
}

export interface LockMessage {
  reason: LockReason;
  title: string;
  text: string;
}

/** Title and explanation on the lock screen, from what was locked and how much time is left. */
export function lockMessage({ app, reason, balance, downtime, downtimeUntil = null }: {
  app: string | null;
  reason: LockReason | null;
  balance: number | null;
  /** Downtime runs right now. */
  downtime: boolean;
  /** When it ends, "07:00", if known. */
  downtimeUntil?: string | null;
}): LockMessage {
  if (reason === "settings") {
    return {
      reason,
      title: "Spärrat av skärmtidslåset",
      text: "Bara en förälder kan stänga av skärmtidslåset eller ta bort appar. En förälder kan öppna telefonens inställningar i GameRun med sin kod.",
    };
  }
  if (reason === "blocked") {
    return {
      reason,
      title: app ? `${app} är spärrad` : "Appen är spärrad",
      text: "En förälder har valt att appen aldrig ska vara öppen. Den går inte att låsa upp med skärmtid.",
    };
  }
  if (downtime || reason === "downtime") {
    return {
      reason: "downtime",
      title: "Skärmfri tid",
      text: downtimeUntil ? `Telefonen vilar till ${downtimeUntil}. Då kan du använda din skärmtid igen.` : "Telefonen vilar just nu. Du kan använda din skärmtid efter skärmfri tid.",
    };
  }
  if (reason === "limit") {
    return {
      reason,
      title: app ? `Tidsgräns för ${app}` : "Tidsgräns",
      text: `Du har använt ${app ?? "appen"} så länge du får i dag. Gränsen börjar om i morgon.`,
    };
  }
  return {
    reason: "locked",
    title: app ? `${app} är låst` : "Telefonen är låst",
    text: balance === null || balance >= 1
      ? "Lås upp med skärmtid du har tjänat i GameRun."
      : "Din skärmtid är slut. Rör på dig för att tjäna mer, eller be en förälder om extra tid.",
  };
}

/** "Torsdag 26 november". */
export function formatLockDate(date: Date): string {
  const text = new Intl.DateTimeFormat("sv-SE", { weekday: "long", day: "numeric", month: "long" }).format(date);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "45 min", "1 h", "1 h 30 min". */
export function formatMinutes(minutes: number): string {
  const whole = Math.max(0, Math.floor(minutes));
  const hours = Math.floor(whole / 60);
  const rest = whole % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}
