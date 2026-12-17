import { describe, expect, it } from 'vitest';
import { NOOP_RECORDER } from '../../core/telemetry/index.js';
import { createTracker } from '../../facade/index.js';
import { adapter } from './adapter.js';

const direct = () => adapter({ recorder: NOOP_RECORDER, env: {}, trawl: null, browserExecutablePath: null });
const KNOWN = process.env.IDEXPRESS_TRACKING_NUMBER;
// The last four digits of the parcel's recipient's or sender's phone, kept outside the repository.
const DIGITS = process.env.IDEXPRESS_PHONE_DIGITS;
// Made-up phone digits, for the control without the parcel's.
const MADE_UP = '0042';

describe('ID Express live retrieval', () => {
  it.skipIf(!KNOWN || !DIGITS)('retrieves the history of the requested waybill with its phone digits, providers disabled', async () => {
    const answer = await createTracker({ providers: [] }).track({ number: KNOWN!, carrier: 'idexpress', phoneDigits: DIGITS! });
    expect(answer).toMatchObject({ carrier: 'idexpress', source: 'idexpress' });
    expect(answer.attempts[0]).toMatchObject({ source: 'idexpress', kind: 'ok' });
    expect(answer.result.events.length).toBeGreaterThan(0);
    expect(answer.result.events.every((event) => event.description && event.provider_code && !event.local_time
      && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+07:00$/.test(String(event.time)))).toBe(true);
  }, 45_000);

  it.skipIf(!KNOWN || Boolean(DIGITS))('reads the check, and refuses made-up digits as the check reads the waybill', async () => {
    const known = await direct().recognize!(KNOWN!, {});
    if (known.known) {
      await expect(direct().track({ number: KNOWN! })).rejects.toMatchObject({ kind: 'input_required', reason: 'parcel_found' });
      await expect(direct().track({ number: KNOWN!, phoneDigits: MADE_UP }))
        .rejects.toMatchObject({ kind: 'input_required', field: 'phoneDigits', reason: 'phone_digits_mismatch' });
    } else {
      // A waybill past its tracking window, or one ID Express does not know: inconclusive, never not found.
      await expect(direct().track({ number: KNOWN! })).rejects.toMatchObject({ kind: 'indeterminate', reason: 'portal_not_found' });
      await expect(direct().track({ number: KNOWN!, phoneDigits: MADE_UP }))
        .rejects.toMatchObject({ kind: 'indeterminate', reason: 'portal_not_found' });
    }
  }, 45_000);
});
