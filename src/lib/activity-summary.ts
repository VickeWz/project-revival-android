import { z } from 'zod';

export const activitySummaryInput = z.object({
  steps: z.number().int().min(0).max(200000),
});

/**
 * Only the step count goes to AI. Minutes are left out: they depend on the child's own formula
 * (age, GPS passes, the daily cap), which the database applies when the steps are claimed.
 */
export function activityFacts(steps: number) {
  return { steps };
}

export function activitySummaryPrompt(steps: number) {
  const facts = activityFacts(steps);
  return `Sammanfatta dagens aktivitet för ett barn på svenska i högst två korta meningar. Var vänlig, saklig och utan press, skuld eller medicinska råd. Använd endast detta faktum: ${facts.steps} steg har lästs från telefonen idag. Nämn inga minuter, ingen skärmtid och inga belöningar. Hitta inte på aktivitet, sträcka eller tider. Säg inte att saldot har fyllts på.`;
}