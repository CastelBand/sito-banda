/*
  Dati strutturati schema.org (JSON-LD) per i motori di ricerca.

  Regola: qui si espone solo ciò che il sito mostra già. Un campo mancante o
  ancora "da confermare" si omette, non si completa a intuito.

  L'associazione e la scuola escono su ogni pagina da BaseHead.astro; corsi ed
  eventi vengono aggiunti dalle rispettive pagine tramite `seo.jsonLd`.
*/
import settings from '../config/settings.js';
import { footerSocials, footerAffiliazione } from '../config/footer.js';
import { DURATE, daConfermare } from '../config/corsi.js';

type Nodo = Record<string, unknown>;

const idAssociazione = (site: URL) => new URL('/#associazione', site).href;
const idScuola = (site: URL) => new URL('/#scuola', site).href;

/** "Via X, 25030 Comune (BS)" → PostalAddress; se il formato cambia, testo. */
function indirizzoPostale(testo: string): Nodo | string {
	const parti = testo.match(/^(.+), (\d{5}) (.+) \(([A-Z]{2})\)$/);
	if (!parti) return testo;
	const [, via, cap, comune, provincia] = parti;
	return {
		'@type': 'PostalAddress',
		streetAddress: via,
		postalCode: cap,
		addressLocality: comune,
		addressRegion: provincia,
		addressCountry: 'IT',
	};
}

/** Associazione e scuola di musica, collegate fra loro. */
export function nodiAssociazione(site: URL): Nodo[] {
	const associazione: Nodo = {
		'@type': ['NGO', 'MusicGroup'],
		'@id': idAssociazione(site),
		name: settings.title,
		alternateName: settings.name,
		url: site.href,
		logo: new URL('/firma/logo-firma.png', site).href,
		image: new URL('/assets/social/anteprima.jpg', site).href,
		foundingDate: settings.annoFondazione,
		email: settings.email,
		telephone: settings.telefono,
		address: indirizzoPostale(settings.sedeLegale),
		sameAs: footerSocials.map(s => s.url),
		memberOf: {
			'@type': 'Organization',
			name: footerAffiliazione.alt,
			url: footerAffiliazione.url,
		},
		subOrganization: { '@id': idScuola(site) },
	};
	if (settings.codiceFiscale) {
		associazione.taxID = settings.codiceFiscale;
		if (settings.codiceFiscaleAnchePartitaIva) {
			associazione.vatID = `IT${settings.codiceFiscale}`;
		}
	}

	return [
		associazione,
		{
			'@type': 'EducationalOrganization',
			'@id': idScuola(site),
			name: settings.scuola.nome,
			url: new URL('/scuola/', site).href,
			foundingDate: settings.scuola.annoFondazione,
			parentOrganization: { '@id': idAssociazione(site) },
		},
	];
}

const offertaAnnuale = (nome: string, prezzo: number): Nodo => ({
	'@type': 'Offer',
	name: nome,
	category: 'Paid',
	price: prezzo,
	priceCurrency: 'EUR',
});

/** Scheda di un corso (voce di `corsi` in config/corsi.js). */
export function nodoCorso(corso: any, site: URL): Nodo {
	const url = new URL(`${corso.href}/`, site).href;
	const nodo: Nodo = {
		'@type': 'Course',
		'@id': `${url}#corso`,
		name: corso.nome,
		description: corso.descrizione,
		url,
		inLanguage: 'it',
		provider: { '@id': idScuola(site) },
	};
	if (corso.immagine) nodo.image = new URL(corso.immagine, site).href;

	if (corso.prezzi) {
		nodo.offers = DURATE.map(d =>
			offertaAnnuale(
				`Quota annuale, lezione settimanale da ${d.etichetta}`,
				corso.prezzi[d.minuti]
			)
		);
	} else if (typeof corso.quotaAnnuale === 'number') {
		nodo.offers = offertaAnnuale('Quota annuale', corso.quotaAnnuale);
	}

	// Senza un docente con nome e cognome non si dichiara un'edizione del corso.
	if (!daConfermare(corso.insegnante) && !corso.insegnanteGenerico) {
		nodo.hasCourseInstance = {
			'@type': 'CourseInstance',
			courseMode: 'Onsite',
			instructor: { '@type': 'Person', name: corso.insegnante },
		};
	}
	return nodo;
}

