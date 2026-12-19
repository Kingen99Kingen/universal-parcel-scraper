import { recognizeFromLookup, type AdapterFactory, type TrackingContext } from '../../core/adapter/index.js';
import { isFreightwaysGlobalReference } from '../../core/detection/freightwaysGlobal.js';
import { ChallengeError, NoHistoryError, SchemaError, TransportError } from '../../core/errors/index.js';
import type { CarrierResult } from '../../core/result/index.js';
import { runSteps } from '../../core/runner/index.js';
import { firstAttemptMs, networkRetryStep } from '../../core/runner/networkRetry.js';
import { NOOP_RECORDER, type StepRecorder } from '../../core/telemetry/index.js';
import { decodeText, fetchBounded } from '../../core/transport/boundedFetch.js';
import { userAgentOf } from '../../core/transport/userAgent.js';
import { normalizeFreightwaysGlobalNumber, OtherShipperJobError, parseFreightwaysGlobal, freightwaysGlobalUrl, PROVIDER } from './parser.js';

// The page takes about two seconds, and over three: a first read halved below that, as
// recognition's short budget would be, times out before the page answers.
const FIRST_READ_MS = 3_000;

export class FreightwaysGlobalTracker {
  constructor(private readonly options: { fetcher?: typeof fetch; userAgent?: string; recorder?: StepRecorder } = {}) {}

  async fetch(raw: string, context: TrackingContext = {}): Promise<CarrierResult> {
    context.signal?.throwIfAborted();
    const number = normalizeFreightwaysGlobalNumber(raw), url = freightwaysGlobalUrl(number);
    const read = async (signal: AbortSignal, timeoutMs: number): Promise<CarrierResult> => {
      const { response, bytes } = await fetchBounded(url, { signal,
        headers: { Accept: 'text/html', 'User-Agent': userAgentOf(this.options.userAgent) },
      }, { provider: PROVIDER, fetcher: this.options.fetcher, timeoutMs: Math.max(1, Math.floor(timeoutMs)), maxBytes: 1024 * 1024,
        redirect: 'manual', allowHttpStatuses: [301, 302, 303, 307, 308, 401, 403, 404, 410] });
      signal.throwIfAborted();
      if (response.status === 403) throw new ChallengeError(PROVIDER, `${PROVIDER} refused public tracking`);
      if (response.status !== 200) throw new TransportError(PROVIDER, `${PROVIDER} tracking is unavailable`, { status: response.status });
      if (response.url && response.url !== url) throw new SchemaError(PROVIDER, `${PROVIDER} returned another tracking route`);
      const text = decodeText(bytes).replace(/^\uFEFF/, '');
      if (response.headers.get('cf-mitigated') === 'challenge' || /_cf_chl_opt|cf-turnstile|hcaptcha|grecaptcha|<title>\s*(?:Just a moment|Access Denied|Attention Required)|verify (?:that )?you are human|checking your browser/i.test(text.slice(0, 64_000))) {
        throw new ChallengeError(PROVIDER, `${PROVIDER} returned browser verification`);
      }
      return parseFreightwaysGlobal(text, number);
    };
    return runSteps({ carrier: 'freightways-global', budgetMs: context.budgetMs ?? 15_000, signal: context.signal,
      recorder: this.options.recorder ?? NOOP_RECORDER }, [
      { id: 'direct', run: ({ signal, remainingMs }) => read(signal, firstAttemptMs(remainingMs, FIRST_READ_MS)) },
      networkRetryStep(({ signal, remainingMs }) => read(signal, remainingMs)),
    ]);
  }
}

export const adapter: AdapterFactory = environment => {
  const tracker = new FreightwaysGlobalTracker({ fetcher: environment.fetcher, userAgent: environment.userAgent, recorder: environment.recorder });
  return { id: 'freightways-global', recordsSteps: true, steps: ['direct', 'retry'], track: (input, context) => tracker.fetch(input.number, context),
    recognize: async (number, context) => {
      try {
        return await recognizeFromLookup(() => tracker.fetch(number, context), () => isFreightwaysGlobalReference(number));
      } catch (error) {
        // The search finds no shipment under the number: the page's own answer, though an expired history reads the same.
        if (error instanceof NoHistoryError && error.reason === 'expired_or_unknown') return { known: false };
        if (error instanceof OtherShipperJobError) return { known: false };
        throw error;
      }
    } };
};
