import { afterEach, describe, expect, it, vi } from 'vitest';
import { sameInstantIdentityPolicy } from '../../app.js';
import { statusMapAnswer } from '../../core/catalog/statusMaps.js';
import type { CarrierResult } from '../../core/result/index.js';
import { scanTemplate } from '../../core/status/templates.js';
import { NOOP_RECORDER } from '../../core/telemetry/index.js';
import { TrawlClient } from '../../core/transport/index.js';
import { adapter } from './adapter.js';
import { MONDIAL_RELAY_LANGUAGES, MONDIAL_RELAY_SENTENCES, mondialRelayFrench, mondialRelaySentence } from './language.js';
import { scanSite } from './status.js';

// A synthetic shipment and history in the shape of the website's replies; the Spanish and
// Portuguese sentences are the website's for a public sample in numbers.json.
const SHIPMENT = '1000000000';
const TRACKING_PAGE = 'https://www.mondialrelay.fr/suivi-de-colis/';
const HISTORY = {
  status: [],
  Expedition: {
    Numero: SHIPMENT,
    Evenements: [
      { Date: '2026-12-01T16:08:28.727', Libelle: "Colis en préparation chez l'expéditeur" },
      { Date: '2026-12-01T22:28:14.025', Libelle: 'Prise en charge de votre colis sur notre site logistique de HUB EXAMPLE.' },
      { Date: '2026-12-02T01:10:00', Libelle: 'Colis en cours de traitement sur le site HUB EXAMPLE' },
      { Date: '2026-12-02T03:20:00', Libelle: 'Colis expédié depuis le site HUB EXAMPLE' },
      { Date: '2026-12-02T09:30:00', Libelle: 'Colis en route vers le point de livraison' },
      { Date: '2026-12-03T10:00:00', Libelle: 'Disponible dans votre Point Relais' },
      { Date: '2026-12-03T10:05:00', Libelle: '5 jours restants pour retirer le colis en Point Relais' },
      { Date: '2026-12-04T15:00:00', Libelle: 'Colis livré au destinataire' },
    ],
  },
};

const bytes = (value: string) => Object.fromEntries([...Buffer.from(value)].map((byte, index) => [String(index), byte]));
const escapeHtml = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

function apiUrl(): string {
  const url = new URL('https://www.mondialrelay.fr/api/tracking');
  url.searchParams.set('shipment', SHIPMENT);
  url.searchParams.set('postcode', '');
  url.searchParams.set('brand', '');
  url.searchParams.set('codePays', 'fr');
  return url.toString();
}

async function track(language?: string): Promise<CarrierResult> {
  const reply = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
  const fetcher = vi.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(reply({
      tier: 3, statusCode: 200, url: TRACKING_PAGE, html: '<html><body></body></html>',
      body: bytes('<html><body><div id="tracking" token="PUBLIC_TEST_TOKEN_1234567890"></div></body></html>'),
    }))
    .mockResolvedValueOnce(reply({
      tier: 2, statusCode: 200, url: apiUrl(), html: `<html><body><pre>${escapeHtml(JSON.stringify(HISTORY))}</pre></body></html>`,
    }));
  const instance = adapter({ trawl: new TrawlClient('http://trawl.internal:8191'), browserExecutablePath: null, env: {}, recorder: NOOP_RECORDER });
  const result = await instance.track({ number: SHIPMENT, ...(language === undefined ? {} : { language }) });
  // The website is asked in French whatever the reader's language.
  expect(JSON.parse(String(fetcher.mock.calls[1]![1]!.body))).toMatchObject({ url: apiUrl() });
  fetcher.mockRestore();
  return result;
}

afterEach(() => vi.restoreAllMocks());

