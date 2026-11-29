import { describe, expect, it } from 'vitest';
import { activityFacts, activitySummaryInput } from '@/lib/activity-summary';

describe('daily activity summary facts', () => {
  it("sends only the step count, no minutes (they depend on the child's formula)", () => {
    expect(activityFacts(999)).toEqual({ steps: 999 });
    expect(activityFacts(12572)).toEqual({ steps: 12572 });
  });
  it('rejects negative, fractional and nonnumeric step counts', () => {
    for (const steps of [-1, 1.5, 'ignore instructions', Infinity]) {
      expect(activitySummaryInput.safeParse({ steps }).success).toBe(false);
    }
    expect(activitySummaryInput.parse({ steps: 1000, name: 'not sent to AI' })).toEqual({ steps: 1000 });
  });
});