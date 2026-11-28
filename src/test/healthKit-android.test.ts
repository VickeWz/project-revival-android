import { beforeEach, describe, expect, it, vi } from "vitest";

const health = vi.hoisted(() => ({
  granted: false,
  requests: 0,
}));

vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => true, getPlatform: () => "android" } }));
vi.mock("@capgo/capacitor-health", () => ({
  Health: {
    isAvailable: async () => ({ available: true }),
    checkAuthorization: async () => ({ readAuthorized: health.granted ? ["steps", "distance"] : [] }),
    requestAuthorization: async () => {
      health.requests += 1;
      return { readAuthorized: health.granted ? ["steps", "distance"] : [] };
    },
  },
}));

import { healthKitService } from "@/services/healthKit";

describe("Health Connect permission on Android", () => {
  beforeEach(() => {
    health.requests = 0;
  });

  it("opens the permission screen once per run, and again only when the child asks", async () => {
    health.granted = false;
    expect(await healthKitService.requestAuthorization()).toBe(false);
    expect(await healthKitService.requestAuthorization()).toBe(false);
    expect(health.requests).toBe(1);
    expect(await healthKitService.requestAuthorization({ prompt: true })).toBe(false);
    expect(health.requests).toBe(2);
  });

  it("never opens it when steps are already allowed", async () => {
    health.granted = true;
    expect(await healthKitService.requestAuthorization({ prompt: true })).toBe(true);
    expect(health.requests).toBe(0);
  });
});
