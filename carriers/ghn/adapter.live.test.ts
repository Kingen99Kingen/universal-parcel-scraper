import { describe, expect, it } from 'vitest';
import { NOOP_RECORDER } from '../../core/telemetry/index.js';
import { TrawlClient } from '../../core/transport/trawl.js';
import { adapter } from './adapter.js';

// A public sample (source in numbers.json), asked with made-up digits: GHN refuses them as it does an unknown code.
const SAMPLE = 'G8GN73LB';
const WRONG = '0042';
const KNOWN = process.env.GHN_TRACKING_NUMBER;
// The last four digits of the parcel's recipient's or sender's phone, kept outside the repository.
const DIGITS = process.env.GHN_PHONE_DIGITS;
const url = process.env.FLARESOLVERR_URL;
const tracker = () => adapter({ env: {}, browserExecutablePath: null, recorder: NOOP_RECORDER, trawl: url ? new TrawlClient(url) : null });

describe('GHN live tracker', () => {
  it.skipIf(!url || !KNOWN || !DIGITS)('reads the history of the requested order with its phone digits', async () => {
    const result = await tracker().track({ number: KNOWN!, phoneDigits: DIGITS! });
    expect(result.events!.length).toBeGreaterThan(0);
    expect(result.status).not.toBe('unknown');
    for (const event of result.events!) expect(event.provider_code).toMatch(/^[a-z_]{2,40}$/);
  }, 90_000);

  it.skipIf(!url)('gets a pass past the page\'s Turnstile and hears the digits refused', async () => {
    await expect(tracker().track({ number: SAMPLE, phoneDigits: WRONG }))
      .rejects.toMatchObject({ kind: 'input_required', field: 'phoneDigits', reason: 'phone_digits_mismatch' });
  }, 90_000);

  it('asks for the phone digits without a request', async () => {
    await expect(tracker().track({ number: SAMPLE })).rejects.toMatchObject({ kind: 'input_required', field: 'phoneDigits' });
  });
});
