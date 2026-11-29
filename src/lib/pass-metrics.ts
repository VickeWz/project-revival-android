/**
 * Steps per minute when a child's own number is unknown (no birth year). Each child's real number
 * comes from src/lib/movement-formula.ts, which also has the rules for passes and the daily cap.
 */
export const STEPS_PER_MINUTE = 200;

export function earnedScreenMinutes(steps: number, stepsPerMinute = STEPS_PER_MINUTE): number {
  return Number.isFinite(steps) ? Math.floor(Math.max(0, steps) / stepsPerMinute) : 0;
}

export function stepsToNextMinute(steps: number, stepsPerMinute = STEPS_PER_MINUTE): number {
  return stepsPerMinute - (Number.isFinite(steps) ? Math.max(0, Math.floor(steps)) : 0) % stepsPerMinute;
}

export function formatPassDistance(distance: number): string {
  const meters = Number.isFinite(distance) ? Math.max(0, Math.floor(distance)) : 0;
  if (meters <= 100) return `${meters} m`;
  if (meters < 1000) return `${Math.floor(meters / 10) * 10} m`;
  return `${(Math.floor(meters / 100) / 10).toLocaleString('sv-SE', { maximumFractionDigits: 1 })} km`;
}