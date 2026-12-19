import { describe, expect, it } from 'vitest';
import { NOOP_RECORDER } from '../../core/telemetry/index.js';
import { TrawlClient } from '../../core/transport/trawl.js';
import { adapter } from './adapter.js';

const number = process.env.PASAREX_TRACKING_NUMBER, unknown = process.env.PASAREX_UNKNOWN_NUMBER;
const url = process.env.FLARESOLVERR_URL, chrome = process.env.PASAREX_DEVTOOLS_WS_ENDPOINT;
const env = Object.fromEntries(['PASAREX_DEVTOOLS_WS_ENDPOINT', 'PASAREX_DEVTOOLS_PROXY_SERVER', 'SPEECH_RECOGNITION_URL', 'PASAREX_BROWSER_PROXY_URL']
  .flatMap(name => (process.env[name] ? [[name, process.env[name]]] : [])));
const tracker = () => adapter({ env, browserExecutablePath: null, recorder: NOOP_RECORDER, trawl: url ? new TrawlClient(url) : null });
describe('PasarEX live tracking', () => {
  it.skipIf(!number || (!url && !chrome))('returns number-bound rows on the station clock', async () => {
    const result = await tracker().track({ number: number! });
    expect(result.events!.length).toBeGreaterThan(0);
    expect(result.events!.every(e => e.local_time && e.description && !e.time)).toBe(true);
  }, 240000);
  it.skipIf(!unknown || (!url && !chrome))('reads the tracker\'s notice as not found', async () => {
    await expect(tracker().track({ number: unknown! })).rejects.toMatchObject({ kind: 'not_found' });
  }, 240000);
});
