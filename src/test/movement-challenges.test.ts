import { describe, expect, it } from "vitest";
import {
  DEFAULT_CHALLENGES,
  completedByPass,
  formatProgress,
  liveProgress,
  parseChallenges,
  withoutProgress,
  type ChallengeProgress,
} from "@/lib/movement-challenges";

const byId = (id: string, saved: Partial<ChallengeProgress> = {}): ChallengeProgress => ({
  ...withoutProgress(DEFAULT_CHALLENGES).find((challenge) => challenge.id === id)!,
  ...saved,
});

describe("movement challenges", () => {
  it("adds the running pass to each kind of challenge", () => {
    expect(liveProgress(byId("vecka-5km", { progress: 3200 }), 900)).toBe(4100);
    // A pass counts for "Tre pass" only once it reaches 1 km.
    expect(liveProgress(byId("vecka-3pass", { progress: 1 }), 999)).toBe(1);
    expect(liveProgress(byId("vecka-3pass", { progress: 1 }), 1000)).toBe(2);
    // Långpass is the longest single pass, not the sum.
    expect(liveProgress(byId("langpass-3km", { progress: 2500 }), 1200)).toBe(2500);
    expect(liveProgress(byId("langpass-3km", { progress: 2500 }), 3100)).toBe(3100);
    // Three days in a row: today counts once today's passes reach 1 km together.
    const streak = byId("tre-dagar", { progress: 2, todayMeters: 400, progressWithToday: 3 });
    expect(liveProgress(streak, 500)).toBe(2);
    expect(liveProgress(streak, 600)).toBe(3);
  });

  it("names the progress in km, passes or days", () => {
    expect(formatProgress(byId("vecka-5km"), 3250)).toBe("3,2 av 5 km");
    expect(formatProgress(byId("vecka-5km"), 7000)).toBe("5 av 5 km");
    expect(formatProgress(byId("dag-1km"), 0)).toBe("0 av 1 km");
    expect(formatProgress(byId("vecka-3pass"), 1)).toBe("1 av 3 pass");
    expect(formatProgress(byId("tre-dagar"), 2)).toBe("2 av 3 dagar");
  });

  it("knows which challenges the pass completes, but not those already done", () => {
    const challenges = [
      byId("dag-1km", { progress: 300 }),
      byId("vecka-5km", { progress: 4500 }),
      byId("vecka-10km", { progress: 4500 }),
      byId("langpass-3km", { progress: 3000, rewarded: true }),
    ];
    expect(completedByPass(challenges, 800).map((challenge) => challenge.id)).toEqual(["dag-1km", "vecka-5km"]);
    expect(completedByPass(challenges, 0)).toEqual([]);
  });

  it("reads the database's list and leaves out broken rows", () => {
    const parsed = parseChallenges([
      { id: "vecka-5km", title: "5 km på en vecka", description: "…", period: "week", kind: "distance", target: 5000, min_meters: 0, reward_minutes: 20, progress: 1234.6, today_meters: 0, progress_with_today: 1, rewarded: false },
      { id: "okänd", title: "Okänd", period: "month", kind: "distance", target: 5 },
      { id: "noll", title: "Noll", period: "day", kind: "passes", target: 0 },
      null,
    ]);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toMatchObject({ id: "vecka-5km", progress: 1234, rewardMinutes: 20, rewarded: false });
    expect(parseChallenges(null)).toEqual([]);
  });
});
