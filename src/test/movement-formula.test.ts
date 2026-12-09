import { describe, expect, it } from "vitest";
import {
  DEFAULT_DAILY_STEPS_MAX_MINUTES,
  NO_DAILY_STEPS_CAP,
  ageChoiceFor,
  ageFromBirthYear,
  ageLabel,
  ageText,
  birthYearChoices,
  birthYearForAge,
  childAgeChoices,
  dailyStepMinutes,
  describeDailyCap,
  describeExample,
  describeKm,
  describeSteps,
  exampleWalkMinutes,
  formulaForAge,
  minutesForPoints,
  movementFormula,
  nextPassMinute,
  parseMovementSettings,
  passMinutes,
  passPoints,
  passRate,
  pointsForMinutes,
  verifiedPass,
} from "@/lib/movement-formula";
import { stepsToNextMinute } from "@/lib/pass-metrics";

const now = new Date("2026-06-01T12:00:00+02:00");
const atAge = (age: number) =>
  movementFormula({ birthYear: birthYearForAge(age, now), stepsPerMinute: null, minutesPerKm: null, dailyStepsMaxMinutes: null }, now);

describe("a formula for every age", () => {
  it("has its own numbers for each age from 8 to 18", () => {
    const table = Array.from({ length: 11 }, (_, index) => [8 + index, formulaForAge(8 + index)]);
    expect(Object.fromEntries(table)).toEqual({
      8: { stepsPerMinute: 130, minutesPerKm: 3 },
      9: { stepsPerMinute: 140, minutesPerKm: 3 },
      10: { stepsPerMinute: 150, minutesPerKm: 3 },
      11: { stepsPerMinute: 160, minutesPerKm: 3 },
      12: { stepsPerMinute: 175, minutesPerKm: 2 },
      13: { stepsPerMinute: 190, minutesPerKm: 2 },
      14: { stepsPerMinute: 205, minutesPerKm: 2 },
      15: { stepsPerMinute: 220, minutesPerKm: 2 },
      16: { stepsPerMinute: 235, minutesPerKm: 1 },
      17: { stepsPerMinute: 250, minutesPerKm: 1 },
      18: { stepsPerMinute: 260, minutesPerKm: 1 },
    });
  });

  it("uses the nearest age outside 8 to 18, and 12 when the age is unknown", () => {
    expect(formulaForAge(5)).toEqual(formulaForAge(8));
    expect(formulaForAge(19)).toEqual(formulaForAge(18));
    expect(movementFormula(null, now)).toEqual({ age: null, stepsPerMinute: 175, minutesPerKm: 2, dailyStepsMaxMinutes: DEFAULT_DAILY_STEPS_MAX_MINUTES });
  });

  it("gives older children less for the same walk", () => {
    const thirty = [8, 10, 12, 14, 16, 18].map((age) => exampleWalkMinutes(atAge(age), 30));
    expect(thirty).toEqual([...thirty].sort((a, b) => b - a));
    expect(new Set(thirty).size).toBe(thirty.length);
  });

  it("counts the age from the birth year in Stockholm's calendar year", () => {
    expect(ageFromBirthYear(2016, now)).toBe(10);
    expect(ageFromBirthYear(null, now)).toBeNull();
    // 23:30 on New Year's Eve in UTC is already the new year in Stockholm.
    expect(ageFromBirthYear(2016, new Date("2026-12-31T23:30:00Z"))).toBe(11);
    expect(birthYearChoices(now)[0]).toBe(2021);
    expect(birthYearChoices(now)).toHaveLength(16);
  });

  it("turns the age given at signup into a birth year and back", () => {
    expect(childAgeChoices()).toEqual([5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
    expect(birthYearForAge(12, now)).toBe(2014);
    for (const age of childAgeChoices()) expect(ageFromBirthYear(birthYearForAge(age, now), now)).toBe(age);
  });

  it("shows 20 and older as 20+, with the same formula as 18", () => {
    expect(ageLabel(19)).toBe("19");
    expect(ageLabel(20)).toBe("20+");
    expect(ageText(23)).toBe("20+ år");
    expect(ageChoiceFor(23)).toBe(20);
    expect(ageChoiceFor(12)).toBe(12);
    expect(ageChoiceFor(null)).toBeNull();
    const adult = movementFormula({ birthYear: birthYearForAge(20, now), stepsPerMinute: null, minutesPerKm: null, dailyStepsMaxMinutes: null }, now);
    const eighteen = movementFormula({ birthYear: birthYearForAge(18, now), stepsPerMinute: null, minutesPerKm: null, dailyStepsMaxMinutes: null }, now);
    expect(adult.age).toBe(20);
    expect(adult.stepsPerMinute).toBe(eighteen.stepsPerMinute);
    expect(adult.minutesPerKm).toBe(eighteen.minutesPerKm);
  });

  it("uses the parent's own numbers before the age", () => {
    const formula = movementFormula({ birthYear: 2016, stepsPerMinute: 300, minutesPerKm: 0, dailyStepsMaxMinutes: 0 }, now);
    expect(formula).toEqual({ age: 10, stepsPerMinute: 300, minutesPerKm: 0, dailyStepsMaxMinutes: 0 });
    expect(describeSteps(formula)).toBe("300 steg = 1 poäng");
    expect(describeKm(formula)).toBe("Sträckan ger inga poäng");
    expect(describeDailyCap(formula)).toBe("Steg utanför pass ger ingen tid");
    expect(describeDailyCap({ ...formula, dailyStepsMaxMinutes: NO_DAILY_STEPS_CAP })).toBe("Steg utanför pass ger tid utan tak");
  });

  it("reads rows from before the database update as empty settings", () => {
    expect(parseMovementSettings({ minutes: 60 })).toEqual({ birthYear: null, stepsPerMinute: null, minutesPerKm: null, dailyStepsMaxMinutes: null });
    expect(parseMovementSettings(null).birthYear).toBeNull();
    expect(parseMovementSettings({ birth_year: 2014, steps_per_minute: 175, minutes_per_km: 4, daily_steps_max_minutes: 60 }))
      .toEqual({ birthYear: 2014, stepsPerMinute: 175, minutesPerKm: 4, dailyStepsMaxMinutes: 60 });
    expect(parseMovementSettings({ steps_per_minute: 0, minutes_per_km: 2.5 })).toMatchObject({ stepsPerMinute: null, minutesPerKm: null });
  });
});

describe("screen time grows the longer a pass goes on", () => {
  const ten = atAge(10);

  it("doubles the worth of a point after 40 points and stops growing at 80", () => {
    expect(minutesForPoints(0)).toBe(0);
    expect(minutesForPoints(20)).toBeCloseTo(33.14, 2);
    expect(minutesForPoints(40)).toBe(80);
    expect(minutesForPoints(80)).toBe(240);
    // After 80 points every point gives what it gave at 80 (4 × 1.39 minutes).
    expect(minutesForPoints(100)).toBeCloseTo(240 + 20 * 8 * Math.LN2, 9);
    expect(passRate(0)).toBe(1);
    expect(passRate(40)).toBe(2);
    expect(passRate(80)).toBe(4);
    expect(passRate(500)).toBe(4);
  });

  it("gives more per step the longer the walk (10 years, calm pace)", () => {
    expect(exampleWalkMinutes(ten, 30)).toBe(45);
    expect(exampleWalkMinutes(ten, 60)).toBe(117);
    expect(exampleWalkMinutes(ten, 90)).toBe(229);
    expect(describeExample(ten)).toBe("30 min promenad ger 45 min, 60 min ger 117 min");
  });

  it("counts steps and km as points", () => {
    // 1 km in 15 minutes, 1 500 steps: 10 points for the steps + 3 for the km = 13 points, 20 minutes.
    const pass = verifiedPass(1500, 1000, 900);
    expect(pass).toEqual({ steps: 1500, meters: 1000 });
    expect(passPoints(ten, pass)).toBe(13);
    expect(passMinutes(ten, pass)).toBe(20);
  });

  it("finds the exact whole minutes at the edges", () => {
    // 40 and 80 points at 150 steps a point.
    expect(passMinutes(ten, { steps: 6000, meters: 0 })).toBe(80);
    expect(passMinutes(ten, { steps: 5999, meters: 0 })).toBe(79);
    expect(passMinutes(ten, { steps: 12000, meters: 0 })).toBe(240);
    expect(passMinutes(ten, { steps: 15000, meters: 0 })).toBe(350);
    // The first minute needs 0.72 points: 108 steps.
    expect(passMinutes(ten, { steps: 107, meters: 0 })).toBe(0);
    expect(passMinutes(ten, { steps: 108, meters: 0 })).toBe(1);
    for (const minutes of [1, 2, 10, 79, 80, 81, 239, 240, 241, 500]) {
      expect(minutesForPoints(pointsForMinutes(minutes))).toBeCloseTo(minutes, 9);
    }
  });

  it("shows how far it is to the next minute", () => {
    expect(nextPassMinute(ten, { steps: 0, meters: 0 })).toEqual({ share: 0, steps: 108 });
    expect(nextPassMinute(ten, { steps: 107, meters: 0 }).steps).toBe(1);
    const halfway = nextPassMinute(ten, { steps: 54, meters: 0 });
    expect(halfway.share).toBeGreaterThan(0.45);
    expect(halfway.share).toBeLessThan(0.55);
    // After 40 points a minute needs about half as many steps as at the start.
    expect(nextPassMinute(ten, { steps: 6000, meters: 0 }).steps).toBe(54);
  });

  it("gives nothing for shaking the phone on the spot", () => {
    expect(verifiedPass(3000, 0, 600)).toEqual({ steps: 0, meters: 0 });
    expect(verifiedPass(3000, 20, 600)).toEqual({ steps: 50, meters: 20 });
    expect(passMinutes(ten, verifiedPass(3000, 20, 600))).toBe(0);
  });

  it("proves nothing without GPS, so the steps count as everyday steps", () => {
    expect(verifiedPass(3000, null, 600)).toEqual({ steps: 0, meters: 0 });
    expect(dailyStepMinutes(ten, 3000, 0)).toBe(20);
  });

  it("limits a ride: distance only as far as the steps go, and not faster than running", () => {
    // 10 km in 30 minutes with 300 steps: a bike or a bus.
    expect(verifiedPass(300, 10000, 1800)).toEqual({ steps: 300, meters: 600 });
    // 5 km in 5 minutes is faster than 25 km/h.
    expect(verifiedPass(20000, 5000, 300).meters).toBe(2100);
    expect(verifiedPass(20000, 5000, 300).steps).toBe(1200);
    // Live readings during the pass skip the time check.
    expect(verifiedPass(20000, 5000, null)).toEqual({ steps: 12500, meters: 5000 });
  });
});

describe("everyday steps", () => {
  const formula = movementFormula({ ...parseMovementSettings(null), stepsPerMinute: 200 }, now);

  it("give minutes up to the daily cap, 60 minutes unless the parent chose another", () => {
    expect(DEFAULT_DAILY_STEPS_MAX_MINUTES).toBe(60);
    // 10 000 steps for a 10-year-old (150 steps a minute) is 66 minutes, so the cap gives 60.
    expect(dailyStepMinutes(movementFormula(null, now), 10000)).toBe(57);
    expect(dailyStepMinutes(atAge(10), 10000)).toBe(60);
    expect(dailyStepMinutes(formula, 4000)).toBe(20);
    expect(dailyStepMinutes(formula, 20000)).toBe(DEFAULT_DAILY_STEPS_MAX_MINUTES);
    expect(dailyStepMinutes({ ...formula, dailyStepsMaxMinutes: NO_DAILY_STEPS_CAP }, 20000)).toBe(100);
    expect(dailyStepMinutes({ ...formula, dailyStepsMaxMinutes: 0 }, 20000)).toBe(0);
    expect(stepsToNextMinute(199, 200)).toBe(1);
    expect(stepsToNextMinute(200, 200)).toBe(200);
  });

  it("leave out the steps a GPS pass already paid for", () => {
    expect(dailyStepMinutes(formula, 8000, 5000)).toBe(15);
    expect(dailyStepMinutes(formula, 3000, 5000)).toBe(0);
  });
});
