import { describe, expect, it, vi } from 'vitest';
import { sameInstantIdentityPolicy } from '../../core/catalog/eventIdentity.js';
import { statusMapAnswer } from '../../core/catalog/statusMaps.js';
import { scanTemplate } from '../../core/status/templates.js';
import { NOOP_RECORDER } from '../../core/telemetry/index.js';
import { adapter } from './adapter.js';
import { DHL_EXPRESS_LANGUAGES, DHL_EXPRESS_SENTENCES, dhlExpressEnglish, dhlExpressSentence } from './language.js';

// A synthetic waybill and the mobile API's checkpoints for it, newest first, worded as DHL words them in English.
const NUMBER = '1234567891';
const CHECKPOINTS = [
  { description: 'Delivered', date_en: 'Monday, October 05, 2026', time: '15:06', location: 'EXAMPLE CITY - CANADA' },
  { description: 'Shipment is out with courier for delivery', date_en: 'Monday, October 05, 2026', time: '09:35', location: 'EXAMPLE CITY - CANADA' },
  { description: 'Arrived at DHL Delivery Facility  EXAMPLE CITY - CANADA', date_en: 'Monday, October 05, 2026', time: '07:10', location: 'EXAMPLE CITY - CANADA' },
  { description: 'Shipment is in transit to destination', date_en: 'Sunday, October 04, 2026', time: '22:00', location: 'EXAMPLE HUB - USA' },
  { description: 'Processed at EXAMPLE HUB - USA', date_en: 'Sunday, October 04, 2026', time: '20:41', location: 'EXAMPLE HUB - USA' },
  { description: 'Shipment picked up', date_en: 'Friday, October 02, 2026', time: '17:18', location: 'EXAMPLE TOWN - USA' },
].map((row, index, rows) => ({ ...row, date: 'localized date', counter: rows.length - index }));

function mobileApi() {
  const asked: unknown[] = [];
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async (_url, init) => {
    const body = JSON.parse(String(init?.body)) as { method: string; data: unknown };
    asked.push(body.data);
    return new Response(JSON.stringify(body.method === 'tracking'
      ? [{ id: NUMBER, duplicate: false, hasDuplicateShipment: false, checkpoints: CHECKPOINTS }]
      : [{ name: 'api_awb_encryption', value: 'N' }]));
  });
  return { asked, carrier: adapter({ fetcher, trawl: null, recorder: NOOP_RECORDER, env: {}, browserExecutablePath: null }) };
}

describe('DHL Express in the reader’s language', () => {
  it('asks in English and words the checkpoints and the latest status for a reader of another language', async () => {
    const english = await mobileApi().carrier.track({ number: NUMBER });
    const { asked, carrier } = mobileApi();
    const german = await carrier.track({ number: NUMBER, language: 'de-CH' });
    expect(asked).toContainEqual(expect.objectContaining({ languageCd: 'en' }));
    expect(german.last_status_text).toBe('Sendung zugestellt');
    expect(german.events?.map((event) => event.description)).toEqual([
      'Sendung zugestellt',
      // DHL's German words this one as a trip to the destination: it stays English.
      'Shipment is out with courier for delivery',
      'In der DHL-Zustellbasis eingetroffen EXAMPLE CITY - CANADA',
      'Shipment is in transit to destination',
      'Sendung sortiert EXAMPLE HUB - USA',
      'Sendung abgeholt',
    ]);
    // The reader's language changes the words only.
    const words = (event: object) => ({ ...event, description: '' });
    expect({ ...german, last_status_text: '', events: german.events?.map(words) })
      .toEqual({ ...english, last_status_text: '', events: english.events?.map(words) });
    const french = await mobileApi().carrier.track({ number: NUMBER, language: 'fr' });
    expect(french.events?.map((event) => event.description)).toEqual([
      'Expédition livrée',
      "L'envoi a été confié à un service de courrier pour la livraison.",
      'Arrivé au centre de livraison DHL EXAMPLE CITY - CANADA',
      "L'envoi est en transit vers la destination",
      "Traitée à l'agence DHL de EXAMPLE HUB - USA",
      'Expédition enlevée',
    ]);
    const japanese = await mobileApi().carrier.track({ number: NUMBER, language: 'ja' });
    expect(japanese.events?.map((event) => event.description)).toEqual(english.events?.map((event) => event.description));
  });

  it('reads every translation as its English twin: the same stage, the same template, and back', () => {
    for (const sentence of DHL_EXPRESS_SENTENCES) {
      const english = sentence.en.replace('{place}', 'EXAMPLE HUB - USA');
      const answer = statusMapAnswer({ carrier: 'dhl-express', providerCode: null, description: english });
      const template = scanTemplate('dhl-express', { providerCode: null, description: english });
      for (const language of DHL_EXPRESS_LANGUAGES) {
        if (!sentence[language]) continue;
        const worded = sentence[language].replace('{place}', 'EXAMPLE HUB - USA');
        expect(dhlExpressSentence(english, language)).toBe(worded);
        expect(dhlExpressEnglish(worded), worded).toBe(english);
        expect(statusMapAnswer({ carrier: 'dhl-express', providerCode: null, description: worded }), worded).toEqual(answer);
        expect(scanTemplate('dhl-express', { providerCode: null, description: worded })?.id, worded).toBe(template?.id);
      }
    }
    // A checkpoint the table does not word stays as it came.
    expect(dhlExpressSentence('Shipment is on hold', 'fr')).toBe('Shipment is on hold');
  });

  it('keeps one row for a checkpoint read in two languages', () => {
    const matches = sameInstantIdentityPolicy('dhl-express', { supportsScanMatching: true })!.matches!;
    const stored = { stage: 'in_transit', description: 'Processed at EXAMPLE HUB - USA', location: 'EXAMPLE HUB - USA', providerCode: '' };
    expect(matches({ ...stored, description: "Traitée à l'agence DHL de EXAMPLE HUB - USA" }, stored)).toBe(true);
    expect(matches({ ...stored, description: 'Sendung sortiert EXAMPLE HUB - USA' }, { ...stored, description: 'Spedizione in transito - EXAMPLE HUB - USA' })).toBe(true);
    // Another facility is another checkpoint.
    expect(matches({ ...stored, description: "Traitée à l'agence DHL de OTHER HUB - USA" }, stored)).toBe(false);
  });
});
