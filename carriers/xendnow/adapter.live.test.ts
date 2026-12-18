import { describe, expect, it } from 'vitest';
import { carrierErrorKind } from '../../core/errors/index.js';
import { NOOP_RECORDER } from '../../core/telemetry/index.js';
import { createTracker } from '../../facade/index.js';
import { adapter } from './adapter.js';
import numbers from './numbers.json' with { type: 'json' };

const direct = () => adapter({ recorder: NOOP_RECORDER, env: {}, trawl: null, browserExecutablePath: null });
// The tracking page's example box, unless another is given.
const NUMBER = process.env.XENDNOW_TRACKING_NUMBER ?? numbers.records[0]!.number;

// XendNow's CloudFront refuses networks outside the region, GitHub runners included: a refusal proves neither
// breakage nor health.
const REFUSED = 'XendNow refused this network: the lookup remains unverified';
const refused = (error: unknown) => carrierErrorKind(error) === 'challenge'
  || (error as { attempts?: { kind: string }[] }).attempts?.some((attempt) => attempt.kind === 'challenge');

// Malaysia keeps UTC+08:00 all year, so its wall clock now is eight hours ahead of UTC.
const malaysiaNow = () => new Date(Date.now() + 8 * 3_600_000).toISOString();

describe('XendNow live retrieval', () => {
  it('retrieves the requested box with providers disabled', async (context) => {
    const answer = await createTracker({ providers: [] }).track({ number: NUMBER, carrier: 'xendnow' }).catch((error: unknown) => {
      if (refused(error)) return null;
      throw error;
    });
    if (!answer) return context.skip(REFUSED);
    expect(answer).toMatchObject({ carrier: 'xendnow', source: 'xendnow' });
    expect(answer.attempts[0]).toMatchObject({ source: 'xendnow', kind: 'ok' });
    const { result } = answer;
    expect(result.events.length).toBeGreaterThan(0);
    // Coded wordings on a wall clock, none in the future.
    expect(result.events.every((event) => /^\d{1,3}$/.test(String(event.provider_code)) && event.description
      && event.local_time && event.local_time <= malaysiaNow())).toBe(true);
  });

  it('reads an unknown box as not found', async (context) => {
    const unknown = process.env.XENDNOW_UNKNOWN_NUMBER ?? 'EX03991231ZZ9999';
    const error: unknown = await direct().track({ number: unknown }).then(() => undefined, (caught: unknown) => caught);
    if (refused(error)) return context.skip(REFUSED);
    expect(error).toMatchObject({ kind: 'not_found' });
  });
});
