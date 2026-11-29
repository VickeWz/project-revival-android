/**
 * How movement turns into screen time. The database computes the credited minutes with the same
 * rules (public.movement_formula, public.movement_day_minutes and complete_step_pass, Lovable
 * prompt 7); keep the two aligned. The app uses this file only to show the rules and to estimate
 * minutes live.
 *
 * - Older children need more steps for a minute (from the birth year), unless the parent chose a number.
 * - In a pass, steps count only as far as the GPS distance allows, and every km gives extra minutes.
 *   Shaking the phone on the spot gives steps but no distance, so it gives no pass minutes.
 * - All other steps of the day (and pass steps the GPS did not confirm) give minutes up to the
 *   parent's daily cap.
 */

export interface MovementSettings {
  birthYear: number | null;
  /** The parent's own numbers; null means "by age". */
  stepsPerMinute: number | null;
  minutesPerKm: number | null;
  /** Most minutes per day from steps outside GPS passes; null means the default. */
  dailyStepsMaxMinutes: number | null;
}

export interface MovementFormula {
  age: number | null;
  stepsPerMinute: number;
  minutesPerKm: number;
  dailyStepsMaxMinutes: number;
}

export const EMPTY_MOVEMENT_SETTINGS: MovementSettings = {
  birthYear: null,
  stepsPerMinute: null,
  minutesPerKm: null,
  dailyStepsMaxMinutes: null,
};

export const DEFAULT_DAILY_STEPS_MAX_MINUTES = 30;
/** "Inget tak": no day has more minutes than this. */
export const NO_DAILY_STEPS_CAP = 1440;
/** A pass confirms at most this many steps per GPS meter (a short child's stride is about 0.45 m). */
export const MAX_STEPS_PER_GPS_METER = 2.5;
/** GPS distance counts at most this far per step, so a bike or bus ride gives little. */
export const MAX_GPS_METERS_PER_STEP = 2;
/** Faster than this (m/s, 25 km/h) is not walking or running. */
export const MAX_PASS_SPEED = 7;
/** More steps per second than this is not walking or running. */
export const MAX_PASS_CADENCE = 4;

export const STEPS_PER_MINUTE_CHOICES = [100, 150, 200, 250, 300, 400] as const;
export const MINUTES_PER_KM_CHOICES = [0, 1, 2, 3, 4, 5] as const;
export const DAILY_STEPS_MAX_CHOICES = [0, 15, 30, 60, 90, 120, NO_DAILY_STEPS_CAP] as const;

const stockholmYear = (now: Date) =>
  Number(new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Stockholm", year: "numeric" }).format(now));

/** Age this calendar year (Stockholm), from the birth year alone. */
export function ageFromBirthYear(birthYear: number | null | undefined, now = new Date()): number | null {
  if (typeof birthYear !== "number" || !Number.isInteger(birthYear)) return null;
  const age = stockholmYear(now) - birthYear;
  return age >= 0 && age <= 120 ? age : null;
}

/** Birth years a parent can choose: ages 5 to 19 this year, youngest first. */
export function birthYearChoices(now = new Date()): number[] {
  const year = stockholmYear(now);
  return Array.from({ length: 15 }, (_, index) => year - 5 - index);
}

/** The standard by age: older children need more steps and get less per km. */
export function formulaForAge(age: number | null): { stepsPerMinute: number; minutesPerKm: number } {
  if (age === null) return { stepsPerMinute: 200, minutesPerKm: 2 };
  if (age <= 10) return { stepsPerMinute: 150, minutesPerKm: 3 };
  if (age <= 13) return { stepsPerMinute: 200, minutesPerKm: 2 };
  return { stepsPerMinute: 250, minutesPerKm: 1 };
}

export function movementFormula(settings: MovementSettings | null | undefined, now = new Date()): MovementFormula {
  const own = settings ?? EMPTY_MOVEMENT_SETTINGS;
  const age = ageFromBirthYear(own.birthYear, now);
  const standard = formulaForAge(age);
  return {
    age,
    stepsPerMinute: own.stepsPerMinute ?? standard.stepsPerMinute,
    minutesPerKm: own.minutesPerKm ?? standard.minutesPerKm,
    dailyStepsMaxMinutes: own.dailyStepsMaxMinutes ?? DEFAULT_DAILY_STEPS_MAX_MINUTES,
  };
}

const wholeOrNull = (value: unknown, min: number, max: number) =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max ? value : null;

/** Reads a daily_screen_time_settings row; columns missing before Lovable prompt 7 read as null. */
export function parseMovementSettings(row: unknown): MovementSettings {
  const value = (row && typeof row === "object" ? row : {}) as {
    birth_year?: unknown;
    steps_per_minute?: unknown;
    minutes_per_km?: unknown;
    daily_steps_max_minutes?: unknown;
  };
  return {
    birthYear: wholeOrNull(value.birth_year, 1900, 2100),
    stepsPerMinute: wholeOrNull(value.steps_per_minute, 50, 1000),
    minutesPerKm: wholeOrNull(value.minutes_per_km, 0, 10),
    dailyStepsMaxMinutes: wholeOrNull(value.daily_steps_max_minutes, 0, NO_DAILY_STEPS_CAP),
  };
}

const whole = (value: number | null | undefined) =>
  typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;

/**
 * What a pass proves: steps only as far as the GPS distance allows, and distance only at walking or
 * running speed and as far as the steps allow. Without GPS (null) a pass proves nothing; its steps
 * still count as everyday steps. seconds is the pass's length; null skips the time check (live
 * readings during a pass arrive in real time).
 */
export function verifiedPass(steps: number, gpsMeters: number | null, seconds: number | null): { steps: number; meters: number } {
  if (gpsMeters === null || !Number.isFinite(gpsMeters)) return { steps: 0, meters: 0 };
  const counted = whole(steps);
  const time = seconds === null ? Infinity : whole(seconds);
  return {
    steps: Math.min(counted, Math.floor(whole(gpsMeters) * MAX_STEPS_PER_GPS_METER), time * MAX_PASS_CADENCE),
    meters: Math.min(whole(gpsMeters), counted * MAX_GPS_METERS_PER_STEP, time * MAX_PASS_SPEED),
  };
}

/** Whole minutes for confirmed pass steps and meters (exact integer arithmetic, like the database). */
export function passMinutes(formula: MovementFormula, pass: { steps: number; meters: number }): number {
  const spm = formula.stepsPerMinute;
  return Math.floor((whole(pass.steps) * 1000 + whole(pass.meters) * formula.minutesPerKm * spm) / (spm * 1000));
}

/** Minutes from the day's other steps, up to the daily cap. */
export function dailyStepMinutes(formula: MovementFormula, dailySteps: number, verifiedPassSteps = 0): number {
  const other = Math.max(0, whole(dailySteps) - whole(verifiedPassSteps));
  return Math.min(formula.dailyStepsMaxMinutes, Math.floor(other / formula.stepsPerMinute));
}

export const describeSteps = (formula: MovementFormula) => `${formula.stepsPerMinute} steg = 1 min`;

export const describeKm = (formula: MovementFormula) =>
  formula.minutesPerKm > 0 ? `1 km = ${formula.minutesPerKm} min extra` : "Ingen extra tid för sträckan";

export function describeDailyCap(formula: MovementFormula): string {
  if (formula.dailyStepsMaxMinutes <= 0) return "Steg utanför pass ger ingen tid";
  if (formula.dailyStepsMaxMinutes >= NO_DAILY_STEPS_CAP) return "Steg utanför pass ger tid utan tak";
  return `Steg utanför pass ger högst ${formula.dailyStepsMaxMinutes} min per dag`;
}
