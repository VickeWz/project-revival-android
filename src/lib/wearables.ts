/**
 * Smartklockor. GameRun reads steps from Hälsa (iPhone) or Health Connect (Android), which already merge
 * the phone's and a watch's steps without counting any twice, so a watch is "added" once its own app
 * saves steps there. This file recognises which sources in the step samples are watches, says how to
 * connect each kind of watch, and remembers per account which watch was found last. No native code and
 * nothing in the database.
 */
import { formatClock } from "@/lib/device-rules";

export type WatchBrand =
  | "apple" | "garmin" | "fitbit" | "samsung" | "google" | "polar" | "suunto" | "coros"
  | "huawei" | "xiaomi" | "amazfit" | "withings" | "oura";

/** One step sample as the health plugin returns it (only the fields used here). */
export interface StepSample {
  value: number;
  startDate: string;
  endDate: string;
  sourceName?: string | undefined;
  sourceId?: string | undefined;
  /** Android only: "watch", "phone", "ring", "fitnessBand" … when Health Connect knows. */
  deviceType?: string | undefined;
}

export interface StepSource {
  id: string;
  /** The device's own name when the phone gives one ("Viktors Apple Watch"), else the brand or app. */
  name: string;
  brand: WatchBrand | null;
  isWatch: boolean;
  /** Steps this source saved today, before Hälsa or Health Connect removes what overlaps other sources. */
  stepsToday: number;
  /** When its newest sample ended (ms). */
  lastAt: number;
}

/** How far back to look for a watch: one that has not synced for a week is not really in use. */
export const SOURCE_DAYS = 7;

export const BRAND_NAMES: Record<WatchBrand, string> = {
  apple: "Apple Watch",
  garmin: "Garmin",
  fitbit: "Fitbit",
  samsung: "Samsung Galaxy Watch",
  google: "Google Pixel Watch",
  polar: "Polar",
  suunto: "Suunto",
  coros: "Coros",
  huawei: "Huawei",
  xiaomi: "Xiaomi",
  amazfit: "Amazfit",
  withings: "Withings",
  oura: "Oura",
};

// Matched against the source's id and name in lower case; the first match wins.
const BRAND_PATTERNS: ReadonlyArray<[WatchBrand, RegExp]> = [
  ["apple", /apple watch/],
  ["google", /pixel watch/],
  ["garmin", /garmin/],
  ["fitbit", /fitbit/],
  ["samsung", /shealth|samsung|galaxy watch/],
  ["polar", /polar/],
  ["suunto", /suunto/],
  ["coros", /coros/],
  ["huawei", /huawei/],
  ["amazfit", /amazfit|huami|zepp/],
  ["xiaomi", /xiaomi|mi fitness|mi band/],
  ["withings", /withings/],
  ["oura", /oura/],
];

/** Apps that save only what a watch, band or ring counted. Samsung Health, Huawei Health, Withings and Google's apps also count the phone's own steps. */
const WEARABLE_APPS = new Set<WatchBrand>(["garmin", "fitbit", "polar", "suunto", "coros", "amazfit", "xiaomi", "oura"]);
const WEARABLE_DEVICES = new Set(["watch", "ring", "fitnessBand"]);
const NAMES_A_WATCH = /watch|klocka/;

/** Friendly names for apps that save the phone's own steps on Android. */
const APP_NAMES: Record<string, string> = {
  android: "Telefonen",
  "com.google.android.apps.healthdata": "Telefonen",
  "com.google.android.apps.fitness": "Google Fit",
  "com.sec.android.app.shealth": "Samsung Health",
  "com.huawei.health": "Huawei Health",
};

const looksLikePackage = (name: string) => /^[a-z0-9_]+(\.[a-z0-9_]+)+$/i.test(name) || name === "android";

/** Which brand a sample comes from and whether a watch (or band or ring) counted it. */
export function classifySource(sample: Pick<StepSample, "sourceName" | "sourceId" | "deviceType">): { brand: WatchBrand | null; isWatch: boolean } {
  const text = `${sample.sourceId ?? ""} ${sample.sourceName ?? ""}`.toLowerCase();
  const brand = BRAND_PATTERNS.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
  // Health Connect often says what kind of device counted the steps: trust it over names.
  if (sample.deviceType) return { brand, isWatch: WEARABLE_DEVICES.has(sample.deviceType) };
  if (NAMES_A_WATCH.test((sample.sourceName ?? "").toLowerCase())) return { brand, isWatch: true };
  return { brand, isWatch: brand !== null && WEARABLE_APPS.has(brand) };
}

function displayName(sample: StepSample, brand: WatchBrand | null, isWatch: boolean): string {
  const name = sample.sourceName?.trim() ?? "";
  if (name && !looksLikePackage(name)) {
    // An app's own name may not say whose it is ("Connect" is Garmin's).
    const brandWord = brand ? BRAND_NAMES[brand].split(" ")[0]! : "";
    return brand && !name.toLowerCase().includes(brandWord.toLowerCase()) ? `${BRAND_NAMES[brand]} (${name})` : name;
  }
  const app = APP_NAMES[sample.sourceId ?? name];
  if (app) return app;
  if (brand) return BRAND_NAMES[brand];
  return isWatch ? "Klocka" : "Annan app";
}

const startOfDay = (ms: number) => {
  const day = new Date(ms);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
};

