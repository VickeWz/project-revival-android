import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  platform: "ios",
  startUnlockLive: vi.fn(),
  endUnlockLive: vi.fn(),
  listeners: {} as { unlockEndRequested?: (data: { sessionId?: string }) => void; unlockEnded?: (data: { sessionId?: string }) => void },
  status: vi.fn(),
  endWindow: vi.fn(),
  endScreenTimeSession: vi.fn(),
  toast: { success: vi.fn(), plain: vi.fn() },
  role: "child",
}));
vi.mock("@capacitor/core", () => ({
  Capacitor: { getPlatform: () => mocks.platform, isPluginAvailable: () => true },
  registerPlugin: () => ({
    startUnlockLive: mocks.startUnlockLive,
    endUnlockLive: mocks.endUnlockLive,
    addListener: async (event: string, callback: (data: { sessionId?: string }) => void) => {
      const all = mocks.listeners as Record<string, typeof callback>;
      all[event] = callback;
      return { remove: () => delete all[event] };
    },
  }),
}));
vi.mock("@/services/screenTime", () => ({
  screenTimeAvailable: () => true,
  screenTimePlugin: { status: mocks.status },
  endWindow: mocks.endWindow,
  endScreenTimeSession: mocks.endScreenTimeSession,
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ profile: { id: "child-1", role: mocks.role } }) }));
vi.mock("sonner", () => ({ toast: Object.assign(mocks.toast.plain, { success: mocks.toast.success }) }));

import { UnlockLiveBridge } from "@/components/UnlockLiveBridge";
import { endUnlockLive, startUnlockLive } from "@/services/unlockLive";

const ID = "11111111-1111-4111-8111-111111111111";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.platform = "ios";
  mocks.role = "child";
  mocks.listeners = {};
  mocks.startUnlockLive.mockResolvedValue({ status: "shown" });
  mocks.endScreenTimeSession.mockResolvedValue({ refundedMinutes: 7, balance: 20 });
});
afterEach(cleanup);

it("starts the unlock on an iPhone's lock screen with whole numbers", async () => {
  expect(await startUnlockLive({ sessionId: ID, startedAt: 1, expiresAt: 2, minutes: 14.6, balance: -3 })).toBe("shown");
  expect(mocks.startUnlockLive).toHaveBeenCalledWith({ sessionId: ID, startedAt: 1, expiresAt: 2, minutes: 15, balance: -1 });
  await endUnlockLive(ID);
  expect(mocks.endUnlockLive).toHaveBeenCalledWith({ sessionId: ID });
});

it("leaves it to the phone on Android", async () => {
  mocks.platform = "android";
  expect(await startUnlockLive({ sessionId: ID, startedAt: 1, expiresAt: 2, minutes: 15, balance: 5 })).toBe("unavailable");
  await endUnlockLive();
  expect(mocks.startUnlockLive).not.toHaveBeenCalled();
  expect(mocks.endUnlockLive).not.toHaveBeenCalled();
});

it("never throws when the app build lacks it", async () => {
  mocks.startUnlockLive.mockRejectedValue(new Error("not implemented"));
  mocks.endUnlockLive.mockRejectedValue(new Error("not implemented"));
  expect(await startUnlockLive({ sessionId: ID, startedAt: 1, expiresAt: 2, minutes: 15, balance: 5 })).toBe("unavailable");
  await expect(endUnlockLive()).resolves.toBeUndefined();
});

it("iPhone: ends the running unlock when Avsluta och lås opened GameRun", async () => {
  mocks.status.mockResolvedValue({ sessionId: ID, expiresAt: Date.now() + 600_000 });
  render(<UnlockLiveBridge />);
  await vi.waitFor(() => expect(mocks.listeners.unlockEndRequested).toBeDefined());
  mocks.listeners.unlockEndRequested!({ sessionId: ID });
  await vi.waitFor(() => expect(mocks.toast.success).toHaveBeenCalledWith("Skärmtiden är avslutad", { description: "7 min tillbaka till ditt saldo." }));
  expect(mocks.endWindow).toHaveBeenCalledWith(ID);
  expect(mocks.endScreenTimeSession).toHaveBeenCalledWith(ID);
  expect(mocks.endUnlockLive).toHaveBeenCalledWith({ sessionId: ID });
});

it("iPhone: an old link for an unlock that is over only clears the lock screen", async () => {
  mocks.status.mockResolvedValue({ sessionId: ID, expiresAt: Date.now() - 1000 });
  render(<UnlockLiveBridge />);
  await vi.waitFor(() => expect(mocks.listeners.unlockEndRequested).toBeDefined());
  mocks.listeners.unlockEndRequested!({ sessionId: ID });
  await vi.waitFor(() => expect(mocks.endUnlockLive).toHaveBeenCalled());
  expect(mocks.endWindow).not.toHaveBeenCalled();
  expect(mocks.endScreenTimeSession).not.toHaveBeenCalled();
});

it("Android: gives back the minutes after the phone ended the unlock", async () => {
  mocks.platform = "android";
  mocks.endScreenTimeSession.mockRejectedValue(new Error("offline"));
  render(<UnlockLiveBridge />);
  await vi.waitFor(() => expect(mocks.listeners.unlockEnded).toBeDefined());
  expect(mocks.listeners.unlockEndRequested).toBeUndefined();
  mocks.listeners.unlockEnded!({ sessionId: ID });
  await vi.waitFor(() => expect(mocks.toast.plain).toHaveBeenCalledWith("Skärmtiden är avslutad", { description: "Minuterna som var kvar kommer tillbaka när du har internet." }));
  expect(mocks.endWindow).not.toHaveBeenCalled();
});

it("does nothing for a parent", async () => {
  mocks.role = "parent";
  render(<UnlockLiveBridge />);
  await new Promise((resolve) => setTimeout(resolve, 10));
  expect(Object.keys(mocks.listeners)).toEqual([]);
});
