import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { sameInstantIdentityPolicy } from '../../app.js';
import { statusMapAnswer } from '../../core/catalog/statusMaps.js';
import type { CarrierResult } from '../../core/result/index.js';
import { scanTemplate } from '../../core/status/templates.js';
import { NOOP_RECORDER } from '../../core/telemetry/index.js';
import { adapter } from './adapter.js';
import { DPD_FRANCE_LANGUAGES, DPD_FRANCE_SENTENCES, dpdFranceFrench, dpdFranceSentence } from './language.js';

// The synthetic number of the adapter's fixture.
const number = (JSON.parse(readFileSync(new URL('./fixtures/claim-after-delivery.json', import.meta.url), 'utf8')) as {
  outboundNumber: string;
}).outboundNumber;
const DEPOT = 'Agence DPD de Example (999)';
// A parcel delivered from a Pickup point; the notice of the delivery's current step stays French.
const rows: [date: string, clock: string, description: string, location: string][] = [
  ['10/12/2026', '16:20', 'Votre colis est livré . Colis retiré et signé par le destinataire', 'Livré au destinataire'],
  ['10/12/2026', '11:02', 'Votre colis est disponible en relais Pickup, nous en avons informé le destinataire par SMS/e-mail', 'Relais Pickup Example'],
  ['10/12/2026', '11:00', 'Le destinataire était absent lors du passage de notre livreur, nous avons déposé votre colis en point Pickup', DEPOT],
  ['10/12/2026', '07:45', "Le destinataire est informé par SMS de l'étape actuelle de sa livraison", ''],
  ['10/12/2026', '07:40', 'Votre colis est en cours de livraison', DEPOT],
  ['09/12/2026', '22:10', 'Votre colis est en transit dans notre réseau', DEPOT],
  ['09/12/2026', '18:00', 'Le destinataire est informé par SMS de la prise en charge de son colis dans notre réseau', ''],
  ['09/12/2026', '17:55', 'Votre colis a été pris en charge dans notre réseau', 'Agence DPD de Sample (998)'],
  ['09/12/2026', '09:00', "Votre colis est en préparation chez l'expéditeur", ''],
];
const page = `<!doctype html><html><body>
  <div id="iconsAller"><span class="infosTitle parcelNumberAller">Votre colis ${number}</span></div>
  <div id="infos1"><ul class="tableInfosAR"><li><strong>N° colis</strong></li><li class="tdInfos">${number}</li></ul></div>
  <table id="tableTrace">${rows.map(([date, clock, description, location]) => (
    `<tr class="tabTraceColisAller"><td>${date}</td><td>${clock}</td><td>${description}</td><td>${location}</td></tr>`)).join('')}</table>
</body></html>`;

async function track(language?: string): Promise<CarrierResult> {
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => new Response(page));
  const instance = adapter({ fetcher, trawl: null, browserExecutablePath: null, env: {}, recorder: NOOP_RECORDER });
  const result = await instance.track({ number, ...(language === undefined ? {} : { language }) });
  expect(String(fetcher.mock.calls[0]![0])).toContain('/fr/trace/');
  return result;
}

describe("DPD France in the reader's language", () => {
  it("words the rows for an English reader with DPD France's own sentences, and keeps French for any other", async () => {
    const french = await track();
    const english = await track('en-GB');
    expect(english.events!.map((event) => event.description)).toEqual([
      'Your parcel has been delivered . Parcel collected and signed for by the consignee',
      'Your parcel is available in a Pickup parcelshop, and we have informed the consignee by SMS/e-mail',
      'The consignee was absent when our driver attempted delivery, so we dropped off your parcel at a Pickup point',
      "Le destinataire est informé par SMS de l'étape actuelle de sa livraison",
      'Your parcel is being delivered',
      'Your parcel is on its way through our network',
      'The consignee is informed by SMS of the arrival of his parcel in our network',
      'Your parcel has been handed over to our network',
      'Your parcel is being prepared by the sender',
    ]);
    expect(english.last_status_text).toBe('Your parcel has been delivered . Parcel collected and signed for by the consignee');
    expect(french.last_status_text).toBe('Votre colis est livré . Colis retiré et signé par le destinataire');
    const unworded = (events: CarrierResult['events']) => events!.map((event) => ({ ...event, description: '' }));
    expect(unworded(english.events)).toEqual(unworded(french.events));
    expect({ ...english, events: [], last_status_text: '' }).toEqual({ ...french, events: [], last_status_text: '' });
    for (const language of ['fr-FR', 'de-DE', 'es', 'nl', '']) expect(await track(language)).toEqual(french);
  });

  it('reads each worded row as its French: the same stage or gap, the same template, the same row', () => {
    const policy = sameInstantIdentityPolicy('dpd-fr', { supportsScanMatching: true })!;
    const row = (description: string, location = DEPOT) => ({
      time: '2026-12-10T07:40:00+01:00', stage: 'in_transit', description, location, providerCode: '',
    });
    for (const sentence of DPD_FRANCE_SENTENCES) {
      for (const language of DPD_FRANCE_LANGUAGES) {
        const worded = sentence[language];
        expect(dpdFranceSentence(sentence.fr, language)).toBe(worded);
        // DPD France varies accents, apostrophes and punctuation between rows; the map compares without them.
        expect(dpdFranceSentence(` ${sentence.fr.replace(/'/g, '’')}. `, language)).toBe(worded);
        expect(dpdFranceFrench(worded)).toBe(sentence.fr);
        expect(statusMapAnswer({ carrier: 'dpd-fr', providerCode: null, description: worded }), worded)
          .toEqual(statusMapAnswer({ carrier: 'dpd-fr', providerCode: null, description: sentence.fr }));
        expect(scanTemplate('dpd-fr', { description: worded })?.id).toBe(scanTemplate('dpd-fr', { description: sentence.fr })?.id);
        // A row read in either language takes over the row stored in the other, at its place.
        expect(policy.matches!(row(worded), row(sentence.fr))).toBe(true);
        expect(policy.matches!(row(sentence.fr), row(worded))).toBe(true);
        expect(policy.matches!(row(worded), row(sentence.fr, 'Agence DPD de Sample (998)'))).toBe(false);
      }
    }
    // A sentence of the table's English names no other French: the delivery alone, without how it was handed over.
    expect(dpdFranceSentence('Votre colis est livré', 'en')).toBe('Votre colis est livré');
    expect(dpdFranceFrench('Your parcel has been delivered')).toBeUndefined();
    expect(policy.matches!(row('Your parcel is being delivered'), row('Votre colis est en transit dans notre réseau'))).toBe(false);
  });
});
