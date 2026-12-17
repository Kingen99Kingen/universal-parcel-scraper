import { describe, expect, it } from 'vitest';
import { NOOP_RECORDER } from '../../core/telemetry/index.js';
import { adapter } from './adapter.js';
import numbers from './numbers.json' with { type: 'json' };

const direct = () => adapter({ recorder: NOOP_RECORDER, env: {}, trawl: null, browserExecutablePath: null });
// An archived text-message link of a public sample, unless another link and its tracking code are given.
const sample = numbers.records.find((record) => /\/tl\/[^/]+$/.test(record.source.url))!;
const LINK = process.env.STEADFAST_TRACKING_URL ?? sample.source.url.replace(/^https:\/\/web\.archive\.org\/web\/\d+\//, '');
const CODE = process.env.STEADFAST_TRACKING_URL ? process.env.STEADFAST_TRACKING_CODE : sample.number;

describe('Steadfast live retrieval', () => {
  it('opens the parcel its link names, headed with its tracking code', async () => {
    const answer = await direct().track({ number: CODE ?? new URL(LINK).pathname.split('/')[2]!.replace(/[-_]/g, '').toUpperCase(), trackingUrl: LINK },
      { budgetMs: 30_000 });
    expect(answer).toMatchObject({ last_status_text: expect.any(String) });
    for (const event of answer.events ?? []) expect(event.local_time).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  }, 45_000);

  it('reads a link Steadfast never sent as not found', async () => {
    const unknown = 'Zz9Yy8Xx7Ww6Vv5Uu4Tt3Ss2Rr1Qq0Pp';
    await expect(direct().track({ number: unknown.toUpperCase(), trackingUrl: `https://steadfast.com.bd/tl/${unknown}` }, { budgetMs: 30_000 }))
      .rejects.toMatchObject({ kind: 'not_found' });
  }, 45_000);
});
