import type { AdapterFactory, TrackingContext } from '../../core/adapter/index.js';
import { ChallengeError } from '../../core/errors/index.js';
import type { CarrierResult } from '../../core/result/index.js';
import { runSteps } from '../../core/runner/index.js';
import { NOOP_RECORDER, type StepRecorder } from '../../core/telemetry/index.js';
import { TRAWL_TRANSPORT_ALLOWANCE_MS, type TrawlClient } from '../../core/transport/trawl.js';
import { fetchMaerskInBrowser } from './browser.js';
import { maerskQuery, PROVIDER } from './parser.js';
import { fetchMaerskThroughTrawl, TRAWL_LIMIT_MS } from './trawl.js';

export { containerCheckDigit, maerskLookupUrl, maerskPageUrl, maerskQuery, maerskResult } from './parser.js';
export type { MaerskQuery } from './parser.js';

const DEFAULT_BUDGET_MS = 45_000;
/** The shared local browser serves one lookup for at most a minute. */
const BROWSER_LIMIT_MS = 60_000;

export interface MaerskTrackerOptions {
  /** The browser service, whose browser Akamai lets through to the page's lookup. */
  trawl?: TrawlClient | null;
  fetcher?: typeof fetch;
  /** A local Chromium, used without the browser service; Akamai refuses the lookup without the sensor data Maersk's page sends. */
  executablePath?: string | null;
  recorder?: StepRecorder;
}

export class MaerskTracker {
  readonly #trawl: TrawlClient | null;
  readonly #fetcher: typeof fetch | undefined;
  readonly #executablePath: string | null;
  readonly #recorder: StepRecorder;

  constructor(options: MaerskTrackerOptions = {}) {
    this.#trawl = options.trawl ?? null;
    this.#fetcher = options.fetcher;
    this.#executablePath = options.executablePath ?? null;
    this.#recorder = options.recorder ?? NOOP_RECORDER;
  }

  async fetch(raw: string, context: TrackingContext = {}): Promise<CarrierResult> {
    context.signal?.throwIfAborted();
    const query = maerskQuery(raw);
    const trawl = this.#trawl, executablePath = this.#executablePath;
    if (!trawl && !executablePath) throw new ChallengeError(PROVIDER, 'Maersk requires the browser tracking service or TRACKING_CHROMIUM_PATH');
    const budgetMs = context.budgetMs ?? (trawl ? TRAWL_LIMIT_MS + TRAWL_TRANSPORT_ALLOWANCE_MS : DEFAULT_BUDGET_MS);
    if (!Number.isFinite(budgetMs) || budgetMs <= 0) throw new TypeError('Maersk budget must be positive');
    // Akamai refuses a server's own Chromium, so with the browser service at hand the local one is not tried.
    return runSteps<CarrierResult>({ carrier: 'maersk', budgetMs, signal: context.signal, recorder: this.#recorder }, [
      { id: 'trawl', enabled: Boolean(trawl), run: ({ signal, remainingMs }) => fetchMaerskThroughTrawl(query, trawl!, this.#fetcher, signal, remainingMs) },
      { id: 'browser', enabled: !trawl, run: ({ signal, remainingMs }) => fetchMaerskInBrowser(query, executablePath!, signal,
        Math.min(BROWSER_LIMIT_MS, Math.max(1, Math.floor(remainingMs)))) },
    ]);
  }
}

export const adapter: AdapterFactory = environment => {
  const tracker = new MaerskTracker({ trawl: environment.trawl, fetcher: environment.fetcher, executablePath: environment.browserExecutablePath,
    recorder: environment.recorder });
  return { id: 'maersk', recordsSteps: true, steps: ['trawl', 'browser'], track: (input, context) => tracker.fetch(input.number, context) };
};
