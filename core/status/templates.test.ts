import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import vocabulary from '../../data/scan-templates.json' with { type: 'json' };
import { SCAN_TEMPLATE_KEYS } from '../../generated/scanTemplates.js';
import { normalizeStatusWording } from './statusMap.js';
import { scanTemplate } from './templates.js';

const root = path.resolve(import.meta.dirname, '../..');
const templates: Record<string, { stage: string; text: Record<string, string> }> = vocabulary.templates;

describe('scan templates', () => {
  it('gives every template its text in each language the app shows, and one template each text', () => {
    expect(vocabulary.languages).toEqual(['en', 'de', 'fr', 'it', 'es', 'pt', 'pt-br', 'pl', 'ru', 'zh', 'uk']);
    for (const language of vocabulary.languages) {
      const texts = Object.values(templates).map((template) => template.text[language]);
      expect(texts.every((text) => typeof text === 'string' && text.length > 0 && text === text.trim()), language).toBe(true);
      expect(new Set(texts).size, language).toBe(texts.length);
    }
  });

  it('keys wording in the form the app looks it up in', () => {
    for (const keys of Object.values(SCAN_TEMPLATE_KEYS)) {
      for (const wording of Object.keys(keys.wordings ?? {})) expect(normalizeStatusWording(wording)).toBe(wording);
    }
  });

  it('names only templates the vocabulary holds', () => {
    const named = readdirSync(path.join(root, 'carriers')).flatMap((carrier) => {
      const file = path.join(root, 'carriers', carrier, 'statuses.json');
      if (!existsSync(file)) return [];
      const { entries } = JSON.parse(readFileSync(file, 'utf8')) as { entries: { template?: string }[] };
      return entries.flatMap((entry) => (entry.template ? [entry.template] : []));
    });
    expect(named.length).toBeGreaterThan(0);
    expect(named.filter((id) => !Object.hasOwn(templates, id))).toEqual([]);
  });

  it('reads a scan by its wording, apart from case and spacing', () => {
    expect(scanTemplate('js-express', { description: '  Item has been  COLLECTED ' }))
      .toEqual({ id: 'picked_up', language: 'en' });
    expect(scanTemplate('dhl', { description: 'Die Sendung wurde erfolgreich zugestellt.' }))
      .toEqual({ id: 'delivered', language: 'de' });
    expect(scanTemplate('zto-international', { providerCode: '16', description: 'Received on the recipient\'s behalf' }))
      .toEqual({ id: 'received_for_recipient', language: 'en' });
  });

  it('reads the Hualei platform\'s own Chinese rows on a tenant that records them, and Chunghwa Post\'s padded posting', () => {
    expect(scanTemplate('dhlink', { description: '货物电子信息已经收到' })).toEqual({ id: 'shipment_info_received', language: 'zh' });
    expect(scanTemplate('mayiyinfu', { providerCode: 'ARRIVAL', description: '已入库,到达收货点' }))
      .toEqual({ id: 'received_by_carrier', language: 'zh' });
    expect(scanTemplate('ed-post', { providerCode: 'SHIPMENT', description: 'Departed the operations centre' }))
      .toEqual({ id: 'departed_facility', language: 'en' });
    expect(scanTemplate('chunghwa-post', { description: '　交寄郵件　' })).toEqual({ id: 'received_by_carrier', language: 'zh-Hant' });
  });

  it('reads the routine English, Spanish and Portuguese scans that readers of other languages see most', () => {
    expect(scanTemplate('xyl-ships', { description: 'Leaving transportation partner department, sent to the transit hub' }))
      .toEqual({ id: 'to_next_facility', language: 'en' });
    expect(scanTemplate('dpd-de', { description: 'Order information has been transmitted to DPD.' }))
      .toEqual({ id: 'shipment_info_received', language: 'en' });
    expect(scanTemplate('ctt-express', { providerCode: '1500', description: 'En reparto' })).toEqual({ id: 'out_for_delivery', language: 'es' });
    expect(scanTemplate('correios-br', { providerCode: 'RO/01', description: 'Objeto em transferência - por favor aguarde' }))
      .toEqual({ id: 'on_the_way', language: 'pt' });
  });

  it('reads the origin hubs\' receipts and departures and the Spanish and Romanian scans that follow them', () => {
    expect(scanTemplate('wanbexpress', { providerCode: 'OriginalWarehouseDeparture', description: 'Parcel departure in Shenzhen Sorting Centre.' }))
      .toEqual({ id: 'departed_sorting_center', language: 'en' });
    expect(scanTemplate('shouwu', { description: 'International flight has departed' })).toEqual({ id: 'flight_departed', language: 'en' });
    expect(scanTemplate('seur', {
      providerCode: 'SX001',
      description: 'EL ENVÍO HA SIDO RECEPCIONADO EN LAS INSTALACIONES DE ORIGEN DE SEUR. COMIENZA EL TRÁNSITO A DESTINO',
    })).toEqual({ id: 'received_by_carrier', language: 'es' });
    expect(scanTemplate('posta-romana', { description: 'In transport' })).toEqual({ id: 'on_the_way', language: 'ro' });
  });

  it('reads a scan by a code whose entry has no wording', () => {
    expect(scanTemplate('ups', { providerCode: 'AR', description: 'Arrived at Facility' }))
      .toEqual({ id: 'arrived_facility', language: 'en' });
  });

  it('reads a scan the adapter words in the reader\'s language by that language\'s wording', () => {
    expect(scanTemplate('vinted-go', { providerCode: 'delivery/created', description: "Bordereau d'envoi créé" }))
      .toEqual({ id: 'shipment_info_received', language: 'fr' });
    expect(scanTemplate('vinted-go', { providerCode: 'delivery/created', description: 'Shipment created' }))
      .toEqual({ id: 'shipment_info_received', language: 'en' });
    // Vinted Go words a sorting centre, a trip to a town and a trip to a point under one code.
    expect(scanTemplate('vinted-go', { providerCode: 'delivery/in_transit', description: 'Colis arrivé au centre de tri: Lille, FR' })).toBeUndefined();
  });

  it('names no template for a scan its carrier left out, or another carrier', () => {
    expect(scanTemplate('js-express', { description: 'During security check operation' })).toBeUndefined();
    expect(scanTemplate('la-poste', { description: 'Delivered' })).toBeUndefined();
    expect(scanTemplate('not-a-carrier', { description: 'Delivered' })).toBeUndefined();
  });
});
