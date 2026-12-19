import { describe, expect, it } from 'vitest';
import { NoHistoryError } from '../../core/errors/index.js';
import { NOOP_RECORDER } from '../../core/telemetry/index.js';
import { adapter } from './adapter.js';
import numbers from './numbers.json' with { type: 'json' };

// A bill's moves leave the tracker once its containers start their next trip, so the public samples age out one by one.
const SAMPLES = process.env.ROMOCEAN_TRACKING_NUMBER ? [process.env.ROMOCEAN_TRACKING_NUMBER]
  : numbers.records.filter((record) => record.context.assessment === 'confirmed').map((record) => record.number);
const unknown = process.env.ROMOCEAN_UNKNOWN_NUMBER;
const tracker = () => adapter({ env: {}, browserExecutablePath: null, recorder: NOOP_RECORDER, trawl: null });

describe('Romocean live tracker', () => {
  it('returns the bill’s moves on the ports’ wall clocks', async (context) => {
    for (const number of SAMPLES) {
      const result = await tracker().track({ number }).catch((error: unknown) => {
        if (error instanceof NoHistoryError && error.reason === 'listed') return null;
        throw error;
      });
      if (!result) continue;
      expect(result.events!.length).toBeGreaterThan(0);
      expect(result.events!.every(event => event.local_time && event.description && event.provider_code)).toBe(true);
      return;
    }
    context.skip('Romocean lists the public samples without their moves: add a fresher bill to numbers.json');
  }, 60_000);
  it.skipIf(!unknown)('reads an unknown number as not found', async () => {
    await expect(tracker().track({ number: unknown! })).rejects.toMatchObject({ kind: 'not_found' });
  }, 30_000);
});
