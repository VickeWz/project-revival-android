/**
 * How movement turns into screen time. The database computes the credited minutes with the same
 * rules (public.movement_formula, public.movement_pass_minutes, public.movement_day_minutes and
 * complete_step_pass, Lovable prompts 9 and 10); keep the two aligned. The app uses this file only to show
 * the rules and to estimate minutes live.
 *
 * - Every age from 8 to 18 has its own formula (from the birth year, entered when the child account
 *   is created): older children need more steps for a point and get fewer points per km. The parent
 *   can choose other numbers.
 * - In a pass, steps count only as far as the GPS distance allows, and the distance gives points too.
 *   Shaking the phone on the spot gives steps but no distance, so it gives no pass minutes.
 * - A pass's points become screen time on a growing curve: the longer the child keeps moving, the
 *   more each step gives (twice as much after 40 points, four times after 80, then level).
 *   Time is used only to stop cheating (no more steps per second or meters per second than a runner).
 * - All other steps of the day (and pass steps the GPS did not confirm) give one minute per
 *   stepsPerMinute steps, up to the parent's daily cap.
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
  /** Steps for one point in a pass, and for one minute outside passes (database: steps_per_minute). */
  stepsPerMinute: number;
  /** Points per GPS km in a pass (database: minutes_per_km). */
  minutesPerKm: number;
  dailyStepsMaxMinutes: number;
}

export const EMPTY_MOVEMENT_SETTINGS: MovementSettings = {
  birthYear: null,
  stepsPerMinute: null,
  minutesPerKm: null,
  dailyStepsMaxMinutes: null,
};

/** Most minutes from steps outside passes when the parent has not chosen (database: movement_formula). */
export const DEFAULT_DAILY_STEPS_MAX_MINUTES = 60;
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

/** In a pass, each point is worth twice as much after this many points as at the start... */
export const PASS_DOUBLING_POINTS = 40;
/** ...and the growth stops here (four times as much, 240 minutes); after that every point gives the same. */
export const PASS_GROWTH_STOP_POINTS = 80;
/** The curve's size: 80 × (2^(points / 40) − 1) minutes, so the first point gives 1.4 minutes. */
export const PASS_SCALE_MINUTES = 80;

export const STEPS_PER_MINUTE_CHOICES = [100, 150, 200, 250, 300, 400] as const;
export const MINUTES_PER_KM_CHOICES = [0, 1, 2, 3, 4, 5] as const;
export const DAILY_STEPS_MAX_CHOICES = [0, 15, 30, 60, 90, 120, NO_DAILY_STEPS_CAP] as const;

/** Ages with a formula of their own; younger and older children use the nearest one. */
export const FORMULA_MIN_AGE = 8;
export const FORMULA_MAX_AGE = 18;
/** Without a birth year the child counts as this age. */
export const UNKNOWN_AGE = 12;
/** Steps for one point, by age 8 to 18 (the database has the same list). */
const STEPS_BY_AGE = [130, 140, 150, 160, 175, 190, 205, 220, 235, 250, 260] as const;

/**
 * Ages a child can give when the account is created, and the ages a parent can choose. The oldest,
 * 20, is shown as "20+" and saved as the birth year for 20 this year (Lovable prompt 18; the database
 * took 5–19 at sign-up before it).
 */
export const MIN_CHILD_AGE = 5;
export const MAX_CHILD_AGE = 20;

/** "12", or "20+" for 20 and older. */
export const ageLabel = (age: number) => (age >= MAX_CHILD_AGE ? `${MAX_CHILD_AGE}+` : String(age));

/** "12 år", or "20+ år" for 20 and older. */
export const ageText = (age: number) => `${ageLabel(age)} år`;

/** The choice that shows an age as selected: everyone 20 or older is "20+". */
export const ageChoiceFor = (age: number | null) => (age === null ? null : Math.min(age, MAX_CHILD_AGE));

const stockholmYear = (now: Date) =>
  Number(
    new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Stockholm", year: "numeric" }).format(now),
  );

/** Age this calendar year (Stockholm), from the birth year alone. */
export function ageFromBirthYear(
  birthYear: number | null | undefined,
  now = new Date(),
): number | null {
  if (typeof birthYear !== "number" || !Number.isInteger(birthYear)) return null;
  const age = stockholmYear(now) - birthYear;
  return age >= 0 && age <= 120 ? age : null;
}

/** The birth year saved for an age given at signup (the age it turns this calendar year). */
export function birthYearForAge(age: number, now = new Date()): number {
  return stockholmYear(now) - age;
}

/** Ages a child can choose at signup, youngest first. */
export const childAgeChoices = (): number[] =>
  Array.from({ length: MAX_CHILD_AGE - MIN_CHILD_AGE + 1 }, (_, index) => MIN_CHILD_AGE + index);

