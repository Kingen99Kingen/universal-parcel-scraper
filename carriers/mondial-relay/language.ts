import type { CarrierEvent, CarrierResult } from '../../core/result/index.js';

/** The readers' languages the website words its scans in, besides the French the adapter reads. */
export const MONDIAL_RELAY_LANGUAGES = ['es', 'pt'] as const;
export type MondialRelayLanguage = (typeof MONDIAL_RELAY_LANGUAGES)[number];

/**
 * One French scan sentence of Mondial Relay's website with the Spanish and Portuguese it gives for
 * that scan when asked for Spain or Portugal. `{site}` stands for the logistics site the sentence
 * names and `{days}` for a count of days.
 */
export interface MondialRelaySentence {
  readonly fr: string;
  readonly es: string;
  readonly pt: string;
}

/**
 * The website's own sentences. Its Spanish for a parcel taken in at a site leaves the site out; the
 * scan keeps it as its location.
 */
export const MONDIAL_RELAY_SENTENCES: readonly MondialRelaySentence[] = [
  {
    fr: "Colis en préparation chez l'expéditeur",
    es: 'Paquete en proceso preparación por el remitente',
    pt: 'Encomenda em preparação no remetente',
  },
  {
    fr: 'Prise en charge de votre colis sur notre site logistique de {site}.',
    es: 'admisión en Agencia',
    pt: 'Aceite na Agência {site}',
  },
  {
    fr: 'Colis en cours de traitement sur le site {site}',
    es: 'Paquete en proceso de tratamiento en el centro {site}',
    pt: 'Encomenda em tratamento nas instalações {site}',
  },
  {
    fr: 'Colis expédié depuis le site {site}',
    es: 'Paquete enviado desde el centro {site}',
    pt: 'Encomenda enviada das instalações {site}',
  },
  {
    fr: 'Colis en route vers le point de livraison',
    es: 'Paquete en ruta al destino final',
    pt: 'Encomenda a caminho do destino final',
  },
  {
    fr: '{days} jours restants pour retirer le colis en Point Relais',
    es: '{days} días restantes para retirar el paquete en Punto Pack',
    pt: 'Dispõe de {days} dias para levantar a sua encomenda no Ponto Pack',
  },
  {
    fr: 'Colis livré au destinataire',
    es: 'paquete entregado',
    pt: 'encomenda entregue',
  },
];

type Slots = { readonly site?: string; readonly days?: string };

const text = (value: string) => value.replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();
const SLOTS = { site: '(?<site>\\S(?:.*\\S)?)', days: '(?<days>\\d{1,3})' } as const;

function pattern(template: string): RegExp {
  const escaped = template.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^${escaped.replace(/\\\{(site|days)\\\}/g, (_, slot: keyof typeof SLOTS) => SLOTS[slot])}$`, 'iu');
}

function fill(template: string, slots: Slots): string {
  return text(template.replace(/\{(site|days)\}/g, (_, slot: keyof Slots) => slots[slot] ?? ''));
}

const COMPILED = MONDIAL_RELAY_SENTENCES.map((sentence) => ({
  sentence,
  fr: pattern(sentence.fr),
  es: pattern(sentence.es),
  pt: pattern(sentence.pt),
}));

/** Mondial Relay's sentence for a reader of `language` in place of a French scan wording, or the French one when the table has none. */
export function mondialRelaySentence(french: string, language: MondialRelayLanguage): string {
  const wording = text(french);
  for (const { sentence, fr } of COMPILED) {
    const match = fr.exec(wording);
    if (match) return fill(sentence[language], match.groups ?? {});
  }
  return french;
}

/**
 * The French a Spanish or Portuguese sentence of the table words, undefined for any other wording.
 * A sentence that leaves out the site its French names takes the scan's `site`; without one the
 * French reads as the parser words a scan without its site.
 */
export function mondialRelayFrench(wording: string, site = ''): string | undefined {
  const worded = text(wording);
  for (const compiled of COMPILED) {
    for (const language of MONDIAL_RELAY_LANGUAGES) {
      const match = compiled[language].exec(worded);
      if (match) return fill(compiled.sentence.fr, { site, ...match.groups }).replace(/(\bsite logistique) de \.$/iu, '$1.');
    }
  }
  return undefined;
}

/** A result with its scans worded for a reader of `language`, French without one; the latest status follows the scan it words. */
export function mondialRelayWorded(result: CarrierResult, language: MondialRelayLanguage | undefined): CarrierResult {
  if (!language || !result.events) return result;
  // Scans with a code are InPost's, in its own wording.
  const word = (event: CarrierEvent): CarrierEvent => {
    const description = event.description && !event.provider_code ? mondialRelaySentence(event.description, language) : event.description;
    return description === event.description ? event : { ...event, description };
  };
  const events = result.events.map(word);
  const headline = result.events.findIndex((event, index) => event.description === result.last_status_text && events[index] !== event);
  return {
    ...result,
    events,
    ...(headline >= 0 ? { last_status_text: events[headline]!.description } : {}),
  };
}
