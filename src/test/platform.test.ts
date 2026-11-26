import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ platform: "android", plugins: new Set(["GameRunScreenTime"]) }));
vi.mock("@capacitor/core", () => ({
  Capacitor: {
    getPlatform: () => mocks.platform,
    isPluginAvailable: (name: string) => mocks.plugins.has(name),
  },
  registerPlugin: () => ({}),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { healthAccessHint, healthAppName, isAndroid, nativePlatform } from "@/lib/platform";
import { screenTimeAvailable } from "@/services/screenTime";

describe("platform helpers", () => {
  beforeEach(() => {
    mocks.platform = "android";
    mocks.plugins = new Set(["GameRunScreenTime"]);
  });

  it("names Health Connect on Android and Hälsa on iPhone", () => {
    expect(isAndroid()).toBe(true);
    expect(healthAppName()).toBe("Health Connect");
    expect(healthAccessHint()).toContain("Health Connect");
    mocks.platform = "ios";
    expect(healthAppName()).toBe("Hälsa");
    expect(healthAccessHint()).toContain("iPhones inställningar");
  });

  it("offers the screen time lock on both phones but not in a browser", () => {
    expect(screenTimeAvailable()).toBe(true);
    mocks.platform = "ios";
    expect(screenTimeAvailable()).toBe(true);
    mocks.platform = "web";
    expect(nativePlatform()).toBeNull();
    expect(screenTimeAvailable()).toBe(false);
  });

  it("needs the native plugin in the build", () => {
    mocks.plugins = new Set();
    expect(screenTimeAvailable()).toBe(false);
  });
});
