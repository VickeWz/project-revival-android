import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  platform: "android",
  startLive: vi.fn(),
  updateLive: vi.fn(),
  endLive: vi.fn(),
  listener: undefined as undefined | ((data: { sessionId?: string }) => void),
  remove: vi.fn(),
  permission: "prompt",
  request: vi.fn(),
  keepLive: vi.fn(),
}));
vi.mock("@capacitor/core", () => ({
  Capacitor: { getPlatform: () => mocks.platform, isPluginAvailable: () => true },
  registerPlugin: () => ({
    startLive: mocks.startLive,
    updateLive: mocks.updateLive,
    endLive: mocks.endLive,
    keepLive: mocks.keepLive,
    addListener: async (_event: string, callback: typeof mocks.listener) => {
      mocks.listener = callback;
      return { remove: mocks.remove };
    },
  }),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: vi.fn() } }));
vi.mock("@/services/localNotifications", () => ({
  notificationPermission: async () => mocks.permission,
  requestNotificationPermission: mocks.request,
}));

import { endPassLive, keepPassLive, onPassEndRequested, passLiveHelp, preparePassLive, startPassLive, updatePassLive } from "@/services/passLive";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.platform = "android";
  mocks.permission = "prompt";
});

it("asks for notifications on Android the first time, and again when the child taps Tillåt notiser", async () => {
  await preparePassLive();
  expect(mocks.request).toHaveBeenCalledTimes(1);
  mocks.permission = "denied";
  await preparePassLive();
  expect(mocks.request).toHaveBeenCalledTimes(1);
  await preparePassLive(true);
  expect(mocks.request).toHaveBeenCalledTimes(2);
  mocks.platform = "ios";
  await preparePassLive(true);
  expect(mocks.request).toHaveBeenCalledTimes(2);
});

it("tells the child why the pass is not on the lock screen", () => {
  expect(passLiveHelp("shown", "android")).toBeNull();
  expect(passLiveHelp("unavailable", "web")).toBeNull();
  expect(passLiveHelp("off", "android")).toMatchObject({ allow: true, text: expect.stringContaining("Tillåt notiser") });
  expect(passLiveHelp("off", "ios")).toMatchObject({ allow: false, text: expect.stringContaining("Live-aktiviteter") });
  expect(passLiveHelp("unavailable", "ios")?.text).toContain("iOS 16.2");
  expect(passLiveHelp("unavailable", "android")?.text).toContain("senaste versionen");
});

it("tells the phone which pass to keep on the lock screen", async () => {
  await keepPassLive("pass-1");
  expect(mocks.keepLive).toHaveBeenCalledWith({ sessionId: "pass-1" });
  await keepPassLive(null);
  expect(mocks.keepLive).toHaveBeenCalledWith({});
});

it("does nothing on the web", async () => {
  mocks.platform = "web";
  expect(await startPassLive({ sessionId: "p1", startedAt: 1, balance: 5, stepsPerMinute: 200, minutesPerKm: 2 })).toBe("unavailable");
  await updatePassLive("p1", { steps: 1 });
  await endPassLive("p1");
  expect(mocks.startLive).not.toHaveBeenCalled();
  expect(mocks.updateLive).not.toHaveBeenCalled();
});

it("sends whole numbers and -1 for an unknown balance", async () => {
  mocks.startLive.mockResolvedValue({ status: "shown" });
  expect(await startPassLive({ sessionId: "p1", startedAt: 1000, balance: null, stepsPerMinute: 175.6, minutesPerKm: 2.4 })).toBe("shown");
  expect(mocks.startLive).toHaveBeenCalledWith({ sessionId: "p1", startedAt: 1000, balance: -1, stepsPerMinute: 175, minutesPerKm: 2 });
});

it("never throws when the app build lacks the lock screen pass", async () => {
  mocks.startLive.mockRejectedValue(new Error("not implemented"));
  mocks.updateLive.mockRejectedValue(new Error("not implemented"));
  mocks.endLive.mockRejectedValue(new Error("not implemented"));
  expect(await startPassLive({ sessionId: "p1", startedAt: 1, balance: 5, stepsPerMinute: 200, minutesPerKm: 2 })).toBe("unavailable");
  await expect(updatePassLive("p1", { steps: 3 })).resolves.toBeUndefined();
  await expect(endPassLive("p1", { minutes: 2, balance: 9 })).resolves.toBeUndefined();
});

it("leaves out what it does not know, so the phone keeps its own value", async () => {
  await updatePassLive("p1", { balance: 12 });
  expect(mocks.updateLive).toHaveBeenLastCalledWith({ sessionId: "p1", balance: 12 });
  await updatePassLive("p1", { steps: 120.7, fastSteps: -3 });
  expect(mocks.updateLive).toHaveBeenLastCalledWith({ sessionId: "p1", steps: 120, fastSteps: 0 });
  await endPassLive("p1", { minutes: 4, balance: 16 });
  expect(mocks.endLive).toHaveBeenLastCalledWith({ sessionId: "p1", minutes: 4, balance: 16 });
  await endPassLive("p1");
  expect(mocks.endLive).toHaveBeenLastCalledWith({ sessionId: "p1" });
});

it("tells the pass screen when Avsluta pass was tapped on the lock screen", async () => {
  const seen: (string | undefined)[] = [];
  const stop = onPassEndRequested((id) => seen.push(id));
  await vi.waitFor(() => expect(mocks.listener).toBeDefined());
  mocks.listener?.({ sessionId: "p1" });
  mocks.listener?.({});
  expect(seen).toEqual(["p1", undefined]);
  stop();
  expect(mocks.remove).toHaveBeenCalled();
});
