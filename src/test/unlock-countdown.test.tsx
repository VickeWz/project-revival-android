import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ endWindow: vi.fn(), rpc: vi.fn() }));
vi.mock("@capacitor/core", () => ({
  Capacitor: { getPlatform: () => "android", isPluginAvailable: () => true },
  registerPlugin: () => ({ endWindow: mocks.endWindow }),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: mocks.rpc, from: vi.fn() } }));

import { EndUnlockButton } from "@/components/EndUnlockButton";
import { useSecondTicker } from "@/hooks/useSecondTicker";
import { formatCountdown, msUntilNextSecond, remainingSeconds, unusedMinutes } from "@/lib/screen-time";
import { endScreenTimeSession, endWindow } from "@/services/screenTime";

const START = new Date("2026-12-05T10:00:00.300Z").getTime();

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("countdown arithmetic", () => {
  it("waits exactly until the shown second changes", () => {
    expect(msUntilNextSecond(START + 2700, START)).toBe(700);
    expect(msUntilNextSecond(START + 3000, START)).toBe(1000);
    expect(msUntilNextSecond(START, START)).toBe(0);
    expect(msUntilNextSecond(START - 50, START)).toBe(0);
  });

  it("formats minutes and hours", () => {
    expect(formatCountdown(0)).toBe("0:00");
    expect(formatCountdown(65)).toBe("1:05");
    expect(formatCountdown(59 * 60 + 59)).toBe("59:59");
    expect(formatCountdown(3600 + 4 * 60 + 5)).toBe("1:04:05");
  });

  it("gives back only whole unused minutes", () => {
    expect(unusedMinutes(START + 10.5 * 60_000, START)).toBe(10);
    expect(unusedMinutes(START + 59_000, START)).toBe(0);
    expect(unusedMinutes(START - 1, START)).toBe(0);
  });
});

describe("useSecondTicker", () => {
  it("shows every second once, in order, and stops at zero without leaving a timer", () => {
    vi.useFakeTimers();
    vi.setSystemTime(START);
    const endsAt = START + 2700;
    const shown: number[] = [];
    renderHook(() => useSecondTicker(endsAt, (now) => shown.push(remainingSeconds(endsAt, now))));
    expect(shown).toEqual([3]);
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(shown).toEqual([3, 2, 1, 0]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("follows the real clock after the app was paused, instead of counting ticks", () => {
    vi.useFakeTimers();
    vi.setSystemTime(START);
    const endsAt = START + 10_000;
    const shown: number[] = [];
    renderHook(() => useSecondTicker(endsAt, (now) => shown.push(remainingSeconds(endsAt, now))));
    // Six seconds pass while no timer runs (the app was in the background).
    vi.setSystemTime(START + 6_200);
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(shown).toEqual([10, 4]);
    act(() => { vi.advanceTimersByTime(1_000); });
    expect(shown).toEqual([10, 4, 3]);
  });

  it("cleans up its timer and listener when the component goes away or the unlock changes", () => {
    vi.useFakeTimers();
    vi.setSystemTime(START);
    const removed = vi.spyOn(document, "removeEventListener");
    const onTick = vi.fn();
    const { rerender, unmount } = renderHook(({ endsAt }) => useSecondTicker(endsAt, onTick), {
      initialProps: { endsAt: START + 60_000 },
    });
    expect(vi.getTimerCount()).toBe(1);
    // Ended early: the end time becomes now, so nothing more is scheduled.
    rerender({ endsAt: START });
    expect(vi.getTimerCount()).toBe(0);
    rerender({ endsAt: START + 30_000 });
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    expect(removed).toHaveBeenCalledWith("visibilitychange", expect.any(Function));
    const calls = onTick.mock.calls.length;
    act(() => { vi.advanceTimersByTime(5_000); });
    expect(onTick).toHaveBeenCalledTimes(calls);
  });
});

describe("ending an unlock early", () => {
  it("asks first and says how many minutes go back", () => {
    const onEnd = vi.fn();
    render(<EndUnlockButton expiresAt={Date.now() + 10.5 * 60_000} busy={false} onEnd={onEnd} />);
    fireEvent.click(screen.getByRole("button", { name: "Avsluta och lås" }));
    expect(screen.getByText(/10 min som är kvar går tillbaka till ditt saldo/)).toBeInTheDocument();
    expect(onEnd).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Avsluta och lås" }));
    expect(onEnd).toHaveBeenCalledOnce();
  });

  it("can be cancelled", () => {
    const onEnd = vi.fn();
    render(<EndUnlockButton expiresAt={Date.now() + 5 * 60_000} busy={false} onEnd={onEnd} />);
    fireEvent.click(screen.getByRole("button", { name: "Avsluta och lås" }));
    fireEvent.click(screen.getByRole("button", { name: "Fortsätt" }));
    expect(onEnd).not.toHaveBeenCalled();
  });

  it("locks on the phone, and tells an old app build to update", async () => {
    mocks.endWindow.mockResolvedValueOnce({ sessionId: "s1", expiresAt: 0 });
    await expect(endWindow("s1")).resolves.toMatchObject({ sessionId: "s1" });
    expect(mocks.endWindow).toHaveBeenCalledWith({ sessionId: "s1" });
    mocks.endWindow.mockRejectedValueOnce({ code: "UNIMPLEMENTED", message: "endWindow is not implemented on android" });
    await expect(endWindow("s1")).rejects.toThrow("Uppdatera GameRun-appen");
  });

  it("gets the unused minutes back from the database, and copes with a database without it", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: { refunded_minutes: 12, balance: 40, ended_at: "2026-12-05T10:00:00Z" }, error: null });
    await expect(endScreenTimeSession("s1")).resolves.toEqual({ refundedMinutes: 12, balance: 40 });
    expect(mocks.rpc).toHaveBeenCalledWith("end_screen_time_session", { p_id: "s1" });
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "PGRST202", message: "Could not find the function" } });
    await expect(endScreenTimeSession("s1")).resolves.toBeNull();
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "500", message: "Offline" } });
    await expect(endScreenTimeSession("s1")).rejects.toBeTruthy();
  });
});
