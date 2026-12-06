import type { CapacitorConfig } from "@capacitor/cli";

// The app is bundled inside the iPhone and Android apps (no web address).
// Build with `npm run ios` on a Mac, or `npm run android` (after `npx cap add android` once).
const config: CapacitorConfig = {
  appId: "com.axel.gamerun",
  appName: "GameRun",
  webDir: "native-dist",
  // Same near-black as --background, so the app never flashes white while it starts.
  backgroundColor: "#05070c",
  ios: { contentInset: "never" },
  plugins: {
    // Android: draw edge to edge with light status and navigation bar icons on the dark app.
    SystemBars: { style: "DARK", initialViewportFitValueHint: "cover" },
    // Android: GameRun's mark as the notifications' small icon (in plugins/gamerun-screen-time/android).
    LocalNotifications: { smallIcon: "ic_stat_gamerun" },
  },
};

export default config;
