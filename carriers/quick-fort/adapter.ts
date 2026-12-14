import type { AdapterFactory, TrackingContext } from '../../core/adapter/index.js';
import { ChallengeError, TransportError } from '../../core/errors/index.js';
import type { CarrierResult } from '../../core/result/index.js';
import { runSteps } from '../../core/runner/index.js';
import { NOOP_RECORDER, type StepRecorder } from '../../core/telemetry/index.js';
import { trustingExpiredCertificate } from '../../core/transport/expiredCertificate.js';
import { decodeText, fetchBounded, userAgentOf } from '../../core/transport/index.js';
import { parseQuickFort, PROVIDER, quickFortNumber } from './parser.js';

export const QUICK_FORT_ENDPOINT = 'https://www.quick-fort.com/search_kuai_di/search/orderid/';

/**
 * The certificate www.quick-fort.com still sends past its expiry, Certum's for the host, by its SHA-256
 * fingerprint. A renewed certificate verifies as usual and needs no change here.
 */
const SERVED_CERTIFICATE = { host: 'www.quick-fort.com',
  fingerprint256: 'D5:EA:3B:55:A3:7F:CB:67:CE:6F:5F:4D:56:E0:C9:84:15:0C:4C:A5:DD:F0:0E:C4:4F:84:2C:11:CB:B1:57:4C' };
const trustingServed = trustingExpiredCertificate(SERVED_CERTIFICATE);

export class QuickFortTracker {
  readonly #fetcher: typeof fetch;

  /** The tracker is read trusting the certificate it still serves past its expiry, over the global fetch or a host's own fetcher. */
  constructor(private readonly options: { fetcher?: typeof fetch; recorder?: StepRecorder; userAgent?: string } = {}) {
    this.#fetcher = trustingServed(options.fetcher);
  }

  async fetch(raw: string, context: TrackingContext = {}): Promise<CarrierResult> {
    const number = quickFortNumber(raw);
    return runSteps({ carrier: 'quick-fort', budgetMs: context.budgetMs ?? 15_000, signal: context.signal,
      recorder: this.options.recorder ?? NOOP_RECORDER }, [{ id: 'direct', run: async ({ signal, remainingMs }) => {
      const { response, bytes } = await fetchBounded(`${QUICK_FORT_ENDPOINT}${number}`, {
        // The site answers HTTP 500 to a request without a language it can read, such as Node's `*`.
        signal, headers: { Accept: 'text/html', 'Accept-Language': 'zh-CN', 'User-Agent': userAgentOf(this.options.userAgent) },
      }, { provider: PROVIDER, timeoutMs: remainingMs, fetcher: this.#fetcher, maxBytes: 1_000_000, allowHttpStatuses: [404, 410] });
      if (!response.ok) throw new TransportError(PROVIDER, 'Quick Fort tracking endpoint is unavailable');
      const html = decodeText(bytes);
      if (/<title>\s*(?:Just a moment|Attention Required|Access Denied)|_cf_chl_opt/i.test(html.slice(0, 64_000))) {
        throw new ChallengeError(PROVIDER, 'Quick Fort answered with a block page');
      }
      return parseQuickFort(html, number);
    } }]);
  }
}

export const adapter: AdapterFactory = environment => {
  const tracker = new QuickFortTracker({ fetcher: environment.fetcher, recorder: environment.recorder, userAgent: environment.userAgent });
  // Rows of the planned timeline dated after the lookup wait until they are due.
  return { id: 'quick-fort', recordsSteps: true, plannedScans: true, steps: ['direct'], track: (input, context) => tracker.fetch(input.number, context) };
};
