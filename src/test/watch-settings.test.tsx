import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { StepSource } from "@/lib/wearables";

const mocks = vi.hoisted(() => ({
  platform: "ios",
  available: true,
  read: vi.fn(),
  allow: vi.fn(),
}));
vi.mock("@capacitor/core", () => ({ Capacitor: { getPlatform: () => mocks.platform, isNativePlatform: () => mocks.available } }));
vi.mock("@/services/wearables", () => ({ readStepSources: mocks.read, stepSourcesAvailable: () => mocks.available }));
vi.mock("@/services/healthKit", () => ({ healthKitService: { requestAuthorization: mocks.allow } }));

import { WatchRow } from "@/components/settings/WatchSettings";
import { savedWatch } from "@/lib/wearables";

const source = (name: string, isWatch: boolean, stepsToday: number): StepSource => ({
  id: name, name, brand: null, isWatch, stepsToday, lastAt: Date.now(),
});

// A plain in-memory localStorage (this Node has none in tests).
const stored = new Map<string, string>();
beforeEach(() => {
  vi.clearAllMocks();
  mocks.platform = "ios";
  mocks.available = true;
  stored.clear();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
    clear: () => stored.clear(),
  });
});

const open = () => {
  render(<ul><WatchRow profileId="child-1" /></ul>);
  fireEvent.click(screen.getByRole("button", { name: /Smartklocka/ }));
};

describe("Inställningar → Smartklocka", () => {
  it("finds the watch in Hälsa, shows today's steps and names it on the row", async () => {
    mocks.read.mockResolvedValue([source("Viktors Apple Watch", true, 4210), source("Viktors iPhone", false, 1800)]);
    open();
    const list = await screen.findByRole("list", { name: "Källor för steg" });
    expect(within(list).getByText("Viktors Apple Watch")).toBeInTheDocument();
    expect(within(list).getByText(/4\s210 steg i dag · synkad kl\./)).toBeInTheDocument();
    expect(within(list).getAllByText("Klocka")).toHaveLength(1);
    expect(savedWatch("child-1")).toBe("Viktors Apple Watch");
    expect(screen.getByRole("button", { name: /Viktors Apple Watch · stegen räknas/, hidden: true })).toBeInTheDocument();
  });

  it("says when no watch saved steps, and shows how to connect one", async () => {
    mocks.read.mockResolvedValue([source("Viktors iPhone", false, 1800)]);
    open();
    expect(await screen.findByText("Ingen klocka har sparat steg i Hälsa de senaste 7 dagarna.")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Så kopplar du Apple Watch" })).toHaveTextContent("appen Watch");
    fireEvent.click(screen.getByRole("button", { name: "Garmin" }));
    expect(screen.getByRole("button", { name: "Garmin" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("list", { name: "Så kopplar du Garmin" })).toHaveTextContent("Apple Hälsa");
  });

  it("asks for Hälsa when it cannot read steps, then looks again", async () => {
    mocks.read.mockResolvedValueOnce(null).mockResolvedValueOnce([source("Viktors Apple Watch", true, 10)]);
    mocks.allow.mockResolvedValue(true);
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Tillåt Hälsa" }));
    expect(mocks.allow).toHaveBeenCalledWith({ prompt: true });
    expect(await screen.findByText("Viktors Apple Watch")).toBeInTheDocument();
    expect(mocks.read).toHaveBeenCalledTimes(2);
  });

  it("talks about Health Connect and Galaxy Watch on Android", async () => {
    mocks.platform = "android";
    mocks.read.mockResolvedValue([]);
    open();
    expect(await screen.findByText(/Hittade inga steg alls i Health Connect/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Samsung Galaxy Watch" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("list", { name: "Så kopplar du Samsung Galaxy Watch" })).toHaveTextContent("Samsung Health");
  });

  it("only explains in a browser", async () => {
    mocks.available = false;
    open();
    expect(await screen.findByText("Klockor letas upp i GameRun-appen på telefonen.")).toBeInTheDocument();
    expect(mocks.read).not.toHaveBeenCalled();
  });
});
