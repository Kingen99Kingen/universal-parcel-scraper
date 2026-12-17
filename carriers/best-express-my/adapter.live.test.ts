import { describe, expect, it } from 'vitest';
import { NOOP_RECORDER } from '../../core/telemetry/index.js';
import { TrawlClient } from '../../core/transport/trawl.js';
import { adapter } from './adapter.js';

// A public sample (source in numbers.json); BEST_EXPRESS_MY_TRACKING_NUMBER tracks another shipment.
const number = process.env.BEST_EXPRESS_MY_TRACKING_NUMBER || '60850316232139';
const url = process.env.FLARESOLVERR_URL;
const tracker = () => adapter({ env: {}, browserExecutablePath: null, recorder: NOOP_RECORDER, trawl: url ? new TrawlClient(url) : null });

describe('BEST Express Malaysia live tracker', () => {
  it.skipIf(!url)('reads the history of a real waybill past the page\'s Turnstile', async () => {
    const result = await tracker().track({ number });
    expect(result.events!.length).toBeGreaterThan(1);
    expect(result.status).not.toBe('unknown');
    for (const event of result.events!) expect(event.description).toMatch(/^[^【】<>]{1,400}$/);
  }, 90_000);

  it.skipIf(!url)('answers a well-formed unknown waybill with a clean not-found', async () => {
    await expect(tracker().track({ number: '60850000000000' })).rejects.toMatchObject({ kind: 'not_found' });
  }, 90_000);
});
