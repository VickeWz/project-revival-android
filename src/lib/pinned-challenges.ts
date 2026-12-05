import { useCallback, useSyncExternalStore } from "react";

/**
 * Which challenges the child has pinned to the pass screen. Pins are a preference on this phone
 * (one child per phone), so they live in localStorage per account and stay until the child unpins
 * them: ending a pass, or a new day or week, keeps them. Every screen reads the same store through
 * usePinnedChallenges, so pinning on Tjäna or in the pass shows everywhere at once.
 */

const EMPTY: readonly string[] = Object.freeze([]);
const listeners = new Set<() => void>();
// The last list read per key, so the same stored text always gives the same array (React needs a
// stable snapshot).
const snapshots = new Map<string, { raw: string | null; ids: readonly string[] }>();

const keyFor = (profileId: string) => `gamerun.pinnedChallenges.${profileId}`;

// This app run's pins: the source of truth once set, so pins hold even when storage is unavailable
// (private mode, full storage); localStorage keeps them for the next time the app starts.
const memory = new Map<string, string>();

function readRaw(key: string): string | null {
  if (memory.has(key)) return memory.get(key) ?? null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeRaw(key: string, raw: string) {
  memory.set(key, raw);
  try {
    localStorage.setItem(key, raw);
  } catch {
    // Not saved for the next start; the pins still hold until the app closes.
  }
}

function parse(raw: string | null): readonly string[] {
  if (!raw) return EMPTY;
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? Object.freeze([...new Set(value.filter((id): id is string => typeof id === "string"))]) : EMPTY;
  } catch {
    return EMPTY;
  }
}

export function getPinned(profileId: string | undefined): readonly string[] {
  if (!profileId) return EMPTY;
  const key = keyFor(profileId);
  const raw = readRaw(key);
  const last = snapshots.get(key);
  if (last && last.raw === raw) return last.ids;
  const ids = parse(raw);
  snapshots.set(key, { raw, ids });
  return ids;
}

export function setPinned(profileId: string, ids: readonly string[]) {
  const key = keyFor(profileId);
  const unique = Object.freeze([...new Set(ids)]);
  const raw = JSON.stringify(unique);
  writeRaw(key, raw);
  snapshots.set(key, { raw, ids: unique });
  for (const listener of listeners) listener();
}

export function togglePinned(profileId: string, id: string) {
  const current = getPinned(profileId);
  setPinned(profileId, current.includes(id) ? current.filter((pinned) => pinned !== id) : [...current, id]);
}

export function subscribePinned(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The signed-in child's pinned challenges, kept in step on every screen. */
export function usePinnedChallenges(profileId: string | undefined) {
  const pinned = useSyncExternalStore(subscribePinned, () => getPinned(profileId), () => EMPTY);
  const toggle = useCallback((id: string) => {
    if (profileId) togglePinned(profileId, id);
  }, [profileId]);
  return { pinned, toggle };
}
