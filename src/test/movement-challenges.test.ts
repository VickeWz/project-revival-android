import { describe, expect, it } from "vitest";
import {
  DEFAULT_CHALLENGES,
  completedByPass,
  formatProgress,
  groupByPeriod,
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

  it("has fifteen challenges with their own ids, rewards the database accepts and today's first", () => {
    expect(DEFAULT_CHALLENGES).toHaveLength(15);
    expect(new Set(DEFAULT_CHALLENGES.map((challenge) => challenge.id)).size).toBe(15);
    for (const challenge of DEFAULT_CHALLENGES) {
      expect(challenge.rewardMinutes).toBeGreaterThanOrEqual(1);
      expect(challenge.rewardMinutes).toBeLessThanOrEqual(120);
      expect(challenge.target).toBeGreaterThan(0);
    }
    // A streak can never be longer than the week it is counted in.
    for (const streak of DEFAULT_CHALLENGES.filter((challenge) => challenge.kind === "streak")) expect(streak.target).toBeLessThanOrEqual(7);
    const periods = DEFAULT_CHALLENGES.map((challenge) => challenge.period);
    expect(periods.lastIndexOf("day")).toBeLessThan(periods.indexOf("week"));
  });

  it("groups the list into today's and this week's, keeping the order", () => {
    const groups = groupByPeriod(withoutProgress(DEFAULT_CHALLENGES));
    expect(groups.map((group) => group.label)).toEqual(["I dag", "Den här veckan"]);
    expect(groups[0]!.challenges.map((challenge) => challenge.id)).toEqual(["dag-1km", "dag-2km", "dag-3km", "dag-2pass"]);
    expect(groups[1]!.challenges).toHaveLength(11);
    expect(groupByPeriod([byId("vecka-5km")]).map((group) => group.period)).toEqual(["week"]);
    expect(groupByPeriod([])).toEqual([]);
  });

  it("counts the new kinds of challenges like the old ones", () => {
    // Two passes today: only passes of at least 500 m count.
    expect(liveProgress(byId("dag-2pass", { progress: 1 }), 499)).toBe(1);
    expect(liveProgress(byId("dag-2pass", { progress: 1 }), 500)).toBe(2);
    expect(formatProgress(byId("dag-2pass"), 1)).toBe("1 av 2 pass");
    // A whole week needs seven days with 500 m.
    expect(formatProgress(byId("alla-dagar"), 4)).toBe("4 av 7 dagar");
    expect(liveProgress(byId("alla-dagar", { progress: 6, todayMeters: 0, progressWithToday: 7 }), 500)).toBe(7);
    expect(formatProgress(byId("langpass-10km"), 6400)).toBe("6,4 av 10 km");
  });
});
