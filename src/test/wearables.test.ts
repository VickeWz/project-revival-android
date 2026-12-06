import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  classifySource, describeLastSync, rememberWatch, savedWatch, summarizeSources, watchGuides, type StepSample,
} from "@/lib/wearables";

// Local times, so the tests mean the same in every time zone.
const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).toISOString();
const now = new Date(2026, 11, 6, 15).getTime();
const sample = (source: Partial<StepSample>, value: number, start: string, end = start): StepSample => ({
  value, startDate: start, endDate: end, ...source,
});

const appleWatch = { sourceName: "Viktors Apple Watch", sourceId: "com.apple.health.5D2C" };
const iPhone = { sourceName: "Viktors iPhone", sourceId: "com.apple.health.81AA" };
const garminOnIPhone = { sourceName: "Connect", sourceId: "com.garmin.connect.mobile" };

describe("recognising a watch", () => {
  it("knows Apple Watch, Garmin and a renamed watch on iPhone, but not the phone itself", () => {
    expect(classifySource(appleWatch)).toEqual({ brand: "apple", isWatch: true });
    expect(classifySource(iPhone)).toEqual({ brand: null, isWatch: false });
    expect(classifySource(garminOnIPhone)).toEqual({ brand: "garmin", isWatch: true });
    expect(classifySource({ sourceName: "Min klocka", sourceId: "com.apple.health.11" })).toEqual({ brand: null, isWatch: true });
  });

  it("trusts what Health Connect says counted the steps", () => {
    expect(classifySource({ sourceId: "com.sec.android.app.shealth", sourceName: "samsung SM-S911B", deviceType: "phone" }))
      .toEqual({ brand: "samsung", isWatch: false });
    expect(classifySource({ sourceId: "com.sec.android.app.shealth", sourceName: "Galaxy Watch6", deviceType: "watch" }))
      .toEqual({ brand: "samsung", isWatch: true });
    expect(classifySource({ sourceId: "com.example.band", sourceName: "com.example.band", deviceType: "fitnessBand" }).isWatch).toBe(true);
    // Garmin's app without a device type still only ever saves what the watch counted.
    expect(classifySource({ sourceId: "com.garmin.android.apps.connectmobile", sourceName: "com.garmin.android.apps.connectmobile" }).isWatch).toBe(true);
    // Samsung Health without a device type may be the phone: not called a watch.
    expect(classifySource({ sourceId: "com.sec.android.app.shealth", sourceName: "com.sec.android.app.shealth" }).isWatch).toBe(false);
  });
});

describe("step sources", () => {
  it("adds up today's steps per source, puts watches first and names apps", () => {
    const sources = summarizeSources([
      sample(iPhone, 1200, at(6, 9), at(6, 9, 10)),
      sample(iPhone, 800, at(6, 14), at(6, 14, 20)),
      sample(appleWatch, 3000, at(6, 10), at(6, 11)),
      sample(appleWatch, 5000, at(5, 18), at(5, 19)),
      sample(garminOnIPhone, 2500, at(3, 8), at(3, 9)),
      sample({ sourceId: "android", sourceName: "android" }, 400, at(6, 12)),
      sample(iPhone, 50, "not a date"),
    ], now);
    expect(sources.map((source) => [source.name, source.isWatch, source.stepsToday])).toEqual([
      ["Viktors Apple Watch", true, 3000],
      ["Garmin (Connect)", true, 0],
      ["Viktors iPhone", false, 2000],
      ["Telefonen", false, 400],
    ]);
    expect(sources[0]!.lastAt).toBe(Date.parse(at(6, 11)));
  });

  it("says when a source last synced", () => {
    expect(describeLastSync(Date.parse(at(6, 14, 5)), now)).toBe("synkad kl. 14:05");
    expect(describeLastSync(Date.parse(at(5, 9, 30)), now)).toBe("synkad i går kl. 09:30");
    expect(describeLastSync(Date.parse(at(2, 9)), now)).toBe("synkad för 4 dagar sedan");
  });
});

describe("guides", () => {
  it("start with the most common watch for each phone and always have a way for other watches", () => {
    const ios = watchGuides("ios");
    const android = watchGuides("android");
    expect(ios[0]!.name).toBe("Apple Watch");
    expect(android[0]!.name).toBe("Samsung Galaxy Watch");
    for (const guides of [ios, android]) {
      expect(guides.at(-1)!.id).toBe("other");
      for (const guide of guides) expect(guide.steps.length).toBeGreaterThan(0);
    }
    expect(ios.find((guide) => guide.id === "garmin")!.steps.join(" ")).toContain("Apple Hälsa");
    expect(android.find((guide) => guide.id === "garmin")!.steps.join(" ")).toContain("Health Connect");
  });
});

describe("the watch found last", () => {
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
  });

  it("is remembered per account and forgotten when none is found", () => {
    const sources = summarizeSources([sample(iPhone, 10, at(6, 9)), sample(appleWatch, 10, at(6, 9))], now);
    expect(rememberWatch("child-1", sources)).toBe("Viktors Apple Watch");
    expect(savedWatch("child-1")).toBe("Viktors Apple Watch");
    expect(savedWatch("child-2")).toBeNull();
    expect(rememberWatch("child-1", sources.filter((source) => !source.isWatch))).toBeNull();
    expect(savedWatch("child-1")).toBeNull();
    stored.set("gamerun.watch.child-3", "{broken");
    expect(savedWatch("child-3")).toBeNull();
  });
});
