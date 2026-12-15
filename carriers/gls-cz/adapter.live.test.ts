import { describe, expect, it } from 'vitest';
import { NOOP_RECORDER } from '../../core/telemetry/index.js';
import { adapter } from './adapter.js';
import corpus from './numbers.json' with { type: 'json' };

const instance = () => adapter({ fetcher: fetch, env: {}, recorder: NOOP_RECORDER, trawl: null, browserExecutablePath: null });

// Public archived replies of GLS Czech Republic's tracking service. GLS drops a parcel after some months,
// so the test needs one of them to be found, not all.
const confirmed = (corpus.records as { number: string; context?: { assessment?: string } }[])
  .filter(record => record.context?.assessment === 'confirmed').map(record => record.number);

describe('GLS Czech Republic live retrieval', () => {
  it('reads the status of a public parcel from the Czech overview', async () => {
    const results = [];
    for (const number of confirmed) {
      try {
        results.push(await instance().track({ number }));
      } catch (error) {
        expect(error).toMatchObject({ kind: 'not_found' });
      }
    }
    // When every record has expired, add a fresher public report to numbers.json.
    expect(results.length).toBeGreaterThan(0);
    for (const result of results) expect(result).toMatchObject({ timezone: 'Europe/Prague' });
    // GLS Online's scans give a parcel its history; without them the overview's status stands alone.
    for (const result of results) expect(result.summary_only === true || (result.events?.length ?? 0) > 0).toBe(true);
    expect(results.some(result => (result.events?.length ?? 0) > 0)).toBe(true);
  }, 60_000);

  it('reads a number GLS Czech Republic never issued as not found', async () => {
    await expect(instance().track({ number: '0000000001' })).rejects.toMatchObject({ kind: 'not_found' });
  });
});
