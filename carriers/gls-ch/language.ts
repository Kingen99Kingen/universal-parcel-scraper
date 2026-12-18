import type { CarrierResult } from '../../core/result/index.js';
import { normalizeStatusWording } from '../../core/status/statusMap.js';

/**
 * The GLS group service's sentences in the reader's language.
 *
 * The service words each scan in English, German, French, Italian, Spanish, Portuguese and Polish.
 * The adapters ask for English, which the status map and rules read, then show a reader of another
 * of these languages the service's own sentence for each scan, as its replies word the same scans
 * in both. The other languages are less reliable: some sentences come back as the English marked
 * with `#`, empty, or worded as another step, so a sentence missing from the table stays English.
 * The words are the service's; only its acute accents and backticks for apostrophes and a space
 * before a full stop are set right.
 */
export const GLS_LANGUAGES = ['de', 'fr', 'it', 'es', 'pt', 'pl'] as const;
export type GLSLanguage = typeof GLS_LANGUAGES[number];

type Worded = Readonly<Partial<Record<GLSLanguage, string>>>;

/** Each English sentence of the service with its words in the other languages, where they hold. */
export const GLS_SENTENCES: Readonly<Record<string, Worded>> = {
  'The parcel data was entered into the GLS IT system; the parcel was not yet handed over to GLS.': {
    de: 'Die Paketdaten wurden im GLS IT-System erfasst; das Paket wurde noch nicht an GLS übergeben.',
    fr: "Le colis n'est pas encore remis à GLS.",
    it: 'Spedizione creata, non ancora affidata a GLS',
    es: 'Los datos de las parcelas se introducen en el sistema GLS; el paquete aún no fue entregado a GLS.',
    pt: 'Os dados da encomenda foram registados no sistema informático da GLS; A encomenda não foi ainda entregue à GLS.',
    pl: 'Nadawca nadał numer paczce - paczka nie została jeszcze przekazana kurierowi GLS',
  },
  'The parcel was provided by the sender for collection by GLS.': {
    de: 'Das Paket wurde vom Versender zur Abholung durch GLS bereitgestellt.',
    // The French, "Le colis est en transit vers GLS", has the parcel moving while it waits at the sender's.
    it: 'Spedizione pronta per ritiro da parte di GLS',
    es: 'El paquete ha sido proporcionado por el cliente para recoger con GLS',
    pl: 'Paczka zostala przygotowana do przekazania kurierowi GLS',
  },
  'The parcel was handed over to GLS.': {
    de: 'Das Paket wurde durch GLS übernommen.',
    fr: 'Votre colis est remis à GLS.',
    it: 'Spedizione affidata a GLS',
    // The Spanish, "La información del envío se introdujo en el sistema de GLS.", reads as the registration before it.
    pt: 'A encomenda foi entregue à GLS.',
    pl: 'Paczka została przekazana GLS',
  },
  'The parcel was handed over by the shipper to GLS.': {
    de: 'Das Paket wurde vom Versender an GLS übergeben.',
  },
  'The parcel has been loaded into the transport vehicle by the shipper.': {
    de: 'Das Paket wurde durch den Versender in das Transportfahrzeug verladen.',
    it: 'Spedizione caricata sul veicolo dal mittente',
    es: 'El paquete ha sido cargado en el vehículo de transporte por el cargador.',
    pt: 'O Volume foi adicionado ao veículo de transporte pelo remetente.',
  },
  'The parcel has been picked up by GLS.': {
    de: 'Das Paket wurde durch GLS abgeholt.',
    fr: 'Le colis a été enlevé par GLS.',
    it: 'Spedizione ritirata da GLS',
    es: 'Recogido en el remitente.',
    pt: 'A encomenda foi recolhida pela GLS.',
    pl: 'Paczka odebrana od Nadawcy',
  },
  'The parcel has been picked up.': {
    de: 'Das Paket wurde abgeholt.',
    fr: 'Votre colis est pris en charge sur le réseau GLS',
    it: 'Ritiro effettuato',
    es: 'El paquete se ha recogido.',
    pt: 'A encomenda foi recolhida.',
    pl: 'Paczka odebrana od Nadawcy',
  },
  'The parcel has been picked up from the ParcelShop.': {
    de: 'Das Paket wurde aus dem GLS Paketshop abgeholt.',
  },
  'The parcel has reached the parcel center.': {
    de: 'Das Paket ist im Paketzentrum eingetroffen.',
    fr: "Le colis est en cours d'acheminement.",
    it: 'Spedizione arrivata nella sede GLS locale',
    es: 'El paquete ha llegado a GLS.',
    pt: 'A encomenda chegou ao armazém central.',
    pl: 'Paczka zarejestrowana w filii GLS',
  },
  'The parcel has reached the parcel center and was sorted manually.': {
    de: 'Das Paket ist im Paketzentrum eingetroffen; das Paket wurde manuell sortiert.',
    // The French, "Le colis est en agence de livraison.", names the delivery depot, while any parcel centre sorts by hand.
    it: 'Spedizione arrivata nella sede GLS locale, gestita manualmente',
    es: 'El paquete ha llegado a GLS.',
    pt: 'A encomenda chegou ao armazém central e foi classificado manualmente.',
    pl: 'Paczka zarejestrowana w filii GLS - podlega obsludze recznej',
  },
  'The parcel has left the parcel center.': {
    de: 'Das Paket hat das Paketzentrum verlassen.',
    fr: "Le colis a été expédié, il est en cours d'acheminement.",
    it: 'Partita dalla sede mittente. In transito.',
    es: 'El envío ha salido de GLS.',
    pt: 'A encomenda deixou o armazém central.',
    pl: 'Paczka wyjechała z filii GLS',
  },
  'The parcel is on its way to the final parcel center.': {
    de: 'Das Paket ist unterwegs zum Ziel-Paketzentrum.',
    fr: "Le colis est en cours d'acheminement.",
    it: 'Spedizione in transito.',
    es: 'El paquete está en camino hacia el centro final de paquetes.',
    pt: 'A encomenda encontra-se em trânsito.',
    pl: 'Paczka w drodze do filii doreczajacej',
  },
  // A partner company takes the parcel on: the Italian, Spanish, Portuguese and Polish have it reach GLS's own centre.
  'The parcel has arrived at the GLS partner company.': {
    de: 'Das Paket ist bei dem GLS-Partnerunternehmen eingetroffen.',
    fr: "Le colis est en cours d'acheminement.",
  },
  'The parcel is stored in the parcel center.': {
    de: 'Das Paket befindet sich im Paketzentrum.',
    fr: 'Le colis est en agence de livraison.',
    it: 'Spedizione ferma',
    es: 'Envío almacenado en GLS.',
    pt: 'A encomenda está armazenada no armazém.',
    pl: 'Paczka w magazynie GLS',
  },
  'The parcel is stored in the parcel center. It cannot be delivered as further address information is needed.': {
    de: 'Das Paket befindet sich im Paketzentrum. Es kann nicht zugestellt werden, da weitere Adressinformationen benötigt werden.',
    fr: "Le colis est en instance dans l'agence GLS. Il ne peut pas être livré car un complément d'adresse est nécessaire.",
    it: 'Spedizione ferma per indirizzo sconosciuto',
    es: 'Envío almacenado en GLS. Se necesita información adicional para realizar la entrega.',
    // The Portuguese breaks off after a comma.
    pl: 'Paczka w magazynie GLS - zly adres Odbiorcy',
  },
  'The parcel is stored in the final parcel center. It could not be delivered as the reception was closed.': {
    de: 'Das Paket befindet sich im Ziel-Paketzentrum. Es konnte nicht zugestellt werden, da die Warenannahme geschlossen war.',
    fr: "Le colis est en instance dans l'agence de livraison GLS. Il n'a pas pu être livré car la réception était fermée.",
    it: 'Spedizione ferma, cliente assente',
    es: 'Envío almacenado en la delegación GLS. La recepción estaba cerrada.',
    pt: 'A encomenda está armazenada no armazém final. A encomenda não pode ser entregue devido à receção se encontrar encerrada.',
    pl: 'Paczka pozostawiona w filii doreczajacej - Odbiorca zakonczyl juz przyjmowanie towaru',
  },
  'The parcel is stored in the final parcel center. It could not be delivered as acceptance was denied due to duplicate delivery.': {
    de: 'Das Paket befindet sich im Ziel-Paketzentrum. Es konnte nicht zugestellt werden, da die Annahme aufgrund doppelter Lieferung verweigert wurde.',
    fr: "Le colis est en instance dans l'agence de livraison GLS. Il n'a pas pu être livré car il a été refusé en raison d'une livraison en double.",
    it: 'Spedizione ferma, merce rifutata dal destinatario',
    es: 'Paquete almacenado en la delegación GLS, la mercancía se entregó dos veces.',
    pt: 'A encomenda está armazenada no armazém final. A encomenda não pode ser entregue porque não foi aceite devido à entrega duplicada.',
    pl: 'Paczka pozostawiona w filii doreczajacej - zdublowane zamowienie',
  },
  'The changed delivery option has been saved in the GLS system and will be implemented as requested.': {
    de: 'Die geänderte Zustelloption wurde im GLS System erfasst und wird wunschgemäß umgesetzt.',
    fr: "L'instruction de livraison est transmise et traitée par GLS",
    it: 'Cambio di modalità di consegna registrato e in lavorazione',
    es: 'El cambio ha sido guardado en el sistema de GLS.',
    pt: 'A opção de alteração de entrega foi salva no sistema GLS e será implementada conforme solicitado.',
    // The Polish, "Paczka przekierowana", says the parcel was redirected, while the change can be another day.
  },
  'The parcel is expected to be delivered during the day.': {
    de: 'Das Paket wird voraussichtlich im Laufe des Tages zugestellt.',
    fr: 'Le colis est en cours de livraison.',
    it: 'Consegna prevista nel corso della giornata odierna',
    es: 'Envío cargado en vehículo de reparto de GLS para su entrega en el transcurso del día.',
    pt: 'É esperado que a encomenda seja entregue durante o dia.',
    pl: 'Paczka w doręczeniu',
  },
  // The French adds a pointer to the button on GLS's page that books another delivery, which is left out.
  'The parcel could not be delivered as the consignee was absent.': {
    de: 'Das Paket konnte nicht zugestellt werden, da der Empfänger nicht angetroffen wurde.',
    fr: 'Le colis ne peut pas être livré - destinataire absent.',
    it: 'Consegna non riuscita, destinatario assente',
    es: 'El envío no se pudo entregar, el destinatario estaba ausente.',
    pt: 'A encomenda não pode ser entregue visto que o destinatário encontrava-se ausente.',
    pl: 'Paczka niedoreczona - Odbiorca nieobecny',
  },
  'The parcel could not be delivered as the reception was closed.': {
    de: 'Das Paket konnte nicht zugestellt werden, da die Warenannahme geschlossen war.',
    fr: "Le colis n'a pas pu être livré car la réception était fermée.",
    it: 'Consegna non riuscita, cliente assente',
    es: 'El envío no se pudo entregar, la recepción estaba cerrada.',
    pt: 'A encomenda não pode ser entregue visto que a receção encontrava-se encerrada.',
    pl: 'Paczka niedoreczona - Odbiorca zakonczyl przyjmowanie towaru',
  },
  'The parcel could not be delivered as further address information is needed.': {
    de: 'Das Paket konnte nicht zugestellt werden, da weitere Adressinformationen benötigt werden.',
    fr: "Le colis ne peut pas être livré. Un complément d'adresse est nécessaire.",
    it: 'Consegna non riuscita, indirizzo incompleto',
    es: 'El envío no se pudo entregar, se necesita información adicional de la dirección',
    pt: 'A encomenda não pode ser entregue pois é necessário mais informação sobre a morada.',
    pl: 'Paczka niedoreczona - zly adres',
  },
  'The parcel has been delivered.': {
    de: 'Das Paket wurde erfolgreich zugestellt.',
    fr: 'Le colis est livré.',
    it: 'Spedizione consegnata',
    es: 'Envío entregado al destinatario.',
    pt: 'A encomenda foi entregue.',
    pl: 'Paczka doręczona',
  },
  'The parcel has been delivered / dropped off.': {
    de: 'Das Paket wurde erfolgreich zugestellt (abgestellt / eingeworfen).',
    fr: 'Le colis est livré.',
    it: "Spedizione consegnata/lasciata all'indirizzo",
    es: 'Envío entregado al destinatario o depositado conforme a lo solicitado.',
    pt: 'A encomenda foi entregue / deixada.',
    pl: 'Paczka doręczona',
  },
  'The parcel has reached the Parcelshop.': {
    de: 'Das Paket ist im Paketshop eingetroffen.',
    fr: 'Le point relais a réceptionné votre colis',
    it: 'Spedizione arrivata al ParcelShop',
    es: 'El paquete ha llegado al GLS ParcelShop.',
    pt: 'A encomenda chegou à ParcelShop.',
    pl: 'Paczka doreczona do punktu GLS ParcelShop',
  },
  'The parcel has been delivered at the Parcelshop (see Parcelshop information).': {
    de: 'Das Paket wurde im Paketshop zugestellt (siehe Paketshop-Anzeige).',
    fr: 'Le colis est déposé en relais GLS',
    it: 'Spedizione consegnata al parcel shop',
    es: 'Envío entregado en el GLS ParcelShop (ver información del envío).',
    pt: 'A encomenda foi entregue na ParcelShop (ver informação ParcelShop).',
    pl: 'Paczka doreczona do punktu ParcelShop GLS (zobacz informacje o punkcie)',
  },
  'Handing over the parcel to the recipient at the GLS ParcelShop.': {
    de: 'Das Paket wurde im GLS PaketShop an den Empfänger übergeben.',
    fr: 'Le colis est remis au destinataire dans le GLS ParcelShop.',
    it: 'Consegna della spedizione al destinatario presso un GLS Shop.',
    es: 'Paquete entregado al destinatario en el ParcelShop.',
    pt: 'Volume entregue ao destinatário em ParcelShop.',
    pl: 'Przekazanie paczki odbiorcy w GLS ParcelShop.',
  },
  'The parcel has been delivered into the Parcellocker.': {
    de: 'Das Paket wurde in die Paketstation zugestellt.',
    fr: 'Votre colis a été livré en locker',
    it: 'Spedizione consegnata al parcel box',
    es: 'Envío entregado en el ParcelBox',
    pt: 'A encomenda foi entregue numa Parcel Box.',
    pl: 'Paczka gotowa do odbioru z automatu paczkowego',
  },
  'The parcel has been collected by the recipient from the ParcelLocker.': {
    de: 'Das Paket wurde vom Empfänger aus der GLS Paketstation abgeholt.',
    pl: 'Paczka odebrana przez odbiorce z automatu paczkowego',
  },
  'Failed locker booking: Redirection to Parcelshop': {
    de: 'Fehlerhafte Lockerbuchung: Umverfügung zum Paketshop',
  },
  'The express parcel has left the start center.': {
    de: 'Das Expresspaket hat das Start-Zentrum verlassen.',
    fr: "Le colis express a quitté l'agence d'expédition.",
    it: 'Partita dalla sede mittente. In transito.',
    es: 'El paquete ha salido de la delegación de salida.',
    pt: 'A encomenda express deixou o armazém inicial.',
    pl: 'Paczka ekspresowa wyjechala z filii GLS',
  },
  'The express parcel has reached the hub.': {
    de: 'Das Expresspaket ist im Umschlagszentrum eingetroffen.',
    fr: "Le colis express est en cours de traitement dans le centre d'acheminement (hub).",
    it: 'In transito.',
    es: 'El paquete ha llegado al HUB.',
    pt: 'A encomenda chegou ao hub.',
    pl: 'Paczka ekspresowa zarejestrowana w sortowni',
  },
  'The express parcel has left the hub.': {
    de: 'Das Expresspaket hat das Umschlagszentrum verlassen.',
    fr: "Le colis express a quitté le centre d'acheminement (hub).",
    it: 'In transito.',
    es: 'El paquete ha salido del HUB.',
    pt: 'A encomenda express deixou o hub.',
    pl: 'Paczka ekspresowa zarejestrowana w sortowni',
  },
  'The express parcel has reached the destination center.': {
    de: 'Das Expresspaket ist im Ziel-Zentrum eingetroffen.',
    fr: "Le colis express est en cours de traitement dans l'agence de livraison.",
    it: 'Spedizione arrivata nella sede GLS locale',
    es: 'El paquete ha llegado a la delegación de entrega.',
    pt: 'A encomenda express chegou ao destino central.',
    pl: 'Paczka ekspresowa zarejestrowana w filii doreczajacej GLS',
  },
  'The express parcel is in the delivery vehicle and will be delivered at the agreed time.': {
    de: 'Das Expresspaket befindet sich im Zustellfahrzeug und wird zur vereinbarten Uhrzeit zugestellt.',
    fr: "Le colis express est dans le véhicule de livraison et sera livré à l'heure convenue.",
    it: 'In consegna',
    es: 'El paquete está en la furgoneta de reparto para entregarse en la hora predefinida.',
    pt: 'A encomenda express está em no veículo de entrega e será entregue no tempo de acordado.',
    pl: 'Paczka ekspresowa w doreczeniu',
  },
};