/** Elenco dei corsi: rimanda alle singole schede, dove sta il nodo Course. */
export function nodoElencoCorsi(elenco: any[], site: URL): Nodo {
	return {
		'@type': 'ItemList',
		name: 'I nostri corsi',
		itemListElement: elenco.map((corso, i) => ({
			'@type': 'ListItem',
			position: i + 1,
			name: corso.nome,
			url: new URL(`${corso.href}/`, site).href,
		})),
	};
}

const ENTITA: Record<string, string> = {
	nbsp: ' ',
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	agrave: 'à',
	egrave: 'è',
	eacute: 'é',
	igrave: 'ì',
	ograve: 'ò',
	ugrave: 'ù',
	Agrave: 'À',
	Egrave: 'È',
	Eacute: 'É',
	Igrave: 'Ì',
	Ograve: 'Ò',
	Ugrave: 'Ù',
	lsquo: '‘',
	rsquo: '’',
	ldquo: '“',
	rdquo: '”',
	laquo: '«',
	raquo: '»',
	ndash: '–',
	mdash: '—',
	hellip: '…',
	bull: '•',
	middot: '·',
	deg: '°',
	euro: '€',
};

/** Testo semplice dall'HTML dell'editor di WindDoc. */
export function testoDaHtml(html: string): string {
	return html
		.replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, ' ')
		.replace(/<[^>]*>/g, ' ')
		.replace(/&#(\d{1,6});/g, (_, n) => String.fromCodePoint(Number(n)))
		.replace(/&([a-z]+);/gi, (intera, nome) => ENTITA[nome] ?? intera)
		.replace(/\s+/g, ' ')
		.trim();
}

/** Evento dal dettaglio WindDoc; null se manca nome o data. */
export function nodoEvento(evento: any, url: string, site: URL): Nodo | null {
	// Solo il giorno: l'orario di `data_evento` è sempre 00:00:00, cioè "non
	// indicato", e pubblicarlo direbbe che il concerto è a mezzanotte.
	const giorno = (valore: unknown) =>
		String(valore ?? '').match(/^\d{4}-\d{2}-\d{2}/)?.[0];

	const inizio = giorno(evento?.data_evento);
	if (!evento?.nome || !inizio) return null;

	const nodo: Nodo = {
		'@type': 'Event',
		'@id': `${url}#evento`,
		name: evento.nome,
		startDate: inizio,
		url,
		organizer: { '@id': idAssociazione(site) },
	};

	const fine = giorno(evento.data_fine_evento);
	if (fine) nodo.endDate = fine;

	const descrizione = testoDaHtml(evento.descrizione ?? '');
	if (descrizione) nodo.description = descrizione;

	if (evento.indirizzo) {
		nodo.location = {
			'@type': 'Place',
			name: evento.indirizzo,
			address: evento.indirizzo,
		};
	}

	if (evento.logo?.link) nodo.image = evento.logo.link;

	// Stessa lettura della pagina: quota zero o assente = evento gratuito.
	const quota = Number.parseFloat(evento.quota) || 0;
	nodo.isAccessibleForFree = quota <= 0;
	if (quota > 0) {
		nodo.offers = {
			'@type': 'Offer',
			price: quota,
			priceCurrency: 'EUR',
			url,
		};
	}
	return nodo;
}

/**
 * Serializza per <script type="application/ld+json">. I testi degli eventi
 * arrivano da WindDoc: "<" va neutralizzato o un "</script>" chiuderebbe il tag.
 */
export function serializzaJsonLd(nodi: Nodo[]): string {
	return JSON.stringify({
		'@context': 'https://schema.org',
		'@graph': nodi,
	}).replace(/</g, '\\u003c');
}
