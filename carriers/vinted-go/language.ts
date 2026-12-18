/** The languages besides English the service words its scans in. */
export const VINTED_GO_LANGUAGES = ['fr', 'es', 'it', 'pt', 'nl'] as const;
export type VintedGoLanguage = typeof VINTED_GO_LANGUAGES[number];
type Worded = Readonly<Record<'en' | VintedGoLanguage, string>>;

// Each sentence the service writes, in English and as it writes it in each
// other language. `{place}` is a town and its country code or a country,
// `{point}` a locker or parcel shop, `{country}` a country, which every
// language leaves in English, and `{code}` a new tracking code. Some languages
// leave the point out. The Spanish and Dutch ready and redirected sentences
// end in a comma the service writes before an address it does not give; the
// comma is left out.
const SENTENCES: readonly Worded[] = [
  { en: 'Shipment created', fr: "Bordereau d'envoi créé", es: 'Envío creado', it: 'Spedizione creata', pt: 'Envio criado', nl: 'Zending aangemaakt' },
  { en: 'Parcel was dropped off at the locker', fr: 'Le colis a été déposé en consigne', es: 'Paquete dejado en la taquilla',
    it: 'Pacco inviato presso il locker', pt: 'Encomenda deixada em cacifo', nl: 'Pakket is afgegeven bij locker' },
  { en: 'Parcel was dropped off at the parcel shop', fr: 'Le colis a été déposé en point relais', es: 'Paquete dejado en la tienda de paquetería',
    it: 'Pacco inviato presso il negozio', pt: 'Encomenda deixada em loja de encomendas', nl: 'Pakket is afgegeven bij pakketwinkel' },
  { en: 'At sorting center in {place}', fr: 'Colis arrivé au centre de tri: {place}', es: 'En el centro de clasificación de {place}',
    it: 'Presso il centro di smistamento di {place}', pt: 'No centro de triagem: {place}', nl: 'In het sorteercentrum in {place}' },
  { en: 'In transit to {place}', fr: 'Le colis est en chemin vers {place}', es: 'Paquete de camino a {place}',
    it: 'In transito verso il {place}', pt: 'Em trânsito para {place}', nl: 'Onderweg naar {place}' },
  { en: 'Sorted for delivery to pick-up point', fr: 'Colis trié et préparé pour la livraison', es: 'Clasificado para entrega en punto de recogida',
    it: 'Smistato per la consegna al punto di ritiro', pt: 'A aguardar entrega no ponto de recolha', nl: 'Gesorteerd voor levering aan afhaalpunt' },
  { en: 'The parcel is on its way to the locker ({point})', fr: 'Le colis est en chemin vers le/la consigne', es: 'Paquete de camino hacia la taquilla',
    it: 'Il pacco è in viaggio verso il locker', pt: 'A encomenda está a caminho de cacifo ({point})', nl: 'Het pakket is onderweg naar locker' },
  { en: 'The parcel is on its way to the parcel shop ({point})', fr: 'Le colis est en chemin vers le/la point relais',
    es: 'Paquete de camino hacia la tienda de paquetería', it: 'Il pacco è in viaggio verso il negozio',
    pt: 'A encomenda está a caminho de loja de encomendas ({point})', nl: 'Het pakket is onderweg naar pakketwinkel' },
  { en: 'The parcel is on its way to the disposal ({point})', fr: 'Le colis est en chemin vers le/la non réclamé', es: 'Paquete de camino hacia disposal',
    it: 'Il pacco è in viaggio verso il disposal', pt: 'A encomenda está a caminho de descarte ({point})', nl: 'Het pakket is onderweg naar niet-opgeëist punt' },
  { en: 'Shipment was relabelled, new tracking code is {code}', fr: "L'envoi a été réétiqueté. Le nouveau code de suivi est {code}",
    es: 'Envío re-etiquetado. El nuevo código de seguimiento es {code}', it: 'La spedizione ha una nuova etichetta. Nuovo codice di tracciamento: {code}',
    pt: 'O envio foi reetiquetado; o novo código de acompanhamento é {code}', nl: 'Zending is opnieuw gelabeld. Nieuwe trackingcode is {code}' },
  { en: 'Parcel redirected to the locker', fr: 'Colis réacheminé vers consigne', es: 'Paquete redirigido a la taquilla',
    it: 'Pacco reindirizzato al locker', pt: 'Encomenda redirecionada para cacifo', nl: 'Pakket is doorgestuurd naar locker' },
  { en: 'Parcel redirected to the parcel shop', fr: 'Colis réacheminé vers point relais', es: 'Paquete redirigido a la tienda de paquetería',
    it: 'Pacco reindirizzato al negozio', pt: 'Encomenda redirecionada para loja de encomendas', nl: 'Pakket is doorgestuurd naar pakketwinkel' },
  { en: 'Parcel is on the way to {country}', fr: 'Le colis est en chemin vers {country}', es: 'Paquete de camino a {country}',
    it: 'Il pacco è in viaggio verso {country}', pt: 'A encomenda está a caminho de {country}', nl: 'Pakket is onderweg naar {country}' },
  { en: 'Ready to collect at the locker', fr: 'Le colis est prêt à être retiré en consigne', es: 'Listo para recogida en la taquilla',
    it: 'Pronto per il ritiro presso il locker', pt: 'Pronta para recolha: cacifo', nl: 'Pakket is klaar om afgehaald te worden: locker' },
  { en: 'Ready to collect at the parcel shop', fr: 'Le colis est prêt à être retiré en point relais', es: 'Listo para recogida en la tienda de paquetería',
    it: 'Pronto per il ritiro presso il negozio', pt: 'Pronta para recolha: loja de encomendas', nl: 'Pakket is klaar om afgehaald te worden: pakketwinkel' },
  { en: 'Parcel was collected by the recipient', fr: 'Le colis a été retiré par le destinataire', es: 'El destinatario ha recogido el paquete',
    it: 'Pacco ritirato dal destinatario', pt: 'A encomenda foi recolhida pelo destinatário', nl: 'Pakket is opgehaald door de ontvanger' },
  { en: 'Delivered', fr: 'Colis retiré par le destinataire', es: 'Entregado', it: 'Consegnato', pt: 'Entregue', nl: 'Afgeleverd' },
  { en: 'Parcel will be returned. Reason: pickup time has expired', fr: "Le colis va être retourné. Motif : n'a pas été retiré à temps",
    es: 'Se realizará la devolución del paquete. Motivo: plazo de recogida finalizado', it: 'Il pacco verrà restituito. Motivo: periodo per il ritiro scaduto',
    pt: 'A encomenda será devolvida. Motivo: prazo de recolha expirado', nl: 'Pakket wordt teruggestuurd. Reden: afhaaltijd is verstreken' },
  { en: 'Shipment was disposed', fr: 'Le colis a été éliminé', es: 'Envío desechado', it: 'Spedizione smaltita', pt: 'O envio foi eliminado', nl: 'Het pakket is verwijderd' },
  { en: 'Parcel lost', fr: 'Colis perdu', es: 'Paquete perdido', it: 'Pacco smarrito', pt: 'Encomenda perdida', nl: 'Pakket kwijt' },
];

