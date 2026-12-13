import { describe, expect, it } from 'vitest';
import { NOOP_RECORDER } from '../../core/telemetry/index.js';
import { createTracker } from '../../facade/index.js';
import { adapter } from './adapter.js';

const direct = () => adapter({ recorder: NOOP_RECORDER, env: {}, trawl: null, browserExecutablePath: null });

describe('Cebu Pacific Cargo live retrieval', () => {
  it.skipIf(!process.env.CEBU_PACIFIC_CARGO_TRACKING_NUMBER)('tracks an explicitly selected waybill with providers disabled', async () => {
    const answer = await createTracker({ providers: [] }).track({ number: process.env.CEBU_PACIFIC_CARGO_TRACKING_NUMBER!, carrier: 'cebu-pacific-cargo' });
    expect(answer.source).toBe('cebu-pacific-cargo');
    expect(answer.result.events.length).toBeGreaterThan(0);
  }, 30_000);

  it.skipIf(!process.env.CEBU_PACIFIC_CARGO_UNKNOWN_NUMBER)('reads an unknown waybill as not found', async () => {
    await expect(direct().track({ number: process.env.CEBU_PACIFIC_CARGO_UNKNOWN_NUMBER! })).rejects.toMatchObject({ kind: 'not_found' });
  }, 30_000);
});