/** Birth years a parent can choose: ages 5 to 20 (20+) this year, youngest first. */
export function birthYearChoices(now = new Date()): number[] {
  return childAgeChoices().map((age) => birthYearForAge(age, now));
}

/** The age whose formula applies: 8 to 18, and 12 when the age is unknown. */
export function formulaAge(age: number | null): number {
  if (age === null) return UNKNOWN_AGE;
  return Math.min(FORMULA_MAX_AGE, Math.max(FORMULA_MIN_AGE, Math.floor(age)));
}

/** Each age's own formula: older children need more steps for a point and get fewer points per km. */
export function formulaForAge(age: number | null): {
  stepsPerMinute: number;
  minutesPerKm: number;
} {
  const year = formulaAge(age);
  return {
    stepsPerMinute: STEPS_BY_AGE[year - FORMULA_MIN_AGE] ?? STEPS_BY_AGE[0],
    minutesPerKm: year <= 11 ? 3 : year <= 15 ? 2 : 1,
  };
}

export function movementFormula(
  settings: MovementSettings | null | undefined,
  now = new Date(),
): MovementFormula {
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
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max
    ? value
    : null;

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
export function verifiedPass(
  steps: number,
  gpsMeters: number | null,
  seconds: number | null,
): { steps: number; meters: number } {
  if (gpsMeters === null || !Number.isFinite(gpsMeters)) return { steps: 0, meters: 0 };
  const counted = whole(steps);
  const time = seconds === null ? Infinity : whole(seconds);
  return {
    steps: Math.min(
      counted,
      Math.floor(whole(gpsMeters) * MAX_STEPS_PER_GPS_METER),
      time * MAX_PASS_CADENCE,
    ),
    meters: Math.min(whole(gpsMeters), counted * MAX_GPS_METERS_PER_STEP, time * MAX_PASS_SPEED),
  };
}

/** A pass's points: stepsPerMinute steps give one point, and every km gives minutesPerKm points. */
export function passPoints(
  formula: MovementFormula,
  pass: { steps: number; meters: number },
): number {
  const spm = formula.stepsPerMinute;
  if (!(spm > 0)) return 0;
  // The same order of operations as the database, so both round alike.
  return (
    (whole(pass.steps) * 1000 + whole(pass.meters) * whole(formula.minutesPerKm) * spm) /
    (spm * 1000)
  );
}

const GROWTH_STOP_MINUTES =
  PASS_SCALE_MINUTES * (2 ** (PASS_GROWTH_STOP_POINTS / PASS_DOUBLING_POINTS) - 1);
// (80 / 40) × ln 2 × 4: the same number as the database's 8 × ln(2).
const TOP_RATE =
  (PASS_SCALE_MINUTES / PASS_DOUBLING_POINTS) *
  Math.LN2 *
  2 ** (PASS_GROWTH_STOP_POINTS / PASS_DOUBLING_POINTS);

/**
 * Screen time (not rounded) for a pass's points: 80 × (2^(points / 40) − 1), so every point is worth
 * a little more than the one before (1.4 min at the start, 2.8 after 40 points, 5.5 after 80).
 * After 80 points (240 minutes) every point gives 5.5 minutes.
 */
export function minutesForPoints(points: number): number {
  if (!(points > 0)) return 0;
  if (points <= PASS_GROWTH_STOP_POINTS)
    return PASS_SCALE_MINUTES * (2 ** (points / PASS_DOUBLING_POINTS) - 1);
  return GROWTH_STOP_MINUTES + TOP_RATE * (points - PASS_GROWTH_STOP_POINTS);
}

/** The points a pass needs for the given minutes (the inverse of minutesForPoints). */
export function pointsForMinutes(minutes: number): number {
  if (!(minutes > 0)) return 0;
  if (minutes <= GROWTH_STOP_MINUTES)
    return PASS_DOUBLING_POINTS * Math.log2(minutes / PASS_SCALE_MINUTES + 1);
  return PASS_GROWTH_STOP_POINTS + (minutes - GROWTH_STOP_MINUTES) / TOP_RATE;
}

/** How much a point is worth now compared with the start of the pass: 1 to 4. */
export function passRate(points: number): number {
  return 2 ** (Math.min(Math.max(points, 0), PASS_GROWTH_STOP_POINTS) / PASS_DOUBLING_POINTS);
}

const wholeMinutes = (minutes: number) => Math.floor(minutes + 1e-9);

/** Whole minutes for a pass's confirmed steps and meters (like the database). */
export function passMinutes(
  formula: MovementFormula,
  pass: { steps: number; meters: number },
): number {
  return wholeMinutes(minutesForPoints(passPoints(formula, pass)));
}

/** Live: how far the pass has come toward its next whole minute, and about how many steps are left. */
export function nextPassMinute(
  formula: MovementFormula,
  pass: { steps: number; meters: number },
): { share: number; steps: number } {
  const points = passPoints(formula, pass);
  const minutes = wholeMinutes(minutesForPoints(points));
  const from = pointsForMinutes(minutes);
  const to = pointsForMinutes(minutes + 1);
  const share = to > from ? Math.min(1, Math.max(0, (points - from) / (to - from))) : 0;
  return { share, steps: Math.max(1, Math.ceil((to - points) * formula.stepsPerMinute - 1e-6)) };
}

/** Example for the rules: minutes for a pass of this length at a calm walk (100 steps and 67 m a minute). */
export function exampleWalkMinutes(formula: MovementFormula, walkMinutes: number): number {
  return passMinutes(formula, { steps: walkMinutes * 100, meters: Math.round(walkMinutes * 66.7) });
}

/** Minutes from the day's other steps, up to the daily cap. */
export function dailyStepMinutes(
  formula: MovementFormula,
  dailySteps: number,
  verifiedPassSteps = 0,
): number {
  const other = Math.max(0, whole(dailySteps) - whole(verifiedPassSteps));
  return Math.min(formula.dailyStepsMaxMinutes, Math.floor(other / formula.stepsPerMinute));
}

export const describeSteps = (formula: MovementFormula) =>
  `${formula.stepsPerMinute} steg = 1 poäng`;

export const describeKm = (formula: MovementFormula) =>
  formula.minutesPerKm > 0 ? `1 km = ${formula.minutesPerKm} poäng` : "Sträckan ger inga poäng";

/** The growing curve in one line, e.g. "30 min promenad ger 45 min, 60 min ger 117 min". */
export const describeExample = (formula: MovementFormula) =>
  `30 min promenad ger ${exampleWalkMinutes(formula, 30)} min, 60 min ger ${exampleWalkMinutes(formula, 60)} min`;

export function describeDailyCap(formula: MovementFormula): string {
  if (formula.dailyStepsMaxMinutes <= 0) return "Steg utanför pass ger ingen tid";
  if (formula.dailyStepsMaxMinutes >= NO_DAILY_STEPS_CAP)
    return "Steg utanför pass ger tid utan tak";
  return `Steg utanför pass ger högst ${formula.dailyStepsMaxMinutes} min per dag`;
}

/**
 * The parent's simple choice for movement: Normal follows the child's age (no numbers saved); Lättare and
 * Svårare save the age's numbers made easier or harder (fewer or more steps per point, one point more or
 * less per km), worked out from the age when the parent chooses. Other saved numbers are "Anpassad".
 */
export type MovementLevel = "easier" | "normal" | "harder" | "custom";

const roundTen = (value: number) => Math.round(value / 10) * 10;

export function levelNumbers(
  level: "easier" | "harder",
  age: number | null,
): { stepsPerMinute: number; minutesPerKm: number } {
  const standard = formulaForAge(age);
  return level === "easier"
    ? {
        stepsPerMinute: Math.max(50, roundTen(standard.stepsPerMinute * 0.75)),
        minutesPerKm: Math.min(10, standard.minutesPerKm + 1),
      }
    : {
        stepsPerMinute: Math.min(1000, roundTen(standard.stepsPerMinute * 1.3)),
        minutesPerKm: Math.max(0, standard.minutesPerKm - 1),
      };
}

export function movementLevel(settings: MovementSettings, now = new Date()): MovementLevel {
  if (settings.stepsPerMinute === null && settings.minutesPerKm === null) return "normal";
  const age = ageFromBirthYear(settings.birthYear, now);
  for (const level of ["easier", "harder"] as const) {
    const numbers = levelNumbers(level, age);
    if (
      settings.stepsPerMinute === numbers.stepsPerMinute &&
      settings.minutesPerKm === numbers.minutesPerKm
    )
      return level;
  }
  return "custom";
}

/** The settings to save for a level; the birth year and the cap for everyday steps stay as they are. */
export function settingsForLevel(
  settings: MovementSettings,
  level: "easier" | "normal" | "harder",
  now = new Date(),
): MovementSettings {
  if (level === "normal") return { ...settings, stepsPerMinute: null, minutesPerKm: null };
  return { ...settings, ...levelNumbers(level, ageFromBirthYear(settings.birthYear, now)) };
}

export const MOVEMENT_LEVEL_NAMES: Record<MovementLevel, string> = {
  easier: "Lättare",
  normal: "Normal",
  harder: "Svårare",
  custom: "Anpassad",
};
