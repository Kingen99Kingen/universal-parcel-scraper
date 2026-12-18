import { readerLanguage, type AdapterFactory } from '../../core/adapter/index.js';
import type { StepRecorder } from '../../core/telemetry/index.js';
import { jAndTAdapter, JAndTTracker } from '../j-and-t-au/official.js';
import { J_AND_T_DE_LANGUAGES, jAndTDeWorded } from './language.js';
import { J_AND_T_DE } from './parser.js';

/** The lookup the tracking page on www.jtexpress.de makes for the waybills typed in. */
export const J_AND_T_DE_API = J_AND_T_DE.api;

export class JAndTDeTracker extends JAndTTracker {
  constructor(options: { fetcher?: typeof fetch; recorder?: StepRecorder; userAgent?: string } = {}) {
    super(J_AND_T_DE, options);
  }
}

const tracked = jAndTAdapter(J_AND_T_DE);

/** The shared J&T adapter, asking in English, with the scans worded for the reader (`jAndTDeWorded`). */
export const adapter: AdapterFactory = (environment) => {
  const english = tracked(environment);
  return {
    ...english,
    track: async (input, context) => jAndTDeWorded(await english.track(input, context), readerLanguage(input, J_AND_T_DE_LANGUAGES) ?? 'en'),
  };
};
