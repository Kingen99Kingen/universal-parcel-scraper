import { describe, expect, it } from 'vitest';
import { NOOP_RECORDER } from '../../core/telemetry/index.js';
import { TrawlClient } from '../../core/transport/trawl.js';
import { adapter } from './adapter.js';

// A public sample (source in numbers.json), which BUFFALO shows only with its recipient's phone digits.
const sample = 'BUFZA6051394216YQ';
const number = process.env.BUFFALO_EX_TRACKING_NUMBER;
const digits = process.env.BUFFALO_EX_PHONE_DIGITS;
const url = process.env.FLARESOLVERR_URL;
const tracker = () => adapter({ env: {}, browserExecutablePath: null, recorder: NOOP_RECORDER, trawl: url ? new TrawlClient(url) : null });

describe('BUFFALO live tracker', () => {
  it.skipIf(!url || !number || !digits)("reads a parcel's history with its recipient's phone digits", async () => {
    const result = await tracker().track({ number: number!, phoneDigits: digits });
    expect(result.events!.length).toBeGreaterThan(0);
    for (const event of result.events!) expect(event.time).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/);
  }, 150_000);

  it.skipIf(!url)('asks for the digits again when the tracker finds nothing under them', async () => {
    await expect(tracker().track({ number: sample, phoneDigits: '0000' }))
      .rejects.toMatchObject({ kind: 'input_required', field: 'phoneDigits', reason: 'phone_digits_mismatch' });
  }, 150_000);
});
