import { accepted, recognizeFromLookup, type AdapterFactory, type TrackingContext } from '../../core/adapter/index.js';
import { TransportError } from '../../core/errors/index.js';
import type { CarrierResult } from '../../core/result/index.js';
import { runSteps } from '../../core/runner/index.js';
import { NOOP_RECORDER, type StepRecorder } from '../../core/telemetry/index.js';
import { decodeText, fetchBounded, userAgentOf } from '../../core/transport/index.js';
import { FLYKING_MAX_BYTES, normalizeFlykingNumber, parseFlykingResult, PROVIDER } from './parser.js';

export { normalizeFlykingNumber, parseFlykingResult } from './parser.js';

/** The tracker's page; with `cn` it answers one or more numbers. */
export const FLYKING_TRACKER = 'https://www.flyking.in/track/';
// A redirect or a missing route is a moved page; 403 is the host's refusal of the network.
const MOVED = [301, 302, 303, 307, 308, 404, 410];
const REFUSED = /^Not available from your country\b/;
// The host answers only Indian networks, through which a read can be slow.
const DEFAULT_BUDGET_MS = 20_000;

export class FlykingTracker {
  constructor(private readonly options: { fetcher?: typeof fetch; recorder?: StepRecorder; userAgent?: string } = {}) {}

  async fetch(raw: string, context: TrackingContext = {}): Promise<CarrierResult> {
    const number = normalizeFlykingNumber(raw);
    const url = `${FLYKING_TRACKER}?${new URLSearchParams({ cn: number })}`;
    return runSteps({ carrier: PROVIDER, budgetMs: context.budgetMs ?? DEFAULT_BUDGET_MS, signal: context.signal,
      recorder: this.options.recorder ?? NOOP_RECORDER }, [{ id: 'direct', run: async ({ signal, remainingMs }) => {
      // The page's own script asks for the result alone, as htmx does.
      const { response, bytes } = await fetchBounded(url, { method: 'GET', signal, headers: {
        Accept: 'text/html', 'Accept-Language': 'en-IN,en;q=0.9', 'HX-Request': 'true', 'HX-Current-URL': FLYKING_TRACKER,
        Referer: FLYKING_TRACKER, 'User-Agent': userAgentOf(this.options.userAgent),
      } }, { provider: PROVIDER, timeoutMs: Math.max(1, Math.floor(remainingMs)), maxBytes: FLYKING_MAX_BYTES,
        redirect: 'manual', allowHttpStatuses: [...MOVED, 403], fetcher: this.options.fetcher });
      const body = decodeText(bytes);
      if (response.status === 403 && REFUSED.test(body.trim())) {
        throw new TransportError(PROVIDER, 'Flyking answers only Indian networks', { status: 403 });
      }
      if (response.status !== 200) throw new TransportError(PROVIDER, 'Flyking moved its tracking page', { status: response.status });
      return parseFlykingResult(body, number);
    } }]);
  }
}

export const adapter: AdapterFactory = (environment) => {
  const tracker = new FlykingTracker({ fetcher: environment.fetcher, recorder: environment.recorder, userAgent: environment.userAgent });
  return {
    id: PROVIDER, recordsSteps: true, steps: ['direct'],
    track: (input, context) => tracker.fetch(input.number, context),
    recognize: (number, context) => recognizeFromLookup(() => tracker.fetch(number, context),
      () => accepted(() => normalizeFlykingNumber(number))),
  };
};
