import type { CarrierEvent, CarrierResult } from '../../core/result/index.js';

/**
 * The languages DHL Express words its checkpoints in besides English, as its mobile API gives them
 * for the request's `languageCd` and its global tracking page for `language`. The adapter asks in
 * English, which its map reads, and words each checkpoint for the reader from DHL's own sentences in
 * this table, taken from both feeds' replies in each language.
 */
export const DHL_EXPRESS_LANGUAGES = ['fr', 'de', 'es', 'it'] as const;
export type DhlExpressLanguage = (typeof DHL_EXPRESS_LANGUAGES)[number];
type Language = DhlExpressLanguage | 'en';

/** One checkpoint's English sentence and DHL's own in each language; `{place}` stands for the facility DHL ends it with. */
export interface DhlExpressSentence {
  /** DHL's event code on the global page, which names the checkpoint the sentences word. */
  readonly code: string;
  readonly en: string;
  readonly fr?: string;
  readonly de?: string;
  readonly es?: string;
  readonly it?: string;
}

/**
 * DHL's sentences, by the event code its global page gives them. Left in English: the German
 * out-for-delivery and in-transit checkpoints, which DHL's German words as a trip to the destination
 * and as the clearance note, and the Spanish delivery and in-transit checkpoints, whose sentences end
 * on a preposition with nothing after it.
 */
export const DHL_EXPRESS_SENTENCES: readonly DhlExpressSentence[] = [
  { code: 'PU', en: 'Shipment picked up', fr: 'Expédition enlevée', de: 'Sendung abgeholt', es: 'Envío recogido', it: 'Spedizione ritirata' },
  {
    code: 'PL',
    en: 'Processed at {place}',
    fr: "Traitée à l'agence DHL de {place}",
    de: 'Sendung sortiert {place}',
    es: 'Envío procesado en {place}',
    it: 'Spedizione in transito - {place}',
  },
  {
    code: 'DF',
    en: 'Shipment has departed from a DHL facility {place}',
    fr: "L'envoi a quitté un site DHL. {place}",
    de: 'Die Sendung hat eine DHL-Einrichtung verlassen {place}',
    es: 'Salida de un centro de tránsito de DHL {place}',
    it: 'La spedizione è partita da una sede DHL {place}',
  },
  {
    code: 'AF',
    en: 'Arrived at DHL Sort Facility {place}',
    fr: 'Arrivé au centre de tri DHL {place}',
    de: 'In der DHL-Sortieranlage eingetroffen {place}',
    es: 'Llegada al centro de tránsito de {place}',
    it: 'Spedizione arrivata presso il centro di smistamento DHL {place}',
  },
  {
    code: 'RR',
    en: 'Customs clearance status updated. Note - The Customs clearance process may start while the shipment is in transit to the destination.',
    fr: "Statut de dédouanement mis à jour. Remarque - Le processus de dédouanement peut commencer pendant que l'envoi est en transit vers la destination.",
    de: 'Zollabfertigungsstatus aktualisiert. Hinweis - Der Zollabfertigungsprozess kann beginnen, während sich die Sendung auf dem Weg zum Zielort befindet.',
    es: 'Envío en tránsito e iniciando el proceso de aduana. Nota: El proceso de liberación aduanera puede iniciarse mientras el envío se encuentra en tránsito hacia su destino.',
    it: 'Stato di sdoganamento aggiornato. Nota - Il processo di sdoganamento può iniziare mentre la spedizione è in transito',
  },
  {
    code: 'HP',
    en: 'On hold awaiting for payment of shipment related fees',
    fr: "En attente du paiement des frais d'expédition.",
    de: 'On hold für die Zahlung anfallender Gebühren',
    es: 'A la espera de pago por parte del destinatario',
    it: 'In attesa del pagamento delle spese relative alla spedizione',
  },
  {
    code: 'PY',
    en: 'Payment is received and recorded for shipment related fees',
    fr: 'Montant des droits et taxes acquitté',
    de: 'Die Zahlung ist eingegangen und für versandbezogene Gebühren erfasst',
    es: 'El pago de las tasas del envío ha sido recibido y registrado',
    it: 'Il pagamento delle tasse previste per la spedizione risulta ricevuto e registrato',
  },
  {
    code: 'CR',
    en: 'Clearance processing complete at {place}',
    fr: 'Dédouanement accompli à {place}',
    de: 'Verzollung abgeschlossen in {place}',
    es: 'Despacho de aduanas finalizado {place}',
    it: 'Spedizione sdoganata {place}',
  },
  { code: 'TR', en: 'Shipment is in transit to destination', fr: "L'envoi est en transit vers la destination", it: 'La spedizione è in transito' },
  {
    code: 'AR',
    en: 'Arrived at DHL Delivery Facility {place}',
    fr: 'Arrivé au centre de livraison DHL {place}',
    de: 'In der DHL-Zustellbasis eingetroffen {place}',
    es: 'Llegada al terminal de destino de {place}',
    it: 'Spedizione arrivata presso la filiale di consegna DHL. {place}',
  },
  {
    code: 'WC',
    en: 'Shipment is out with courier for delivery',
    fr: "L'envoi a été confié à un service de courrier pour la livraison.",
    es: 'Envío en ruta de entrega',
    it: 'La spedizione è in fase di consegna',
  },
  { code: 'OK', en: 'Delivered', fr: 'Expédition livrée', de: 'Sendung zugestellt', it: 'Spedizione Consegnata' },
];

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** A sentence as a pattern: any run of spaces as one, `{place}` as the facility, case and end spaces aside. */
const pattern = (sentence: string) => new RegExp(`^\\s*${escape(sentence.trim()).replace(/\s+/g, '\\s+').replace('\\{place\\}', '(\\S.*?)')}\\s*$`, 'iu');
const fill = (sentence: string, place: string | undefined) => (place === undefined ? sentence : sentence.replace('{place}', place));

const PATTERNS = DHL_EXPRESS_SENTENCES.map((sentence) => ({
  sentence,
  en: pattern(sentence.en),
  worded: DHL_EXPRESS_LANGUAGES.flatMap((language) => (sentence[language] ? [pattern(sentence[language])] : [])),
}));

/** DHL's sentence for a reader of `language` in place of an English one, or the English one when the table has none. */
export function dhlExpressSentence(english: string, language: Language): string {
  if (language === 'en') return english;
  for (const { sentence, en } of PATTERNS) {
    const match = en.exec(english);
    if (match) return sentence[language] ? fill(sentence[language], match[1]) : english;
  }
  return english;
}

/** The English sentence a sentence of the table words, in any of its languages, with its facility; undefined for any other. */
export function dhlExpressEnglish(wording: string): string | undefined {
  for (const { sentence, worded } of PATTERNS) {
    for (const words of worded) {
      const match = words.exec(wording);
      if (match) return fill(sentence.en, match[1]);
    }
  }
  return undefined;
}

/** A result with its checkpoints worded for a reader of `language`; the latest status follows its latest checkpoint. */
export function dhlExpressWorded(result: CarrierResult, language: Language): CarrierResult {
  if (language === 'en' || !result.events) return result;
  const word = (event: CarrierEvent): CarrierEvent => {
    const description = event.description ? dhlExpressSentence(event.description, language) : event.description;
    return description === event.description ? event : { ...event, description };
  };
  const events = result.events.map(word);
  const latest = result.events[0];
  return {
    ...result,
    events,
    ...(latest && result.last_status_text === latest.description && events[0]!.description ? { last_status_text: events[0]!.description } : {}),
  };
}
