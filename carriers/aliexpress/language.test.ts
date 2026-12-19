import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { sameInstantIdentityPolicy } from '../../core/catalog/eventIdentity.js';
import { statusMapAnswer } from '../../core/catalog/statusMaps.js';
import { scanTemplate } from '../../core/status/templates.js';
import { NOOP_RECORDER } from '../../core/telemetry/index.js';
import { adapter } from './adapter.js';
import { CAINIAO_LANGUAGES, CAINIAO_SENTENCES, cainiaoEnglish, cainiaoSentence } from './language.js';

// The synthetic delivered module, its scans worded as Cainiao's standard steps; the third keeps a carrier's own wording.
const MODULE = JSON.parse(readFileSync(new URL('./fixtures/delivered.json', import.meta.url), 'utf8')) as { module: Array<Record<string, unknown>> };
const STEPS = [
  { actionCode: 'GTMS_SIGNED', standerdDesc: '[Exampleville] Package delivered', timeStr: '2026-03-04 10:15:00', timeZone: 'GMT+1', time: 1772590500000 },
  { actionCode: 'GTMS_DO_DEPART', standerdDesc: '[Example City] Out for delivery', timeStr: '2026-03-04 07:02:00', timeZone: 'GMT+1', time: 1772578920000 },
  { actionCode: 'GTMS_ACCEPT', standerdDesc: 'Parcel handed to the courier', timeStr: '2026-03-03 18:00:00', timeZone: 'GMT+1', time: 1772557200000 },
  { actionCode: 'CC_EX_SUCCESS', standerdDesc: 'Export customs clearance complete', timeStr: '2026-02-26 09:00:00', timeZone: 'GMT+8', time: 1772067600000 },
  { actionCode: 'SC_INBOUND_SUCCESS', standerdDesc: '[Example Hub] Processing at sorting center', timeStr: '2026-02-24 09:00:00', timeZone: 'GMT+8', time: 1771894800000 },
];
const REPLY = JSON.stringify({
  ...MODULE,
  module: [{ ...MODULE.module[0], latestTrace: STEPS[0], detailList: STEPS }],
});

function detailApi() {
  const asked: string[] = [];
  const fetcher = vi.fn(async (url: string | URL | Request) => {
    asked.push(String(url));
    return new Response(REPLY, { headers: { 'content-type': 'application/json' } });
  });
  return { asked, fetcher: fetcher as unknown as typeof fetch };
}

const environment = { recorder: NOOP_RECORDER, trawl: null, browserExecutablePath: null, env: {} };

describe('Cainiao in the reader’s language', () => {
  it('asks in English and words the standard steps and the latest status for a reader of another language', async () => {
    const english = await adapter({ ...environment, fetcher: detailApi().fetcher }).track({ number: 'LP00000000000001' }, { budgetMs: 5_000 });
    const { asked, fetcher } = detailApi();
    const french = await adapter({ ...environment, fetcher }).track({ number: 'LP00000000000001', language: 'fr-CH' }, { budgetMs: 5_000 });
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((url) => new URL(url).searchParams.get('lang') === 'en-US')).toBe(true);
    expect(french.last_status_text).toBe('Colis livré');
    expect(french.events?.map((event) => [event.description, event.location])).toEqual([
      ['Colis livré', 'Exampleville'],
      ['En cours de livraison', 'Example City'],
      ['Parcel handed to the courier', ''],
      ["Dédouanement d'export terminé", ''],
      ['Traitement au centre de tri', 'Example Hub'],
    ]);
    // The reader's language changes the words only.
    const words = (event: object) => ({ ...event, description: '' });
    expect({ ...french, last_status_text: '', events: french.events?.map(words) })
      .toEqual({ ...english, last_status_text: '', events: english.events?.map(words) });
  });

  it('leaves a step in English where its translation would mislead, and for a language Cainiao does not word', async () => {
    const spanish = await adapter({ ...environment, fetcher: detailApi().fetcher }).track({ number: 'LP00000000000001', language: 'es-MX' }, { budgetMs: 5_000 });
    expect(spanish.events?.map((event) => event.description)).toEqual([
      'Paquete entregado', 'En proceso de entrega', 'Parcel handed to the courier', 'Export customs clearance complete', 'Procesando en el centro de distribución',
    ]);
    const japanese = await adapter({ ...environment, fetcher: detailApi().fetcher }).track({ number: 'LP00000000000001', language: 'ja' }, { budgetMs: 5_000 });
    expect(japanese.events?.map((event) => event.description)).toEqual([
      'Package delivered', 'Out for delivery', 'Parcel handed to the courier', 'Export customs clearance complete', 'Processing at sorting center',
    ]);
    // A delivering carrier's sentence under a standard code stays as it came.
    expect(cainiaoSentence('GTMS_SIGNED', 'Delivered to the mailbox', 'de')).toBe('Delivered to the mailbox');
  });

  it('reads every translation as its English twin: the same stage, the same template, and back', () => {
    for (const sentence of CAINIAO_SENTENCES) {
      const english = statusMapAnswer({ carrier: 'aliexpress', providerCode: sentence.code, description: sentence.en });
      const template = scanTemplate('aliexpress', { providerCode: sentence.code, description: sentence.en });
      for (const language of CAINIAO_LANGUAGES) {
        const worded = sentence[language];
        if (!worded) continue;
        expect(cainiaoSentence(sentence.code, sentence.en, language)).toBe(worded);
        expect(cainiaoEnglish(sentence.code, worded), `${sentence.code} ${worded}`).toBe(sentence.en);
        expect(statusMapAnswer({ carrier: 'aliexpress', providerCode: sentence.code, description: worded }), `${sentence.code} ${worded}`).toEqual(english);
        expect(scanTemplate('aliexpress', { providerCode: sentence.code, description: worded })?.id, `${sentence.code} ${worded}`).toBe(template?.id);
      }
    }
  });

  it('keeps one row for a step read in two languages', () => {
    const matches = sameInstantIdentityPolicy('aliexpress', { supportsScanMatching: true })!.matches!;
    const stored = { stage: 'out_for_delivery', description: 'Out for delivery', location: 'Example City', providerCode: 'GTMS_DO_DEPART' };
    expect(matches({ ...stored, description: 'Raus zur Auslieferung' }, stored)).toBe(true);
    expect(matches(stored, { ...stored, description: 'En cours de livraison' })).toBe(true);
    expect(matches({ ...stored, description: 'In consegna' }, { ...stored, description: 'En proceso de entrega' })).toBe(true);
    // Another place or another step is another scan.
    expect(matches({ ...stored, description: 'En cours de livraison', location: 'Exampleville' }, stored)).toBe(false);
    expect(matches({ ...stored, description: 'Colis livré', providerCode: 'GTMS_SIGNED', stage: 'delivered' }, stored)).toBe(false);
  });
});
