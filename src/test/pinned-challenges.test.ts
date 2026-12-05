import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getPinned, setPinned, subscribePinned, togglePinned, usePinnedChallenges } from "@/lib/pinned-challenges";

// A plain in-memory localStorage (this Node has none in tests).
const stored = new Map<string, string>();
beforeEach(() => {
  stored.clear();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
    clear: () => stored.clear(),
  });
  for (const id of ["child-1", "child-2"]) setPinned(id, []);
});

describe("pinned challenges", () => {
  it("pins and unpins, per account, and keeps them in storage", () => {
    togglePinned("child-1", "vecka-5km");
    togglePinned("child-1", "dag-1km");
    expect(getPinned("child-1")).toEqual(["vecka-5km", "dag-1km"]);
    expect(getPinned("child-2")).toEqual([]);
    togglePinned("child-1", "vecka-5km");
    expect(getPinned("child-1")).toEqual(["dag-1km"]);
    expect(JSON.parse(localStorage.getItem("gamerun.pinnedChallenges.child-1") ?? "[]")).toEqual(["dag-1km"]);
  });

  it("gives the same list until it changes", () => {
    setPinned("child-1", ["a", "a", "b"]);
    const first = getPinned("child-1");
    expect(first).toEqual(["a", "b"]);
    expect(getPinned("child-1")).toBe(first);
    expect(getPinned(undefined)).toEqual([]);
  });

  it("reads pins saved by an earlier app start, and ignores broken ones", () => {
    stored.set("gamerun.pinnedChallenges.earlier", JSON.stringify(["x", 3, null, "x"]));
    expect(getPinned("earlier")).toEqual(["x"]);
    stored.set("gamerun.pinnedChallenges.broken", "not json");
    expect(getPinned("broken")).toEqual([]);
  });

  it("still holds pins when storage cannot be used", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => { throw new Error("blocked"); },
      setItem: () => { throw new Error("blocked"); },
    });
    togglePinned("child-1", "tre-dagar");
    expect(getPinned("child-1")).toEqual(["tre-dagar"]);
  });

  it("tells every screen at once, and stops when a screen goes away", () => {
    const listener = vi.fn();
    const stop = subscribePinned(listener);
    togglePinned("child-1", "dag-1km");
    expect(listener).toHaveBeenCalledOnce();
    stop();
    togglePinned("child-1", "dag-1km");
    expect(listener).toHaveBeenCalledOnce();
  });

  it("keeps two screens in step", () => {
    const tjana = renderHook(() => usePinnedChallenges("child-1"));
    const pass = renderHook(() => usePinnedChallenges("child-1"));
    act(() => tjana.result.current.toggle("langpass-3km"));
    expect(pass.result.current.pinned).toEqual(["langpass-3km"]);
    act(() => pass.result.current.toggle("langpass-3km"));
    expect(tjana.result.current.pinned).toEqual([]);
  });
});
