import { describe, expect, it } from 'vitest';
import { LogixtrackTracker } from './adapter.js';

const tracker = new LogixtrackTracker();

describe('LogixTrack live retrieval', () => {
  it.skipIf(!process.env.LOGIXTRACK_TRACKING_NUMBER)('reads the parcel’s rows', async () => {
    const result = await tracker.fetch(process.env.LOGIXTRACK_TRACKING_NUMBER!, { budgetMs: 20_000 });
    expect(result.events!.length).toBeGreaterThan(0);
    expect(result.events!.every((event) => event.description && (event.time || event.local_time))).toBe(true);
  }, 30_000);

  it('reads an unknown number as not found', async () => {
    const unknown = process.env.LOGIXTRACK_UNKNOWN_NUMBER ?? 'LT0000000000000000';
    await expect(tracker.fetch(unknown, { budgetMs: 20_000 })).rejects.toMatchObject({ kind: 'not_found' });
  }, 30_000);
});
