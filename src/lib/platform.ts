import { Capacitor } from "@capacitor/core";

/** The phone the bundled app runs on, or null in a browser. */
export type NativePlatform = "ios" | "android";

export function nativePlatform(): NativePlatform | null {
  const platform = Capacitor.getPlatform();
  return platform === "ios" || platform === "android" ? platform : null;
}

export const isAndroid = () => nativePlatform() === "android";

/** Where steps come from: Hälsa on iPhone, Health Connect on Android. */
export const healthAppName = () => (isAndroid() ? "Health Connect" : "Hälsa");

/** Where the child allows GameRun to read steps. */
export const healthAccessHint = () =>
  isAndroid()
    ? "Tillåt GameRun att läsa steg i Health Connect."
    : "Tillåt åtkomst till Hälsa i iPhones inställningar.";