/** The sources in the samples, watches first, then the most recently synced. */
export function summarizeSources(samples: readonly StepSample[], now = Date.now()): StepSource[] {
  const today = startOfDay(now);
  const sources = new Map<string, StepSource>();
  for (const sample of samples) {
    const start = Date.parse(sample.startDate);
    const end = Date.parse(sample.endDate);
    if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
    const key = [sample.sourceId ?? "", sample.sourceName ?? "", sample.deviceType ?? ""].join("|");
    let source = sources.get(key);
    if (!source) {
      const { brand, isWatch } = classifySource(sample);
      source = { id: key, name: displayName(sample, brand, isWatch), brand, isWatch, stepsToday: 0, lastAt: 0 };
      sources.set(key, source);
    }
    if (start >= today && Number.isFinite(sample.value) && sample.value > 0) source.stepsToday += Math.round(sample.value);
    source.lastAt = Math.max(source.lastAt, end);
  }
  return [...sources.values()].sort((a, b) => Number(b.isWatch) - Number(a.isWatch) || b.lastAt - a.lastAt);
}

/** "synkad kl. 14:05", "synkad i går kl. 09:30" or "synkad för 3 dagar sedan". */
export function describeLastSync(lastAt: number, now = Date.now()): string {
  const days = Math.round((startOfDay(now) - startOfDay(lastAt)) / 86_400_000);
  if (days <= 0) return `synkad kl. ${formatClock(lastAt)}`;
  if (days === 1) return `synkad i går kl. ${formatClock(lastAt)}`;
  return `synkad för ${days} dagar sedan`;
}

export type Phone = "ios" | "android";

export interface WatchGuide {
  id: WatchBrand | "other";
  name: string;
  steps: string[];
}

/** How to get each kind of watch's steps into Hälsa or Health Connect, most common first. */
export function watchGuides(phone: Phone): WatchGuide[] {
  if (phone === "android") {
    return [
      { id: "samsung", name: "Samsung Galaxy Watch", steps: [
        "Öppna Samsung Health.",
        "Gå till Inställningar → Health Connect och tillåt att Samsung Health sparar steg.",
        "Synka klockan, så hamnar stegen i Health Connect.",
      ] },
      { id: "google", name: "Pixel Watch eller Fitbit", steps: [
        "Öppna Fitbit-appen.",
        "Öppna dina inställningar och slå på Health Connect.",
        "Synka klockan, så hamnar stegen i Health Connect.",
      ] },
      { id: "garmin", name: "Garmin", steps: [
        "Öppna Garmin Connect.",
        "Gå till Inställningar → Anslutna appar → Health Connect och tillåt steg.",
        "Öppna Garmin Connect ibland, så att klockan synkar.",
      ] },
      { id: "apple", name: "Apple Watch", steps: [
        "Apple Watch fungerar bara med iPhone, så den går inte att koppla till en Android-telefon.",
        "Ha telefonen med dig, så räknas stegen ändå.",
      ] },
      { id: "other", name: "Annan klocka", steps: [
        "Öppna appen som hör till klockan.",
        "Leta efter Health Connect i appens inställningar och tillåt att steg sparas där.",
        "Synka klockan.",
      ] },
    ];
  }
  return [
    { id: "apple", name: "Apple Watch", steps: [
      "Para ihop klockan med din iPhone i appen Watch.",
      "Klart! Klockans steg hamnar i Hälsa av sig själv.",
    ] },
    { id: "garmin", name: "Garmin", steps: [
      "Öppna Garmin Connect.",
      "Gå till Inställningar → Anslutna appar → Apple Hälsa och slå på steg.",
      "Öppna Garmin Connect ibland, så att klockan synkar.",
    ] },
    { id: "fitbit", name: "Fitbit", steps: [
      "Fitbit sparar inte sina steg i Hälsa på iPhone, så GameRun kan inte läsa dem.",
      "Ha telefonen med dig, så räknas stegen ändå.",
    ] },
    { id: "samsung", name: "Samsung Galaxy Watch", steps: [
      "Galaxy Watch fungerar bara med Android-telefoner, så den går inte att koppla till en iPhone.",
      "Ha telefonen med dig, så räknas stegen ändå.",
    ] },
    { id: "other", name: "Annan klocka", steps: [
      "Öppna appen som hör till klockan, till exempel Polar Flow, Suunto eller Zepp.",
      "Leta efter Apple Hälsa i appens inställningar, ofta under Anslutna appar eller Partner, och slå på att steg sparas där.",
      "Synka klockan.",
    ] },
  ];
}

/** Where the child sees which source counts first. */
export function priorityTip(phone: Phone): string {
  return phone === "android"
    ? "Räknas för få steg? Öppna Health Connect → Data och åtkomst → Aktivitet → Steg och sätt klockans app först."
    : "Räknas för få steg? Öppna Hälsa → Bläddra → Aktivitet → Steg → Datakällor och åtkomst och sätt klockan först.";
}

// The watch found last, per account, so Inställningar can name it without reading Hälsa every time.
const key = (profileId: string) => `gamerun.watch.${profileId}`;

export function savedWatch(profileId: string | undefined): string | null {
  if (!profileId) return null;
  try {
    const stored = JSON.parse(localStorage.getItem(key(profileId)) ?? "null") as { name?: unknown } | null;
    return typeof stored?.name === "string" && stored.name ? stored.name : null;
  } catch {
    return null;
  }
}

/** Remembers the first watch among the sources, or that there is none. */
export function rememberWatch(profileId: string | undefined, sources: readonly StepSource[]): string | null {
  const watch = sources.find((source) => source.isWatch)?.name ?? null;
  if (!profileId) return watch;
  try {
    if (watch) localStorage.setItem(key(profileId), JSON.stringify({ name: watch }));
    else localStorage.removeItem(key(profileId));
  } catch {
    // Storage full or blocked: Inställningar just says "Lägg till" next time.
  }
  return watch;
}
