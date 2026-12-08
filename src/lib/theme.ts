import { Capacitor, SystemBars, SystemBarsStyle } from "@capacitor/core";

/**
 * GameRun has one look: white, navy and silver (src/styles.css). The earlier dark look and the choice
 * under Inställningar are gone; this puts the light look on the page, the browser bar colour and the
 * phone's status bar icons, and forgets a dark choice saved by an older version.
 */
const OLD_THEME_KEY = "gamerun.theme";

export function applyLightLook(): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.remove("dark");
  root.style.colorScheme = "light";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#ffffff");
  try {
    globalThis.localStorage?.removeItem(OLD_THEME_KEY);
  } catch {
    // Storage is not available (private mode); nothing to forget.
  }
  if (Capacitor.isNativePlatform()) {
    // Dark status bar icons on the white look.
    void SystemBars.setStyle({ style: SystemBarsStyle.Light }).catch(() => {});
  }
}
