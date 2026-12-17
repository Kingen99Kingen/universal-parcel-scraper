import { describe, expect, it } from 'vitest';
import { NOOP_RECORDER } from '../../core/telemetry/index.js';
import { TrawlClient } from '../../core/transport/trawl.js';
import { adapter } from './adapter.js';
import samples from './numbers.json' with { type: 'json' };

// The confirmed public sample in numbers.json; GHANA_POST_TRACKING_NUMBER tracks another item.
const sample = samples.records.find((record) => record.context.assessment === 'confirmed')!.number;
const number = process.env.GHANA_POST_TRACKING_NUMBER || sample;
const url = process.env.FLARESOLVERR_URL;
const tracker = () => adapter({ env: {}, browserExecutablePath: null, recorder: NOOP_RECORDER, trawl: url ? new TrawlClient(url) : null });

describe('Ghana Post live tracker', () => {
  it.skipIf(!url)('reads the history of a real item past the page\'s reCAPTCHA', async () => {
    const result = await tracker().track({ number });
    expect(result.events!.length).toBeGreaterThan(0);
    for (const event of result.events!) expect(event.description).toMatch(/^[^<>]{1,1000}$/);
  }, 90_000);

  it.skipIf(!url)('answers a well-formed unknown item with a clean not-found', async () => {
    await expect(tracker().track({ number: process.env.GHANA_POST_UNKNOWN_NUMBER || 'EE123456785GH' })).rejects.toMatchObject({ kind: 'not_found' });
  }, 90_000);
});
