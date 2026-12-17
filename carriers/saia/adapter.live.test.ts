import { describe, expect, it } from 'vitest';
import { NOOP_RECORDER } from '../../core/telemetry/index.js';
import { TrawlClient } from '../../core/transport/trawl.js';
import { adapter } from './adapter.js';

const url = process.env.FLARESOLVERR_URL;
const environment = (trawl: TrawlClient | null) => ({ recorder: NOOP_RECORDER, env: {}, trawl, browserExecutablePath: null });
const tracker = () => adapter(environment(url ? new TrawlClient(url) : null));
const direct = () => adapter(environment(null));

describe('Saia live retrieval', () => {
  it.skipIf(!process.env.SAIA_TRACKING_NUMBER || !url)('retrieves the history of the requested PRO past the tracker’s Turnstile', async () => {
    const number = process.env.SAIA_TRACKING_NUMBER!;
    const result = await tracker().track({ number });
    expect(result.current_stage).toBeDefined();
    expect(result.events!.length).toBeGreaterThan(0);
    // Every clock is the terminal's own, without an offset.
    expect(result.last_update).toBeNull();
    expect(result.events!.every(event => event.time === undefined && event.description && event.provider_code)).toBe(true);
    // Plain HTTP recognition confirms the PRO, or meets the Turnstile challenge while Saia asks for it.
    if (/^\d{11}$/.test(number)) {
      const recognized = await direct().recognize!(number).catch((error: unknown) => error);
      expect(recognized).toMatchObject(recognized instanceof Error ? { kind: 'challenge' } : { known: true });
    }
  }, 120_000);

  it.skipIf(!process.env.SAIA_UNKNOWN_NUMBER || !url)('reads the service’s answer for an unknown PRO as not found', async () => {
    await expect(tracker().track({ number: process.env.SAIA_UNKNOWN_NUMBER! })).rejects.toMatchObject({ kind: 'not_found' });
  }, 120_000);
});
