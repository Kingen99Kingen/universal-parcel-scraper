import { describe, expect, it } from 'vitest';
import { NOOP_RECORDER } from '../../core/telemetry/index.js';
import { createTracker } from '../../facade/index.js';
import { adapter } from './adapter.js';
import numbers from './numbers.json' with { type: 'json' };

const direct = () => adapter({ recorder: NOOP_RECORDER, env: {}, trawl: null, browserExecutablePath: null });
// The public samples, unless another number is given. The tracker drops a parcel some time after it ends, so
// they age out one by one.
const SAMPLES = process.env.YOSEUS_TRACKING_NUMBER ? [process.env.YOSEUS_TRACKING_NUMBER]
  : numbers.records.filter((record) => record.context.assessment === 'confirmed').map((record) => record.number);

describe('Yousheng International Express live retrieval', () => {
  it('retrieves the history of the requested parcel with providers disabled', async (context) => {
    for (const number of SAMPLES) {
      const answer = await createTracker({ providers: [] }).track({ number, carrier: 'yoseus' }).catch((error: unknown) => {
        // The tracker's positive not-found: this sample has aged out.
        if ((error as { attempts?: { kind: string }[] }).attempts?.every((attempt) => attempt.kind === 'not_found')) return null;
        throw error;
      });
      if (!answer) continue;
      expect(answer).toMatchObject({ carrier: 'yoseus', source: 'yoseus' });
      expect(answer.attempts[0]).toMatchObject({ source: 'yoseus', kind: 'ok' });
      expect(answer.result.events.length).toBeGreaterThan(0);
      return;
    }
    context.skip('Yousheng\'s tracker no longer holds the public samples: add a fresher one to numbers.json');
  }, 45_000);

  it('reads an unknown number as not found', async () => {
    await expect(direct().track({ number: process.env.YOSEUS_UNKNOWN_NUMBER ?? 'YSZZ00000001' })).rejects.toMatchObject({ kind: 'not_found' });
  }, 30_000);
});
