// Appels de l'écran « Boîte de réception de la SCPI » (dev uniquement) au backend
// societe-gestion, la SCPI partenaire simulée :
//   GET /messages -> { kafka: { active, connecte, topic, groupe, erreur }, compteurs,
//                      messages : [{ partition, offset, cle, recuLe, doublon, invalide,
//                                    message, brut }] } (plus récent d'abord)
//   POST /accuses  -> accusé de réception envoyé à SCPI Invest (US-13)
//   POST /decisions -> décision (acceptée, refusée) envoyée à SCPI Invest (US-14)
//   US-18 : GET /messages renvoie aussi mandats (mandats de versement programmé reçus) et
//   prelevements ({ <idVersement>: { prochaineEcheance, envoyes } }) ; POST /prelevements
//   -> prélèvement (effectué, rejeté) envoyé à SCPI Invest et à la banque
// Ouvert sans connexion ; ailleurs qu'en dev, le backend répond 404.
import { apiBase } from '../api.js';

export const BACKEND = 'societe-gestion';

export async function lireMessages(base = apiBase(location.hostname, BACKEND)) {
  const reponse = await fetch(`${base}/messages`);
  if (!reponse.ok) {
    throw new Error(`La société de gestion ne répond pas (${reponse.status}).`);
  }
  return reponse.json();
}

// US-13 : la SCPI envoie l'accusé de réception d'un dossier à SCPI Invest
//   POST /accuses { idDossier, variante: normal | doublon | invalide, dateReception? }
//   -> 201 { message } ; US-18 : date de réception choisie (vide : maintenant)
export async function envoyerAccuse(
  idDossier,
  variante = 'normal',
  dateReception = '',
  base = apiBase(location.hostname, BACKEND),
) {
  const reponse = await fetch(`${base}/accuses`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idDossier, variante, dateReception }),
  });
  const corps = await reponse.json().catch(() => ({}));
  if (!reponse.ok) {
    throw new Error(corps.message ?? `La société de gestion ne répond pas (${reponse.status}).`);
  }
  return corps.message;
}

// US-14 : la SCPI envoie sa décision sur un dossier à SCPI Invest
//   POST /decisions { idDossier, variante: acceptee | refusee | doublon | invalide,
//                     libelleMotif, dateJouissance? } -> 201 { message } ; US-18 : date de
//                     jouissance imposée à l'acceptation (vide : calculée au paiement) ;
//                     AN-46 : 409 sans accusé de réception envoyé, 400 refus sans motif
export async function envoyerDecision(
  idDossier,
  variante,
  libelleMotif = '',
  dateJouissance = '',
  base = apiBase(location.hostname, BACKEND),
) {
  const reponse = await fetch(`${base}/decisions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idDossier, variante, libelleMotif, dateJouissance }),
  });
  const corps = await reponse.json().catch(() => ({}));
  if (!reponse.ok) {
    throw new Error(corps.message ?? `La société de gestion ne répond pas (${reponse.status}).`);
  }
  return corps.message;
}

// US-18 : la SCPI prélève l'échéance suivante d'un mandat et en envoie le résultat
//   POST /prelevements { idVersement, variante: effectue | rejete | doublon | invalide,
//                        libelleMotif, datePrelevement?, dateJouissance? } -> 201 { message }
//   US-18 : dates imposées (vides : échéance et jouissance calculées)
export async function envoyerPrelevement(
  idVersement,
  variante,
  libelleMotif = '',
  dates = {},
  base = apiBase(location.hostname, BACKEND),
) {
  const reponse = await fetch(`${base}/prelevements`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idVersement, variante, libelleMotif, ...dates }),
  });
  const corps = await reponse.json().catch(() => ({}));
  if (!reponse.ok) {
    throw new Error(corps.message ?? `La société de gestion ne répond pas (${reponse.status}).`);
  }
  return corps.message;
}

// US-18 : la SCPI calcule (aperçu) ou verse les revenus d'une période aux placements d'une
// SCPI
//   POST /revenus { codeScpi, periodeDebut, periodeFin, montantParPart, variante: apercu |
//                   verser | doublon | invalide } -> 201 { message: { lignes, envoyes } }
export async function envoyerRevenus(demande, base = apiBase(location.hostname, BACKEND)) {
  const reponse = await fetch(`${base}/revenus`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(demande),
  });
  const corps = await reponse.json().catch(() => ({}));
  if (!reponse.ok) {
    throw new Error(corps.message ?? `La société de gestion ne répond pas (${reponse.status}).`);
  }
  return corps.message;
}

// US-18, outil de test : SCPI Invest antidate la date de dépôt d'un dossier (même année)
//   backend POST /outils/donnees-test/date-depot { numero, date } -> { numero, demandeLe }
export async function antidaterDossier(numero, date, hostname = location.hostname) {
  const reponse = await fetch(`${apiBase(hostname, 'backend')}/outils/donnees-test/date-depot`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ numero, date }),
  });
  const corps = await reponse.json().catch(() => ({}));
  if (!reponse.ok) {
    throw new Error(corps.message ?? `SCPI Invest ne répond pas (${reponse.status}).`);
  }
  return corps;
}

// Remise à zéro des données de test (dev) : les trois backends du parcours de souscription
// vident leurs demandes, l'un après l'autre :
//   backend             POST /outils/donnees-test/remise-a-zero -> { dossiers, messagesTraites }
//   banque-investisseur POST /remise-a-zero -> { virements, mouvements }
//   societe-gestion     POST /remise-a-zero -> { accuses, decisions, virements, prelevements,
//                                                revenus, messagesBoite, mandats, kafka }
// Arrêt à la première étape en échec : les étapes déjà faites restent faites.
export const ETAPES_REMISE_A_ZERO = [
  {
    cle: 'plateforme',
    nom: 'SCPI Invest',
    backend: 'backend',
    route: '/outils/donnees-test/remise-a-zero',
  },
  { cle: 'banque', nom: 'Banque', backend: 'banque-investisseur', route: '/remise-a-zero' },
  { cle: 'scpi', nom: 'SCPI', backend: BACKEND, route: '/remise-a-zero' },
];

export async function remettreAZero(hostname = location.hostname) {
  const resultats = {};
  for (const { cle, nom, backend, route } of ETAPES_REMISE_A_ZERO) {
    let reponse;
    try {
      reponse = await fetch(`${apiBase(hostname, backend)}${route}`, { method: 'POST' });
    } catch {
      reponse = null;
    }
    if (!reponse?.ok) {
      return {
        resultats,
        erreur: `${nom} ne répond pas${reponse ? ` (${reponse.status})` : ''} : remise à zéro arrêtée à cette étape.`,
      };
    }
    resultats[cle] = await reponse.json();
  }
  return { resultats, erreur: null };
}

// ---- Affichage (BoiteScpi.jsx) --------------------------------------------------------

export const euros = (n) =>
  typeof n === 'number'
    ? n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 2 })
    : '—';

export const date = (iso) =>
  iso
    ? new Date(iso).toLocaleString('fr-FR', {
        dateStyle: 'short',
        timeStyle: 'short',
        timeZone: 'Europe/Paris',
      })
    : '—';

// Données personnelles directes masquées par défaut : email, identité, coordonnées
export const MASQUE = '•••';
const SENSIBLES = ['identite', 'coordonnees'];

export function masquer(msg) {
  const copie = structuredClone(msg);
  const inv = copie.investisseur ?? {};
  if ('email' in inv) inv.email = MASQUE;
  for (const bloc of SENSIBLES) {
    for (const champ of Object.keys(inv[bloc] ?? {})) inv[bloc][champ] = MASQUE;
  }
  return copie;
}
