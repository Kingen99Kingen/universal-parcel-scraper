import type { AdapterFactory, TrackingContext } from '../../core/adapter/index.js';
import { IndeterminateError } from '../../core/errors/index.js';
import type { CarrierResult } from '../../core/result/index.js';
import { runSteps } from '../../core/runner/index.js';
import { firstAttemptMs, isNetworkFailure } from '../../core/runner/networkRetry.js';
import { NOOP_RECORDER, type StepRecorder } from '../../core/telemetry/index.js';
import { FIRST_LINE_SITE, normalizeFirstLineNumber, parseFirstLine } from './parser.js';
import { readTrackQuery, trackQueryPage } from './trackQuery.js';

/** The tracking page, which opens the session and signs the lookup's address for it. */
export const FIRST_LINE_PAGE = trackQueryPage(FIRST_LINE_SITE);
// The tracker says it does not know a waybill it holds on some lookups and lists its scans on
// another: up to two more lookups, each in a new session, before that answer stands.
const UNLISTED_RETRIES = 2;

/** The tracker's answer that it does not know the waybill. */
const unlisted = (error: unknown): boolean => error instanceof IndeterminateError && error.reason === 'portal_not_found';

export class FirstLineTracker {
  constructor(private readonly options: { fetcher?: typeof fetch; recorder?: StepRecorder; userAgent?: string } = {}) {}

  async fetch(raw: string, context: TrackingContext = {}): Promise<CarrierResult> {
    const number = normalizeFirstLineNumber(raw);
    // One attempt opens a session on the tracking page and posts the number to the address it signed, as the page's script does.
    const attempt = async (signal: AbortSignal, timeoutMs: number): Promise<CarrierResult> =>
      parseFirstLine(await readTrackQuery(FIRST_LINE_SITE, number, this.options, signal, timeoutMs), number);
    // An attempt that fails to reach the tracker, or hangs, gets one more in a new session:
    // the first gets half of the budget, so the retry fits in the rest. The tracker's "not
    // found" gets up to two more, each with its share of what is left.
    return runSteps({ carrier: 'first-line', budgetMs: context.budgetMs ?? 15_000, signal: context.signal,
      recorder: this.options.recorder ?? NOOP_RECORDER }, [
      { id: 'direct', run: ({ signal, remainingMs }) => attempt(signal, firstAttemptMs(remainingMs)) },
      { id: 'retry', recovers: (error) => isNetworkFailure(error) || unlisted(error), run: async ({ signal, remainingMs, previousError }) => {
        if (!unlisted(previousError)) return attempt(signal, remainingMs);
        const deadline = performance.now() + remainingMs;
        for (let left = UNLISTED_RETRIES; ; left -= 1) {
          try {
            return await attempt(signal, Math.max(1, Math.floor((deadline - performance.now()) / left)));
          } catch (error) {
            if (left === 1 || !unlisted(error)) throw error;
          }
        }
      } },
    ]);
  }
}

export const adapter: AdapterFactory = (environment) => {
  const tracker = new FirstLineTracker({ fetcher: environment.fetcher, recorder: environment.recorder, userAgent: environment.userAgent });
  return {
    id: 'first-line', recordsSteps: true, steps: ['direct', 'retry'],
    track: (input, context) => tracker.fetch(input.number, context),
  };
};
