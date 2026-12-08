import { describe, expect, it } from 'vitest';
import { SolExpressTracker } from './adapter.js';
import numbers from './numbers.json' with { type: 'json' };

const tracker = new SolExpressTracker();
const sample = process.env.SOL_EXPRESS_TRACKING_NUMBER ?? numbers.records[0]!.number;

describe('Sol Express live retrieval', () => {
  it("reads the number's statuses", async () => {
    const result = await tracker.fetch(sample, { budgetMs: 20_000 });
    expect(result.events!.length).toBeGreaterThan(0);
    expect(result.events!.every(event => event.local_time && event.description)).toBe(true);
  }, 30_000);

  it('reads an unknown number as not found', async () => {
    await expect(tracker.fetch(process.env.SOL_EXPRESS_UNKNOWN_NUMBER ?? 'ECSE99999998', { budgetMs: 20_000 })).rejects.toMatchObject({ kind: 'not_found' });
  }, 30_000);
});