// What the service puts before a scan of the return leg.
const RETURN: Worded = { en: 'Return: ', fr: 'Retour: ', es: 'Devolución: ', it: 'Reso: ', pt: 'Devolução: ', nl: 'Retour: ' };
const SLOT = /\{(place|point|country|code)\}/g;
type Slots = Partial<Record<'place' | 'point' | 'country' | 'code', string>>;
// A place or country has no parenthesis; a country no comma either.
const SLOT_PATTERNS: Readonly<Record<string, string>> = {
  place: '[^()]{1,100}', point: '.{1,120}', country: '[^,()]{1,60}', code: '[A-Za-z0-9]{4,40}',
};

/** A sentence as a pattern whose named groups take its slots. */
function pattern(sentence: string): RegExp {
  const parts = sentence.split(SLOT);
  const source = parts.map((part, index) => index % 2
    ? `(?<${part}>${SLOT_PATTERNS[part]})`
    : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('');
  return new RegExp(`^${source}$`);
}

const LANGUAGES = ['en', ...VINTED_GO_LANGUAGES] as const;
const PATTERNS = SENTENCES.map((sentence) => Object.fromEntries(LANGUAGES.map((language) => [language, pattern(sentence[language])])) as
  Readonly<Record<'en' | VintedGoLanguage, RegExp>>);

function fill(sentence: string, slots: Slots): string {
  return sentence.replace(SLOT, (_, slot: keyof Slots) => slots[slot] ?? '');
}

/**
 * A scan's English wording as the service writes it in `language`. A sentence
 * the table does not hold stays in English.
 */
export function vintedGoWording(english: string, language: VintedGoLanguage | 'en'): string {
  if (language === 'en') return english;
  const returning = english.startsWith(RETURN.en);
  const sentence = returning ? english.slice(RETURN.en.length) : english;
  for (const [index, patterns] of PATTERNS.entries()) {
    const match = patterns.en.exec(sentence);
    if (match) return `${returning ? RETURN[language] : ''}${fill(SENTENCES[index]![language], match.groups ?? {})}`;
  }
  return english;
}

const normalized = (value: string) => value.replace(/\s+,/g, ',').replace(/\s+/g, ' ').trim().toLocaleLowerCase('en-US');

/**
 * The sentences a wording in any of the service's languages can be: each
 * names the sentence, the return leg and every slot but the point, which most
 * languages leave out. A sentence the table does not hold gives none.
 */
export function vintedGoSentences(wording: string): ReadonlySet<string> {
  const keys = new Set<string>();
  const text = wording.replace(/\s+/g, ' ').trim().replace(/,$/, '');
  for (const language of LANGUAGES) {
    const returning = text.startsWith(RETURN[language]);
    const sentence = returning ? text.slice(RETURN[language].length) : text;
    for (const [index, patterns] of PATTERNS.entries()) {
      const match = patterns[language].exec(sentence);
      if (!match) continue;
      const kept = Object.entries(match.groups ?? {}).filter(([slot]) => slot !== 'point').sort(([left], [right]) => left.localeCompare(right))
        .map(([slot, value]) => `${slot}=${normalized(value)}`);
      keys.add([returning ? 'return' : 'delivery', index, ...kept].join('|'));
    }
  }
  return keys;
}
