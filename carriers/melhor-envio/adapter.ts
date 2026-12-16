import { accepted, recognizeFromLookup, type AdapterFactory, type TrackingContext } from '../../core/adapter/index.js';
import { ChallengeError, SchemaError, TransportError } from '../../core/errors/index.js';
import type { CarrierResult } from '../../core/result/index.js';
import { runSteps } from '../../core/runner/index.js';
import { firstAttemptMs, networkRetryStep } from '../../core/runner/networkRetry.js';
import { NOOP_RECORDER, type StepRecorder } from '../../core/telemetry/index.js';
import { decodeText, fetchBounded, userAgentOf } from '../../core/transport/index.js';
import { melhorEnvioRequestNumber } from './number.js';
import { MELHOR_ENVIO_MAX_BYTES, parseMelhorEnvio, PROVIDER } from './parser.js';

/** The GraphQL service Melhor Rastreio's tracker at melhorrastreio.com.br asks. */
export const MELHOR_RASTREIO_API = 'https://melhor-rastreio-api.melhorrastreio.com.br/graphql';
const SITE = 'https://melhorrastreio.com.br';
const REDIRECTS = [301, 302, 303, 307, 308];
const GONE = [404, 405, 410];
const DEFAULT_BUDGET_MS = 20_000;

/** The tracker's `searchParcel` mutation, asking only for the fields the parser reads. */
export const MELHOR_ENVIO_QUERY = 'mutation searchParcel($tracker: TrackerSearchInput!) { result: searchParcel(tracker: $tracker) '
  + '{ lastStatus estimatedDelivery store { name } trackers { type trackingCode } '
  + 'trackingEvents { trackerType trackingCode createdAt flag title description location { city state } } } }';

/** The request body the tracker sends for a Melhor Envio code. */
export function melhorEnvioRequestBody(number: string): string {
  return JSON.stringify({ operationName: 'searchParcel', query: MELHOR_ENVIO_QUERY,
    variables: { tracker: { trackingCode: number, type: 'melhorenvio' } } });
}

export class MelhorEnvioTracker {
  constructor(private readonly options: { fetcher?: typeof fetch; recorder?: StepRecorder; userAgent?: string } = {}) {}

  private async read(number: string, signal: AbortSignal, timeoutMs: number): Promise<CarrierResult> {
    const { response, bytes } = await fetchBounded(MELHOR_RASTREIO_API, { method: 'POST', signal, headers: {
      Accept: 'application/json', 'Content-Type': 'application/json', Origin: SITE, Referer: `${SITE}/`,
      'User-Agent': userAgentOf(this.options.userAgent),
    }, body: melhorEnvioRequestBody(number) }, { provider: PROVIDER, timeoutMs: Math.max(1, Math.floor(timeoutMs)),
      maxBytes: MELHOR_ENVIO_MAX_BYTES, redirect: 'manual', fetcher: this.options.fetcher,
      allowHttpStatuses: [...REDIRECTS, ...GONE, 400, 403] });
    const body = decodeText(bytes);
    if (response.status === 403) throw new ChallengeError(PROVIDER, 'Melhor Rastreio refused the lookup', { status: 403 });
    if (REDIRECTS.includes(response.status)) throw new SchemaError(PROVIDER, 'Melhor Rastreio redirected its tracking service', { status: response.status });
    if (GONE.includes(response.status)) throw new TransportError(PROVIDER, 'Melhor Rastreio\'s tracking service is unavailable', { status: response.status });
    // A query the service no longer takes comes back as HTTP 400 with the GraphQL errors.
    if (response.status === 400) throw new SchemaError(PROVIDER, 'Melhor Rastreio refused the tracking query', { status: 400 });
    return parseMelhorEnvio(body, number);
  }

  async fetch(raw: string, context: TrackingContext = {}): Promise<CarrierResult> {
    const number = melhorEnvioRequestNumber(raw);
    // A lookup that fails to reach Melhor Rastreio, or hangs, is asked again once: the first try gets half of
    // the budget.
    return runSteps({ carrier: 'melhor-envio', budgetMs: context.budgetMs ?? DEFAULT_BUDGET_MS, signal: context.signal,
      recorder: this.options.recorder ?? NOOP_RECORDER }, [
      { id: 'direct', run: ({ signal, remainingMs }) => this.read(number, signal, firstAttemptMs(remainingMs)) },
      networkRetryStep(({ signal, remainingMs }) => this.read(number, signal, remainingMs)),
    ]);
  }
}

export const adapter: AdapterFactory = (environment) => {
  const tracker = new MelhorEnvioTracker({ fetcher: environment.fetcher, recorder: environment.recorder, userAgent: environment.userAgent });
  return {
    id: 'melhor-envio', recordsSteps: true, steps: ['direct', 'retry'],
    track: (input, context) => tracker.fetch(input.number, context),
    recognize: (number, context) => recognizeFromLookup(() => tracker.fetch(number, context),
      () => accepted(() => melhorEnvioRequestNumber(number))),
  };
};
