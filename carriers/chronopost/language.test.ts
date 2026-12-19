import { describe, expect, it, vi } from 'vitest';
import { sameInstantIdentityPolicy } from '../../app.js';
import { statusMapAnswer } from '../../core/catalog/statusMaps.js';
import type { CarrierResult } from '../../core/result/index.js';
import { scanTemplate } from '../../core/status/templates.js';
import { NOOP_RECORDER } from '../../core/telemetry/index.js';
import { adapter } from './adapter.js';
import { CHRONOPOST_LANGUAGES, CHRONOPOST_SENTENCES, chronopostFrench, chronopostSentence } from './language.js';

const number = 'XT123456799TS';
const scan = (code: string, date: string, label: string) => `<events><code>${code}</code>`
  + `<eventDate>${date}</eventDate><eventLabel>${label}</eventLabel><officeLabel>EXAMPLE HUB</officeLabel></events>`;
const history = (...scans: string[]) => '<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body>'
  + '<t:trackSkybillV2Response xmlns:t="http://cxf.tracking.soap.chronopost.fr/"><return><errorCode>0</errorCode><listEventInfoComp>'
  + `${scans.join('')}<skybillNumber>${number}</skybillNumber></listEventInfoComp></return></t:trackSkybillV2Response></s:Body></s:Envelope>`;
// A delivered parcel, so that no estimate is asked; the drop-off at the pickup point stays French.
const delivered = history(
  scan('D', '2026-06-27T11:20:00+02:00', 'Livraison effectuée'),
  scan('RB', '2026-06-27T09:40:00+02:00', 'Colis en cours de livraison au point de retrait'),
  scan('TA', '2026-06-27T07:05:43+02:00', 'Colis en cours de livraison'),
  scan('SM', '2026-06-26T21:00:00+02:00', 'Destinataire informé par SMS ou mail'),
  scan('TS', '2026-06-26T20:15:00+02:00', "Colis en cours d'acheminement"),
  scan('EC', '2026-06-26T19:00:00+02:00', "Tri effectué dans l'agence de départ"),
  scan('DC', '2026-06-26T18:00:00+02:00', "Colis en cours de préparation chez l'expéditeur"),
);

async function track(language?: string): Promise<CarrierResult> {
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => new Response(delivered));
  const instance = adapter({ fetcher, trawl: null, browserExecutablePath: null, env: {}, recorder: NOOP_RECORDER });
  const result = await instance.track({ number, ...(language === undefined ? {} : { language }) });
  expect(String(fetcher.mock.calls[0]![1]!.body)).toContain('<language>fr_FR</language>');
  return result;
}

describe("Chronopost in the reader's language", () => {
  it("words the scans for an English reader with Chronopost's own sentences, and keeps French for any other", async () => {
    const french = await track();
    const english = await track('en-US');
    expect(english.events!.map((event) => event.description)).toEqual([
      'Delivered',
      'Colis en cours de livraison au point de retrait',
      'Shipment out for delivery',
      'Recipient informed by SMS or email',
      'Shipment in transit',
      'Sorting done at departure depot',
      'Shipment in preparation to be shipped',
    ]);
    expect(english.last_status_text).toBe('Delivered');
    expect(french.last_status_text).toBe('Livraison effectuée');
    const unworded = (events: CarrierResult['events']) => events!.map((event) => ({ ...event, description: '' }));
    expect(unworded(english.events)).toEqual(unworded(french.events));
    expect({ ...english, events: [], last_status_text: '' }).toEqual({ ...french, events: [], last_status_text: '' });
    for (const language of ['fr-FR', 'de-DE', 'es', 'zh', '']) expect(await track(language)).toEqual(french);
  });

  it('reads each worded scan as its French: the same stage or gap, the same template, the same row', () => {
    const policy = sameInstantIdentityPolicy('chronopost', { supportsScanMatching: true })!;
    const row = (providerCode: string, description: string, location = 'EXAMPLE HUB') => ({
      time: '2026-06-27T07:05:43+02:00', stage: 'in_transit', description, location, providerCode,
    });
    for (const sentence of CHRONOPOST_SENTENCES) {
      for (const language of CHRONOPOST_LANGUAGES) {
        const worded = sentence[language];
        expect(chronopostSentence(sentence.code, sentence.fr, language)).toBe(worded);
        expect(chronopostSentence(sentence.code, ` ${sentence.fr.replace(/'/g, '’')} `, language)).toBe(worded);
        expect(chronopostFrench(sentence.code, worded)).toBe(sentence.fr);
        expect(statusMapAnswer({ carrier: 'chronopost', providerCode: sentence.code, description: worded }), `${sentence.code} ${worded}`)
          .toEqual(statusMapAnswer({ carrier: 'chronopost', providerCode: sentence.code, description: sentence.fr }));
        expect(scanTemplate('chronopost', { providerCode: sentence.code, description: worded })?.id, `${sentence.code} ${worded}`)
          .toBe(scanTemplate('chronopost', { providerCode: sentence.code, description: sentence.fr })?.id);
        // A scan read in either language takes over the row stored in the other, at its place and under its code.
        expect(policy.matches!(row(sentence.code, worded), row(sentence.code, sentence.fr))).toBe(true);
        expect(policy.matches!(row(sentence.code, sentence.fr), row(sentence.code, worded))).toBe(true);
        expect(policy.matches!(row(sentence.code, worded), row(sentence.code, sentence.fr, 'ANOTHER HUB'))).toBe(false);
        expect(policy.matches!(row('XX', worded), row('XX', sentence.fr))).toBe(false);
        expect(chronopostSentence('XX', sentence.fr, language)).toBe(sentence.fr);
      }
    }
    // The courier's way to the pickup point stays French: Chronopost's English words it as the parcel waiting there.
    expect(chronopostSentence('RB', 'Colis en cours de livraison au point de retrait', 'en')).toBe('Colis en cours de livraison au point de retrait');
  });
});
