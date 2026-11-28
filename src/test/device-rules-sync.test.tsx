import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ScreenTimeStatus } from "@/services/screenTime";
import { useState } from "react";

const mocks = vi.hoisted(() => ({
  platform: "android", enabled: true, limitError: false, event: () => {},
  setDowntime: vi.fn(), setLockTimes: vi.fn(), setLimits: vi.fn(), setAppRules: vi.fn(),
}));
vi.mock("@capacitor/core", () => ({ Capacitor: { getPlatform: () => mocks.platform } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  from: (table: string) => ({ select: () => ({ eq: () => Promise.resolve(table === "downtime_schedules"
    ? { data: [{ start_time: "21:00", end_time: "07:00", days_enabled: ["Sat"], is_enabled: mocks.enabled }], error: null }
    : { data: [{ id: "lists", app_name: "Aldrig öppna", daily_limit_minutes: 0, is_enabled: true, category: "block", app_packages: ["com.zhiliaoapp.musically"] }], error: mocks.limitError ? new Error("limit read failed") : null }) }) }),
  channel: () => {
    const channel = { on: (_type: string, _filter: unknown, callback: () => void) => { mocks.event = callback; return channel; }, subscribe: () => channel };
    return channel;
  }, removeChannel: vi.fn(),
} }));
vi.mock("@/services/screenTime", () => ({ screenTimePlugin: { setDowntime: mocks.setDowntime, setLockTimes: mocks.setLockTimes, setLimits: mocks.setLimits, setAppRules: mocks.setAppRules } }));
import { useDeviceRules } from "@/hooks/useDeviceRules";

const initial: ScreenTimeStatus = { authorized: true, selectionCount: 1, lockMode: "all", deviceId: "device-1", expiresAt: 0, sessionId: "", configured: true, downtimeJson: "[]", limitsJson: "[]" };
function useSyncedRules(start: ScreenTimeStatus = initial) {
  const [status, setStatus] = useState(start);
  return useDeviceRules("child-1", status, setStatus);
}

describe("child receives the parents' skärmfri tid", () => {
  beforeEach(() => {
    vi.clearAllMocks(); mocks.platform = "android"; mocks.enabled = true; mocks.limitError = false;
    mocks.setLockTimes.mockImplementation(async ({ json }: { json: string }) => ({ ...initial, lockTimesJson: json }));
    mocks.setDowntime.mockImplementation(async ({ json }: { json: string }) => ({ ...initial, downtimeJson: json }));
    mocks.setLimits.mockResolvedValue(initial);
    mocks.setAppRules.mockImplementation(async ({ json }: { json: string }) => ({ ...initial, appRulesJson: json }));
  });
  afterEach(cleanup);

  it("sends the times to Android, and an empty list when a parent turns it off, without restarting app limits", async () => {
    renderHook(() => useSyncedRules());
    await waitFor(() => expect(mocks.setLockTimes).toHaveBeenCalledWith({ json: '[{"weekdays":[7],"start":1260,"end":420}]' }));
    mocks.enabled = false;
    mocks.event();
    await waitFor(() => expect(mocks.setLockTimes).toHaveBeenCalledWith({ json: "[]" }));
    expect(mocks.setDowntime).not.toHaveBeenCalled();
    expect(mocks.setLimits).not.toHaveBeenCalled();
    // "Aldrig öppna" reaches the Android lock, and is not sent as a daily limit.
    expect(mocks.setAppRules).toHaveBeenCalledWith({ json: '{"allow":[],"block":["com.zhiliaoapp.musically"]}' });
  });

  it("applies the times even when the app-limit read fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.limitError = true;
    renderHook(() => useSyncedRules());
    await waitFor(() => expect(mocks.setLockTimes).toHaveBeenCalledTimes(1));
    expect(mocks.setLimits).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it("clears old downtime rules once and leaves the times out on iPhone", async () => {
    mocks.platform = "ios";
    renderHook(() => useSyncedRules({ ...initial, downtimeJson: '[{"weekdays":[7],"start":1260,"end":420}]' }));
    await waitFor(() => expect(mocks.setDowntime).toHaveBeenCalledWith({ json: "[]" }));
    expect(mocks.setLockTimes).not.toHaveBeenCalled();
    expect(mocks.setAppRules).not.toHaveBeenCalled();
  });
});
