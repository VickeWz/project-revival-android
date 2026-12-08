import { afterEach, describe, expect, it, vi } from "vitest";
import {
  addStepSample,
  countableSteps,
  fastStepsByDay,
  fastStepsOn,
  movingTooFast,
  parseFastStretches,
  recordFastSteps,
  splitByDay,
  stepsInStretches,
} from "@/lib/pass-speed";

const at = (time: string) => new Date(`2026-12-08T${time}`).getTime();

afterEach(() => vi.restoreAllMocks());

describe("parseFastStretches", () => {
  it("reads start, end pairs, sorts them and merges overlaps", () => {
    expect(parseFastStretches([5000, 9000, 1000, 2000, 8000, 12000])).toEqual([
      { start: 1000, end: 2000 },
      { start: 5000, end: 12000 },
    ]);
  });

  it("drops malformed input", () => {
    expect(parseFastStretches(undefined)).toEqual([]);
    expect(parseFastStretches("1,2")).toEqual([]);
    expect(parseFastStretches([1000, 500, "a", 3, NaN, 9, 4000])).toEqual([]);
  });
});

describe("movingTooFast", () => {
  const car = [{ start: at("10:00:00"), end: at("10:00:30") }];

  it("is true while a fast stretch of a few seconds has just ended", () => {
    expect(movingTooFast(car, at("10:00:31"))).toBe(true);
    expect(movingTooFast(car, at("10:00:50"))).toBe(true);
  });

  it("goes away when the child slows down", () => {
    expect(movingTooFast(car, at("10:00:51"))).toBe(false);
    expect(movingTooFast([], at("10:00:31"))).toBe(false);
  });

  it("ignores a single GPS jump", () => {
    expect(movingTooFast([{ start: at("10:00:00"), end: at("10:00:02") }], at("10:00:03"))).toBe(false);
  });
});

describe("stepsInStretches", () => {
  // 0 steps at 10:00, 600 at 10:05, 600 at 10:10 (sitting in a car), 1200 at 10:15.
  const samples = [
    { at: at("10:00:00"), steps: 0 },
    { at: at("10:05:00"), steps: 600 },
    { at: at("10:10:00"), steps: 600 },
    { at: at("10:15:00"), steps: 1200 },
  ];

  it("counts the steps between the readings around each stretch", () => {
    expect(stepsInStretches(samples, [{ start: at("10:05:00"), end: at("10:10:00") }])).toBe(0);
    expect(stepsInStretches(samples, [{ start: at("10:02:30"), end: at("10:05:00") }])).toBe(300);
    expect(stepsInStretches(samples, [
      { start: at("10:00:00"), end: at("10:01:00") },
      { start: at("10:14:00"), end: at("10:20:00") },
    ])).toBe(120 + 120);
  });

  it("is 0 without readings", () => {
    expect(stepsInStretches([], [{ start: 1, end: 2 }])).toBe(0);
  });
});

describe("splitByDay and fastStepsByDay", () => {
  const lateRide = { start: new Date("2026-12-07T23:50:00").getTime(), end: new Date("2026-12-08T00:10:00").getTime() };

  it("cuts a stretch at local midnight", () => {
    expect(splitByDay([lateRide])).toEqual([
      { day: "2026-12-07", start: lateRide.start, end: new Date("2026-12-08T00:00:00").getTime() },
      { day: "2026-12-08", start: new Date("2026-12-08T00:00:00").getTime(), end: lateRide.end },
    ]);
  });

  it("reads the steps of each piece inside the pass, per day", async () => {
    const readSteps = vi.fn(async (start: Date, end: Date) => (end.getTime() - start.getTime()) / 60000);
    const pass = { start: new Date("2026-12-07T23:55:00"), end: new Date("2026-12-08T00:05:00") };
    expect(await fastStepsByDay([lateRide], pass, readSteps)).toEqual({ "2026-12-07": 5, "2026-12-08": 5 });
    expect(readSteps).toHaveBeenCalledTimes(2);
  });

  it("reads nothing when the pass had no fast stretch", async () => {
    const readSteps = vi.fn();
    expect(await fastStepsByDay([], { start: new Date(), end: new Date() }, readSteps)).toEqual({});
    expect(readSteps).not.toHaveBeenCalled();
  });
});

describe("fast steps per day", () => {
  const now = new Date("2026-12-08T12:00:00");

  it("leaves a pass's fast steps out of the day's everyday steps, once per pass", () => {
    recordFastSteps("kid-a", "pass-1", { "2026-12-08": 800 }, now);
    // A retried save of the same pass does not add them again.
    recordFastSteps("kid-a", "pass-1", { "2026-12-08": 800 }, now);
    recordFastSteps("kid-a", "pass-2", { "2026-12-08": 200, "2026-12-07": 50 }, now);
    expect(fastStepsOn("kid-a", "2026-12-08")).toBe(1000);
    expect(fastStepsOn("kid-a", "2026-12-07")).toBe(50);
    expect(countableSteps("kid-a", "2026-12-08", 5000)).toBe(4000);
    expect(countableSteps("kid-a", "2026-12-08", 600)).toBe(0);
    expect(countableSteps("kid-a", "2026-12-06", 5000)).toBe(5000);
    // Other accounts are not affected.
    expect(countableSteps("kid-b", "2026-12-08", 5000)).toBe(5000);
    expect(JSON.parse(localStorage.getItem("gamerun.fastSteps.kid-a") ?? "{}")["2026-12-08"]).toEqual({ "pass-1": 800, "pass-2": 200 });
  });

  it("drops days older than a week", () => {
    recordFastSteps("kid-c", "pass-old", { "2026-11-20": 300 }, now);
    recordFastSteps("kid-c", "pass-1", { "2026-12-02": 100 }, new Date("2026-12-02T12:00:00"));
    expect(fastStepsOn("kid-c", "2026-11-20")).toBe(0);
    recordFastSteps("kid-c", "pass-2", { "2026-12-08": 10 }, now);
    expect(fastStepsOn("kid-c", "2026-12-02")).toBe(100);
    recordFastSteps("kid-c", "pass-3", { "2026-12-08": 10 }, new Date("2026-12-10T12:00:00"));
    expect(fastStepsOn("kid-c", "2026-12-02")).toBe(0);
  });

  it("reads what an earlier app run saved, and keeps working when storage fails", () => {
    localStorage.setItem("gamerun.fastSteps.kid-d", JSON.stringify({ "2026-12-08": { p: 70, bad: "x" }, nonsense: 5 }));
    expect(fastStepsOn("kid-d", "2026-12-08")).toBe(70);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("full"); });
    recordFastSteps("kid-e", "pass-1", { "2026-12-08": 400 }, now);
    expect(fastStepsOn("kid-e", "2026-12-08")).toBe(400);
  });
});

describe("addStepSample", () => {
  it("keeps the readings in order and never lets the count go back", () => {
    const samples = [{ at: 0, steps: 0 }];
    addStepSample(samples, 1000, 10);
    addStepSample(samples, 2000, 8);
    addStepSample(samples, 1500, 50);
    expect(samples).toEqual([{ at: 0, steps: 0 }, { at: 1000, steps: 10 }, { at: 2000, steps: 10 }]);
  });

  it("thins out the readings of a very long pass", () => {
    let samples = [{ at: 0, steps: 0 }];
    for (let second = 1; second <= 20_000; second++) samples = addStepSample(samples, second * 1000, second);
    expect(samples.length).toBeLessThanOrEqual(20_000);
    expect(samples[samples.length - 1]).toEqual({ at: 20_000_000, steps: 20_000 });
  });
});
