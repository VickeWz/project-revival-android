import { describe, expect, it } from "vitest";
import {
  DEFAULT_DAILY_STEPS_MAX_MINUTES,
  NO_DAILY_STEPS_CAP,
  ageFromBirthYear,
  birthYearChoices,
  dailyStepMinutes,
  describeDailyCap,
  describeKm,
  formulaForAge,
  movementFormula,
  parseMovementSettings,
  passMinutes,
  verifiedPass,
} from "@/lib/movement-formula";
import { stepsToNextMinute } from "@/lib/pass-metrics";

const now = new Date("2026-06-01T12:00:00+02:00");

describe("movement formula by age", () => {
  it("asks older children for more steps and gives them less per km", () => {
    expect(formulaForAge(8)).toEqual({ stepsPerMinute: 150, minutesPerKm: 3 });
    expect(formulaForAge(10)).toEqual({ stepsPerMinute: 150, minutesPerKm: 3 });
    expect(formulaForAge(11)).toEqual({ stepsPerMinute: 200, minutesPerKm: 2 });
    expect(formulaForAge(13)).toEqual({ stepsPerMinute: 200, minutesPerKm: 2 });
    expect(formulaForAge(14)).toEqual({ stepsPerMinute: 250, minutesPerKm: 1 });
    expect(formulaForAge(18)).toEqual({ stepsPerMinute: 250, minutesPerKm: 1 });
  });

  it("keeps the old 200 steps per minute when the birth year is unknown", () => {
    expect(movementFormula(null, now)).toEqual({ age: null, stepsPerMinute: 200, minutesPerKm: 2, dailyStepsMaxMinutes: DEFAULT_DAILY_STEPS_MAX_MINUTES });
  });

  it("counts the age from the birth year in Stockholm's calendar year", () => {
    expect(ageFromBirthYear(2016, now)).toBe(10);
    expect(ageFromBirthYear(null, now)).toBeNull();
    // 23:30 on New Year's Eve in UTC is already the new year in Stockholm.
    expect(ageFromBirthYear(2016, new Date("2026-12-31T23:30:00Z"))).toBe(11);
    expect(birthYearChoices(now)[0]).toBe(2021);
    expect(birthYearChoices(now)).toHaveLength(15);
  });

  it("uses the parent's own numbers before the age", () => {
    const formula = movementFormula({ birthYear: 2016, stepsPerMinute: 300, minutesPerKm: 0, dailyStepsMaxMinutes: 0 }, now);
    expect(formula).toEqual({ age: 10, stepsPerMinute: 300, minutesPerKm: 0, dailyStepsMaxMinutes: 0 });
    expect(describeKm(formula)).toBe("Ingen extra tid för sträckan");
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

describe("passes need GPS distance", () => {
  const ten = movementFormula({ birthYear: 2016, stepsPerMinute: null, minutesPerKm: null, dailyStepsMaxMinutes: null }, now);

  it("gives a real walk its steps and extra minutes per km", () => {
    // 1 km in 15 minutes, 1 500 steps: 10 min for the steps + 3 min for the km.
    const pass = verifiedPass(1500, 1000, 900);
    expect(pass).toEqual({ steps: 1500, meters: 1000 });
    expect(passMinutes(ten, pass)).toBe(13);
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

  it("computes whole minutes exactly", () => {
    const formula = movementFormula({ birthYear: null, stepsPerMinute: 150, minutesPerKm: 3, dailyStepsMaxMinutes: null }, now);
    expect(passMinutes(formula, { steps: 299, meters: 0 })).toBe(1);
    expect(passMinutes(formula, { steps: 300, meters: 0 })).toBe(2);
    // 100 steps (2/3 min) + 111 m (0.333 min) is just under one minute.
    expect(passMinutes(formula, { steps: 100, meters: 111 })).toBe(0);
    expect(passMinutes(formula, { steps: 100, meters: 112 })).toBe(1);
    expect(stepsToNextMinute(299, 150)).toBe(1);
    expect(stepsToNextMinute(300, 150)).toBe(150);
  });
});

describe("everyday steps", () => {
  const formula = movementFormula(null, now);

  it("give minutes up to the daily cap", () => {
    expect(dailyStepMinutes(formula, 4000)).toBe(20);
    expect(dailyStepMinutes(formula, 20000)).toBe(DEFAULT_DAILY_STEPS_MAX_MINUTES);
    expect(dailyStepMinutes({ ...formula, dailyStepsMaxMinutes: NO_DAILY_STEPS_CAP }, 20000)).toBe(100);
    expect(dailyStepMinutes({ ...formula, dailyStepsMaxMinutes: 0 }, 20000)).toBe(0);
  });

  it("leave out the steps a GPS pass already paid for", () => {
    expect(dailyStepMinutes(formula, 8000, 5000)).toBe(15);
    expect(dailyStepMinutes(formula, 3000, 5000)).toBe(0);
  });
});