// By `normalizeStatusWording` form: each English sentence with its words, and the English sentences each of those words.
const WORDED = new Map(Object.entries(GLS_SENTENCES).map(([english, worded]) => [normalizeStatusWording(english), { english, worded }]));
const ENGLISH = new Map<string, string[]>();
for (const [english, worded] of Object.entries(GLS_SENTENCES)) {
  for (const sentence of new Set(Object.values(worded))) {
    const key = normalizeStatusWording(sentence);
    ENGLISH.set(key, [...ENGLISH.get(key) ?? [], english]);
  }
}

/** The service's sentence in `language` for an English one, or the English when the table has none. */
export function glsWording(english: string, language: GLSLanguage | 'en'): string {
  return (language === 'en' ? undefined : WORDED.get(normalizeStatusWording(english))?.worded[language]) ?? english;
}

/**
 * The table's English sentences a sentence can word: one sentence of another language words
 * several English ones, and an English sentence of the table words itself.
 */
export function glsEnglish(sentence: string): readonly string[] {
  const key = normalizeStatusWording(sentence);
  const english = WORDED.get(key)?.english;
  return ENGLISH.get(key) ?? (english ? [english] : []);
}

/** A result read in English, its scans and status worded for a reader of `language`. */
export function glsWorded(result: CarrierResult, language: GLSLanguage | 'en'): CarrierResult {
  if (language === 'en') return result;
  const worded = (text: string) => glsWording(text, language);
  return {
    ...result,
    ...(result.last_status_text ? { last_status_text: worded(result.last_status_text) } : {}),
    ...(result.events ? { events: result.events.map((event) => (event.description ? { ...event, description: worded(event.description) } : event)) } : {}),
  };
}
