// Appels de l'écran « Boîte de réception de la SCPI » (dev uniquement) au backend
// societe-gestion, la SCPI partenaire simulée :
//   GET /messages -> { kafka: { active, connecte, topic, groupe, erreur }, compteurs,
//                      messages : [{ partition, offset, cle, recuLe, doublon, invalide,
//                                    message, brut }] } (plus récent d'abord)
//   POST /accuses  -> accusé de réception envoyé à SCPI Invest (US-13)
//   POST /decisions -> décision (acceptée, refusée) envoyée à SCPI Invest (US-14)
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
//   POST /accuses { idDossier, variante: normal | doublon | invalide } -> 201 { message }
export async function envoyerAccuse(
  idDossier,
  variante = 'normal',
  base = apiBase(location.hostname, BACKEND),
) {
  const reponse = await fetch(`${base}/accuses`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idDossier, variante }),
  });
  const corps = await reponse.json().catch(() => ({}));
  if (!reponse.ok) {
    throw new Error(corps.message ?? `La société de gestion ne répond pas (${reponse.status}).`);
  }
  return corps.message;
}

// US-14 : la SCPI envoie sa décision sur un dossier à SCPI Invest
//   POST /decisions { idDossier, variante: acceptee | refusee | doublon | invalide,
//                     libelleMotif } -> 201 { message }
export async function envoyerDecision(
  idDossier,
  variante,
  libelleMotif = '',
  base = apiBase(location.hostname, BACKEND),
) {
  const reponse = await fetch(`${base}/decisions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idDossier, variante, libelleMotif }),
  });
  const corps = await reponse.json().catch(() => ({}));
  if (!reponse.ok) {
    throw new Error(corps.message ?? `La société de gestion ne répond pas (${reponse.status}).`);
  }
  return corps.message;
}

// Remise à zéro des données de test (dev) : les trois backends du parcours de souscription
// vident leurs demandes, l'un après l'autre :
//   backend             POST /outils/donnees-test/remise-a-zero -> { dossiers, messagesTraites }
//   banque-investisseur POST /remise-a-zero -> { virements }
//   societe-gestion     POST /remise-a-zero -> { decisions, virements, messagesBoite, kafka }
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