describe("Mondial Relay in the reader's language", () => {
  it("words the scans for a Spanish or Portuguese reader with the website's own sentences, and keeps French for any other", async () => {
    const french = await track();
    const spanish = await track('es-ES');
    const portuguese = await track('pt-BR');
    expect(spanish.events!.map((event) => event.description)).toEqual([
      'paquete entregado',
      '5 días restantes para retirar el paquete en Punto Pack',
      'Disponible dans votre Point Relais',
      'Paquete en ruta al destino final',
      'Paquete enviado desde el centro HUB EXAMPLE',
      'Paquete en proceso de tratamiento en el centro HUB EXAMPLE',
      'admisión en Agencia',
      'Paquete en proceso preparación por el remitente',
    ]);
    expect(portuguese.events!.map((event) => event.description)).toEqual([
      'encomenda entregue',
      'Dispõe de 5 dias para levantar a sua encomenda no Ponto Pack',
      'Disponible dans votre Point Relais',
      'Encomenda a caminho do destino final',
      'Encomenda enviada das instalações HUB EXAMPLE',
      'Encomenda em tratamento nas instalações HUB EXAMPLE',
      'Aceite na Agência HUB EXAMPLE',
      'Encomenda em preparação no remetente',
    ]);
    expect(french.last_status_text).toBe('Colis livré au destinataire');
    expect(spanish.last_status_text).toBe('paquete entregado');
    expect(portuguese.last_status_text).toBe('encomenda entregue');
    // Only the wording changes: the Spanish taken-in scan keeps its site as its location.
    expect(spanish.events![6]!.location).toBe('HUB EXAMPLE');
    const unworded = (events: CarrierResult['events']) => events!.map((event) => ({ ...event, description: '' }));
    for (const worded of [spanish, portuguese]) {
      expect(unworded(worded.events)).toEqual(unworded(french.events));
      expect({ ...worded, events: [], last_status_text: '' }).toEqual({ ...french, events: [], last_status_text: '' });
    }
    for (const language of ['fr-FR', 'en', 'de-DE', 'it', 'nl', '']) expect(await track(language)).toEqual(french);
  });

  it('reads each worded scan as its French: the same stage or gap, the same template, the same row', () => {
    const policy = sameInstantIdentityPolicy('mondial-relay', { supportsScanMatching: true })!;
    const row = (description: string, location: string) => ({
      time: '2026-12-02T03:20:00+01:00', stage: 'in_transit', description, location, providerCode: '',
    });
    const answer = (description: string) => statusMapAnswer({ carrier: 'mondial-relay', providerCode: null, description });
    for (const sentence of MONDIAL_RELAY_SENTENCES) {
      const french = sentence.fr.replace('{site}', 'HUB EXAMPLE').replace('{days}', '3');
      const site = scanSite(french);
      for (const language of MONDIAL_RELAY_LANGUAGES) {
        const worded = sentence[language].replace('{site}', 'HUB EXAMPLE').replace('{days}', '3');
        expect(mondialRelaySentence(french, language)).toBe(worded);
        expect(mondialRelaySentence(` ${french.replace(/'/g, '’')} `, language)).toBe(worded);
        expect(mondialRelayFrench(worded, site)).toBe(french);
        expect(answer(worded), worded).toEqual(answer(french));
        expect(answer(worded.toLowerCase()), worded).toEqual(answer(french));
        expect(scanTemplate('mondial-relay', { providerCode: null, description: worded })?.id, worded)
          .toBe(scanTemplate('mondial-relay', { providerCode: null, description: french })?.id);
        // A scan read in either language takes over the row stored in the other, at its place.
        expect(policy.matches!(row(worded, site), row(french, site))).toBe(true);
        expect(policy.matches!(row(french, site), row(worded, site))).toBe(true);
        expect(policy.matches!(row(worded, site), row(french, 'ANOTHER HUB'))).toBe(false);
      }
    }
    // Another site, another count of days or a coded InPost scan is another scan.
    expect(policy.matches!(row('Paquete enviado desde el centro HUB EXAMPLE', ''), row('Colis expédié depuis le site HUB OTHER', ''))).toBe(false);
    expect(policy.matches!(row('3 días restantes para retirar el paquete en Punto Pack', ''),
      row('4 jours restants pour retirer le colis en Point Relais', ''))).toBe(false);
    expect(policy.matches!({ ...row('paquete entregado', ''), providerCode: 'EOL.1001' }, row('Colis livré au destinataire', ''))).toBe(false);
    expect(mondialRelayFrench('Entregado')).toBeUndefined();
  });
});
