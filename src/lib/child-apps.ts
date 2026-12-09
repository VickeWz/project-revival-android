import { untypedFrom, untypedRpc } from "@/lib/untyped-db";
import { screenTimePlugin } from "@/services/screenTime";

/**
 * The apps on the child's Android phone (name, package and icon), shared with linked parents so they
 * can pick apps for app limits in the parent app. Only home-screen apps; no usage or other data.
 * The icons (64 px images, Lovable prompt 15) are shared separately and only when they change.
 * iPhone cannot share this (Apple keeps app choices on the phone), so there apps are chosen on the phone.
 */
export interface ChildApp {
  /** Android package name, e.g. "com.zhiliaoapp.musically". */
  id: string;
  name: string;
  /** The app's own icon as a small data URL, when the child's phone has shared it. */
  icon?: string;
}

/** A small PNG or WebP image as a data URL, nothing else (it is shown in an <img>). */
const ICON = /^data:image\/(png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
export const MAX_ICON_CHARS = 16000;
export const isAppIcon = (value: unknown): value is string =>
  typeof value === "string" && value.length <= MAX_ICON_CHARS && ICON.test(value);

const PACKAGE_NAME = /^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)+$/;
const MAX_APPS = 500;

/** Valid, unique apps with trimmed names, sorted by name like on the phone. */
export function cleanApps(apps: readonly unknown[]): ChildApp[] {
  const byId = new Map<string, ChildApp>();
  for (const app of apps) {
    const { id, name, icon } = (app ?? {}) as { id?: unknown; name?: unknown; icon?: unknown };
    if (typeof id !== "string" || id.length > 255 || !PACKAGE_NAME.test(id) || typeof name !== "string") continue;
    const label = name.trim().slice(0, 100);
    if (label && !byId.has(id)) byId.set(id, isAppIcon(icon) ? { id, name: label, icon } : { id, name: label });
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, "sv")).slice(0, MAX_APPS);
}

/** Changes whenever an app is added, removed or renamed. */
export const appsSignature = (apps: readonly ChildApp[]) => apps.map((app) => `${app.id}=${app.name}`).join("\n");

const SHARE_INTERVAL_MS = 6 * 60 * 60 * 1000;

interface SharerDeps {
  list: () => Promise<unknown[]>;
  upload: (apps: ChildApp[]) => Promise<void>;
  storage: Pick<Storage, "getItem" | "setItem"> | null;
  now: () => number;
  /** Shares the icons once the list is in the database (createIconSharer). */
  icons?: (profileId: string, apps: ChildApp[]) => Promise<unknown>;
}

/**
 * Shares the list at most every 6 hours per app run, and only uploads when it changed since the
 * last upload. Never throws: the next app start tries again.
 */
export function createAppSharer({ list, upload, storage, now, icons }: SharerDeps) {
  const lastRun = new Map<string, number>();
  return async (profileId: string): Promise<boolean> => {
    const last = lastRun.get(profileId);
    if (last !== undefined && now() - last < SHARE_INTERVAL_MS) return false;
    lastRun.set(profileId, now());
    try {
      const apps = cleanApps(await list());
      const key = `gamerun.sharedApps.${profileId}`;
      const signature = appsSignature(apps);
      let saved: string | null = null;
      try { saved = storage?.getItem(key) ?? null; } catch { /* storage unavailable: upload again */ }
      let uploaded = false;
      if (saved !== signature) {
        await upload(apps);
        try { storage?.setItem(key, signature); } catch { /* the next start uploads again */ }
        uploaded = true;
      }
      if (icons) await icons(profileId, apps).catch(() => {});
      return uploaded;
    } catch (error) {
      console.warn("Kunde inte dela telefonens appar med föräldern:", error);
      return false;
    }
  };
}

export interface AppIcon {
  id: string;
  icon: string;
}

interface IconDeps {
  /** Every home-screen app's icon on the phone. */
  list: () => Promise<unknown[]>;
  /** The child's apps that have no icon in the database; throws before Lovable prompt 15. */
  missing: (profileId: string) => Promise<string[]>;
  upload: (icons: AppIcon[]) => Promise<void>;
  storage: Pick<Storage, "getItem" | "setItem"> | null;
}

