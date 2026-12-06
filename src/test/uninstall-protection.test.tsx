import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ScreenTimeStatus } from "@/services/screenTime";

const mocks = vi.hoisted(() => ({ authorize: vi.fn(), status: null as unknown }));
vi.mock("@capacitor/core", () => ({
  Capacitor: { getPlatform: () => "android", isNativePlatform: () => true, isPluginAvailable: () => true },
  registerPlugin: () => ({}),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn(), from: vi.fn() } }));
// The parts of the card that need a signed-in child are not what this test is about.
vi.mock("@/components/AskParentTime", () => ({ AskParentTime: () => null }));
vi.mock("@/components/LockSettingsDrawer", () => ({ LockSettingsDrawer: () => null }));
vi.mock("@/hooks/useScreenTime", () => ({
  MAX_ACTIVATION: 120,
  useScreenTime: () => ({
    available: true, balance: 30, status: mocks.status, setStatus: vi.fn(), now: Date.now(), active: 0,
    nextDowntime: 0, untilDowntime: Infinity, maxMinutes: 30, pendingMinutes: null, busy: false, error: "",
    limits: [], syncError: "", syncedAt: 0, perform: vi.fn(), activate: vi.fn(), endUnlock: vi.fn(),
    authorize: mocks.authorize, openSettings: vi.fn(), lockScreenOpen: false, closeLockScreen: vi.fn(), budget: null,
  }),
}));

import { ScreenTimeControl } from "@/components/ScreenTimeControl";

function androidStatus(extra: Partial<ScreenTimeStatus>): ScreenTimeStatus {
  return {
    platform: "android", authorized: true, accessibilityEnabled: true, usageAccess: true, configured: true,
    lockMode: "all", selectionCount: 0, allowedCount: 1, needsAllowedApps: false, lockActive: true,
    deviceId: "device-1", expiresAt: 0, sessionId: "",
    ...extra,
  } as ScreenTimeStatus;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.authorize.mockResolvedValue(true);
});
afterEach(cleanup);

describe("protecting GameRun from being uninstalled (Android)", () => {
  it("asks for the last step until it is on, and opens it", () => {
    mocks.status = androidStatus({ uninstallProtected: false });
    render(<ScreenTimeControl />);
    expect(screen.getByText(/Steg 3 av 3/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Skydda GameRun" }));
    expect(mocks.authorize).toHaveBeenCalledTimes(1);
    // The unlock still works meanwhile.
    expect(screen.getByRole("button", { name: /Lås upp/ })).toBeInTheDocument();
  });

  it("says nothing once it is on, or on a build that does not report it", () => {
    mocks.status = androidStatus({ uninstallProtected: true });
    render(<ScreenTimeControl />);
    expect(screen.queryByRole("button", { name: "Skydda GameRun" })).not.toBeInTheDocument();
    cleanup();
    mocks.status = androidStatus({});
    render(<ScreenTimeControl />);
    expect(screen.queryByRole("button", { name: "Skydda GameRun" })).not.toBeInTheDocument();
  });

  it("counts three steps while the lock is being turned on", () => {
    mocks.status = androidStatus({ authorized: false, accessibilityEnabled: true, usageAccess: false, uninstallProtected: false });
    render(<ScreenTimeControl />);
    expect(screen.getByRole("button", { name: "Slå på användningsåtkomst" })).toBeInTheDocument();
    expect(screen.getByText(/^Steg 2 av 3\./)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Skydda GameRun" })).not.toBeInTheDocument();
  });
});
