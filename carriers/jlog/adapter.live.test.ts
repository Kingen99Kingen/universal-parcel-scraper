import { describe, expect, it } from 'vitest';
import { carrierErrorKind } from '../../core/errors/index.js';
import { NOOP_RECORDER } from '../../core/telemetry/index.js';
import { adapter } from './adapter.js';

// The adapter is asked directly: the facade takes a reference of letters alone only when a detection rule claims it.
const direct = () => adapter({ recorder: NOOP_RECORDER, env: {}, trawl: null, browserExecutablePath: null });
// JLog's site refuses GitHub's runners with HTTP 403 while other networks, datacenters included,
// get its pages: a refusal proves neither breakage nor health.
const REFUSED = 'JLog refused this network: the lookup remains unverified';

describe('JLog live retrieval', () => {
  it.skipIf(!process.env.JLOG_TRACKING_NUMBER)('retrieves the history of the requested shipment', async () => {
    const result = await direct().track({ number: process.env.JLOG_TRACKING_NUMBER! });
    expect(result.events?.length).toBeGreaterThan(0);
    // Every event has its wording and an instant with the offset the page states.
    expect(result.events?.every((event) => event.description && /[+-]\d{2}:\d{2}$/.test(String(event.time)))).toBe(true);
    expect(result.status).not.toBe('unknown');
  }, 45_000);

  it('reads an unknown reference as not found', async (context) => {
    const error: unknown = await direct().track({ number: process.env.JLOG_UNKNOWN_NUMBER ?? 'ZZQXWQZKB' }).then(() => undefined, (caught) => caught);
    if (carrierErrorKind(error) === 'challenge') return context.skip(REFUSED);
    expect(error).toMatchObject({ kind: 'not_found' });
  }, 45_000);
});
