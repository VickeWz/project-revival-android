import type { CapacitorConfig } from "@capacitor/cli";

// The app is bundled inside the iPhone and Android apps (no web address).
// Build with `npm run ios` on a Mac, or `npm run android` (after `npx cap add android` once).
const config: CapacitorConfig = {
  appId: "com.axel.gamerun",
  appName: "GameRun",
  webDir: "native-dist",
  ios: { contentInset: "never" },
};

export default config;