export const ICON_BATCH = 25;

/** A short fingerprint of an icon, to notice when an app gets a new one. */
export function iconHash(icon: string): string {
  let hash = 5381;
  for (let i = 0; i < icon.length; i += 1) hash = ((hash << 5) + hash + icon.charCodeAt(i)) | 0;
  return `${icon.length.toString(36)}.${(hash >>> 0).toString(36)}`;
}

/**
 * Uploads the icons the database lacks or that changed since the last upload, 25 at a time, only for
 * apps in the shared list. Returns how many were sent. Throws nothing the caller must handle: before
 * the database has icons (Lovable prompt 15) it sends none.
 */
export function createIconSharer({ list, missing, upload, storage }: IconDeps) {
  return async (profileId: string, apps: readonly ChildApp[]): Promise<number> => {
    const shared = new Set(apps.map((app) => app.id));
    let lacking: Set<string>;
    try {
      lacking = new Set(await missing(profileId));
    } catch {
      return 0;
    }
    const key = `gamerun.sharedIcons.${profileId}`;
    let sent: Record<string, string> = {};
    try {
      const parsed: unknown = JSON.parse(storage?.getItem(key) ?? "{}");
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) sent = parsed as Record<string, string>;
    } catch {
      sent = {};
    }
    const icons = new Map<string, string>();
    for (const item of await list()) {
      const { id, icon } = (item ?? {}) as { id?: unknown; icon?: unknown };
      if (typeof id === "string" && shared.has(id) && isAppIcon(icon) && !icons.has(id)) icons.set(id, icon);
    }
    const todo = [...icons].filter(([id, icon]) => lacking.has(id) || sent[id] !== iconHash(icon));
    let count = 0;
    for (let start = 0; start < todo.length; start += ICON_BATCH) {
      const batch = todo.slice(start, start + ICON_BATCH);
      await upload(batch.map(([id, icon]) => ({ id, icon })));
      for (const [id, icon] of batch) sent[id] = iconHash(icon);
      count += batch.length;
      try { storage?.setItem(key, JSON.stringify(sent)); } catch { /* sent again next time */ }
    }
    return count;
  };
}

const shareIcons = createIconSharer({
  list: async () => (await screenTimePlugin.appIcons()).icons,
  missing: async (profileId) => {
    const { data, error } = await untypedFrom("child_apps").select("package_name").eq("child_id", profileId).is("icon", null);
    if (error) throw error;
    return ((data ?? []) as { package_name: string }[]).map((row) => row.package_name);
  },
  upload: async (icons) => {
    const { error } = await untypedRpc("set_child_app_icons", { p_icons: icons });
    if (error) throw error;
  },
  storage: typeof localStorage === "undefined" ? null : localStorage,
});

/** The child's phone (Android): share its apps, and their icons, with linked parents. */
export const shareInstalledAppsOnce = createAppSharer({
  list: async () => (await screenTimePlugin.installedApps()).apps,
  upload: async (apps) => {
    const { error } = await untypedRpc("sync_child_apps", { p_apps: apps });
    if (error) throw error;
  },
  storage: typeof localStorage === "undefined" ? null : localStorage,
  now: () => Date.now(),
  icons: shareIcons,
});

/** For the parent: the apps on the child's phone, or [] when it has shared none (iPhone, or not yet). */
export async function loadChildApps(childId: string): Promise<ChildApp[]> {
  let result = await untypedFrom("child_apps").select("package_name, label, icon").eq("child_id", childId);
  // Before Lovable prompt 15 there is no icon column: the names alone, shown with their first letter.
  if (result.error) result = await untypedFrom("child_apps").select("package_name, label").eq("child_id", childId);
  if (result.error) throw result.error;
  const rows = (result.data ?? []) as { package_name: string; label: string; icon?: string | null }[];
  return cleanApps(rows.map((row) => ({ id: row.package_name, name: row.label, icon: row.icon })));
}
