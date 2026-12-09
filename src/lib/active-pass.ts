/**
 * The movement pass that is running, saved on the phone so it goes on until the child taps
 * "Avsluta pass": leaving the pass screen, closing GameRun or restarting the phone does not end it.
 * The pass screen continues it from here; steps come from Hälsa or Health Connect for the whole pass,
 * and the GPS plugins keep (and save) the distance.
 */
export interface ActivePass {
  id: string;
  startedAt: number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A pass older than this is not continued (the phone's clock or the data is off); it ends unsaved. */
export const MAX_PASS_AGE_MS = 24 * 60 * 60 * 1000;
const key = (profileId: string) => `gamerun.activePass.${profileId}`;

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const defaultStore = (): Store | null => (typeof localStorage === "undefined" ? null : localStorage);

export function saveActivePass(profileId: string, pass: ActivePass, store: Store | null = defaultStore()): void {
  try {
    store?.setItem(key(profileId), JSON.stringify(pass));
  } catch {
    // Without storage the pass still runs; it just cannot be continued after GameRun is closed.
  }
}

export function loadActivePass(profileId: string, now = Date.now(), store: Store | null = defaultStore()): ActivePass | null {
  try {
    const parsed: unknown = JSON.parse(store?.getItem(key(profileId)) ?? "null");
    const { id, startedAt } = (parsed ?? {}) as { id?: unknown; startedAt?: unknown };
    if (typeof id !== "string" || !UUID.test(id) || typeof startedAt !== "number" || !Number.isFinite(startedAt)) return null;
    if (startedAt > now + 60_000 || now - startedAt > MAX_PASS_AGE_MS) return null;
    return { id, startedAt };
  } catch {
    return null;
  }
}

export function clearActivePass(profileId: string, store: Store | null = defaultStore()): void {
  try {
    store?.removeItem(key(profileId));
  } catch {
    // Nothing saved.
  }
}
