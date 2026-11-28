import { useSyncExternalStore } from "react";
import { Capacitor, SystemBars, SystemBarsStyle } from "@capacitor/core";

/**
 * The app's look: "light" (white, the default) or "dark" (the earlier look). The class "dark" on <html>
 * switches the colour and font tokens in src/styles.css. The choice is saved on this phone or browser
 * (Inställningar → Utseende), so a family can compare the two.
 */
export type Theme = "light" | "dark";

export const DEFAULT_THEME: Theme = "light";
const KEY = "gamerun.theme";
const COLORS: Record<Theme, string> = { light: "#ffffff", dark: "#05070c" };
const listeners = new Set<() => void>();

export function storedTheme(): Theme {
  try {
    const value = globalThis.localStorage?.getItem(KEY);
    return value === "dark" || value === "light" ? value : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

/** Puts the look on the page, the browser bar colour and the phone's status bar icons. */
export function applyTheme(theme: Theme): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.toggle("dark", theme === "dark");
  root.style.colorScheme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", COLORS[theme]);
  if (Capacitor.isNativePlatform()) {
    // Dark icons on the white look, light icons on the dark one.
    void SystemBars.setStyle({ style: theme === "dark" ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => {});
  }
}

export function setTheme(theme: Theme): void {
  try {
    globalThis.localStorage?.setItem(KEY, theme);
  } catch {
    // Not saved (private mode); it still applies until the app closes.
  }
  applyTheme(theme);
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The current look and a setter, for Inställningar. */
export function useTheme(): [Theme, (theme: Theme) => void] {
  const theme = useSyncExternalStore(subscribe, storedTheme, () => DEFAULT_THEME);
  return [theme, setTheme];
}
