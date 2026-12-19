import { describe, expect, it } from 'vitest';
import { createTracker } from '../../facade/index.js';
import { OckTracker } from './adapter.js';

describe('OCK live retrieval', () => {
  it.skipIf(!process.env.OCK_TRACKING_NUMBER)('retrieves the history of the requested number with providers disabled', async () => {
    const answer = await createTracker({ providers: [] }).track({ number: process.env.OCK_TRACKING_NUMBER!, carrier: 'ock-cn' });
    expect(answer).toMatchObject({ carrier: 'ock-cn', source: 'ock-cn' });
    expect(answer.attempts[0]).toMatchObject({ source: 'ock-cn', kind: 'ok' });
    expect(answer.result.events.length).toBeGreaterThan(0);
    expect(answer.result.events.every((event) => event.description && (event.time || event.local_time))).toBe(true);
  }, 30_000);

  it('reads an unknown number as not found', async () => {
    const unknown = process.env.OCK_UNKNOWN_NUMBER ?? 'OCK00000000001';
    await expect(new OckTracker().fetch(unknown, { budgetMs: 20_000 })).rejects.toMatchObject({ kind: 'not_found' });
  }, 30_000);
});
