// Règles de saisie de l'étape « Coordonnées » du KYC : code postal selon le pays et
// téléphone selon l'indicatif choisi. Les caractères non acceptés sont retirés dès la frappe (filtrer...), puis le
// format est contrôlé au « Suivant » (...Valide).
import { indicatifDe } from './indicatifs.js';
import { paysParNom } from './pays.js';

// Pays dont le code postal ne contient que des chiffres -> nombre de chiffres attendu
// (codes ISO des pays, en minuscules comme dans pays.js). Les autres pays (Royaume-Uni,
// Canada, Pays-Bas, Portugal…) gardent lettres, chiffres, espaces et tirets.
// prettier-ignore
const CODES_NUMERIQUES = {
  fr: 5, gp: 5, mq: 5, gf: 5, re: 5, yt: 5, pm: 5, bl: 5, mf: 5, nc: 5, pf: 5, wf: 5, mc: 5,
  de: 5, es: 5, it: 5, fi: 5, gr: 5, hr: 5, ee: 5, se: 5, cz: 5, sk: 5, cy: 4, bg: 4,
  be: 4, ch: 4, li: 4, lu: 4, at: 4, dk: 4, no: 4, hu: 4, si: 4, au: 4, za: 4, tn: 4,
  us: 5, mx: 5, ma: 5, dz: 5, sn: 5, tr: 5, ua: 5,
  ru: 6, in: 6, cn: 6, ro: 6, sg: 6, kz: 6,
};

const LONGUEUR_MAX_CODE_POSTAL = 10;
const LONGUEUR_MAX_TELEPHONE = 20;

// Nombre de chiffres du code postal du pays choisi (nom en français), sinon null
export function chiffresCodePostal(nomPays) {
  const code = paysParNom(nomPays)?.code;
  return CODES_NUMERIQUES[code] ?? null;
}

// Code postal tel qu'il est tapé : chiffres seuls (et pas plus que la longueur attendue)
// pour un pays à code numérique ; sinon lettres en majuscules, chiffres, espaces, tirets
export function filtrerCodePostal(valeur, nomPays) {
  const chiffres = chiffresCodePostal(nomPays);
  if (chiffres) return valeur.replace(/\D/g, '').slice(0, chiffres);
  return valeur
    .toUpperCase()
    .replace(/[^A-Z0-9 -]/g, '')
    .slice(0, LONGUEUR_MAX_CODE_POSTAL);
}

export function codePostalValide(valeur, nomPays) {
  const chiffres = chiffresCodePostal(nomPays);
  if (chiffres) return new RegExp(`^\\d{${chiffres}}$`).test(valeur);
  return /^(?=.*\d)[A-Z0-9 -]{2,10}$/.test(valeur.trim());
}

// Rectificatifs KYC : en France, les 2 premiers chiffres sont ceux d'un département
// (01 à 95, 97 outre-mer, 98 collectivités d'outre-mer et Monaco) : 00000 est refusé
const DEPARTEMENT = /^(0[1-9]|[1-8]\d|9[0-578])/;
export const MESSAGE_DEPARTEMENT =
  'Code postal invalide : il ne correspond à aucun département français.';
export const MESSAGE_CODE_POSTAL_INCONNU =
  'Code postal inconnu : aucune commune ne correspond à ce code postal.';

// Erreur du code postal, sinon null : format du pays ; en France, département existant
// (toujours vérifié), puis commune connue : `inconnu` = code postal pour lequel le service
// des communes a répondu « aucune commune » (rien si le service ne répond pas)
export function erreurCodePostal(valeur, nomPays, inconnu) {
  if (!codePostalValide(valeur, nomPays)) return messageCodePostal(nomPays);
  if (paysParNom(nomPays)?.code !== 'fr') return null;
  if (!DEPARTEMENT.test(valeur)) return MESSAGE_DEPARTEMENT;
  return inconnu === valeur ? MESSAGE_CODE_POSTAL_INCONNU : null;
}

export function messageCodePostal(nomPays) {
  const chiffres = chiffresCodePostal(nomPays);
  return chiffres
    ? `Code postal invalide : ${chiffres} chiffres attendus pour ce pays.`
    : 'Code postal invalide : lettres, chiffres, espaces ou tirets, avec au moins un chiffre.';
}

// Téléphone tel qu'il est tapé : chiffres et espaces seulement (l'indicatif se choisit
// dans le menu à côté)
export function filtrerTelephone(valeur) {
  return valeur.replace(/[^\d ]/g, '').slice(0, LONGUEUR_MAX_TELEPHONE);
}

// Longueur du numéro national (sans l'indicatif ni le 0 initial), par pays de l'indicatif.
// Autres pays : 4 à 14 chiffres, et 15 chiffres au plus avec l'indicatif (norme E.164).
// prettier-ignore
const LONGUEURS = {
  fr: [9, 9], gp: [9, 9], mq: [9, 9], gf: [9, 9], re: [9, 9], yt: [9, 9], pm: [6, 6],
  be: [8, 9], ch: [9, 9], lu: [4, 11], mc: [8, 9], de: [6, 13], es: [9, 9], it: [6, 11],
  pt: [9, 9], nl: [9, 9], at: [4, 13], gb: [9, 10], ie: [7, 9], us: [10, 10], ca: [10, 10],
  ma: [9, 9], dz: [8, 9], tn: [8, 8], sn: [9, 9], ci: [10, 10], pl: [9, 9], se: [7, 9],
  au: [9, 9], cn: [11, 11],
};
// Pays où le 0 initial fait partie du numéro (on ne le retire pas)
const GARDE_LE_ZERO = new Set(['it', 'va', 'sm', 'ci']);

// Chiffres du numéro national : sans l'indicatif en tête (« 0033 6… », ou « +33 6… » tel
// qu'il est enregistré, AN-25) ni le 0 initial (« +33 0612345678 » d'avant AN-25 compris)
export function chiffresNationaux(numero, nomPays) {
  const indicatif = indicatifDe(nomPays);
  const international = numero.trim().startsWith('+');
  let chiffres = numero.replace(/\D/g, '');
  if (indicatif && chiffres.startsWith(`00${indicatif}`)) {
    chiffres = chiffres.slice(indicatif.length + 2);
  } else if (indicatif && international && chiffres.startsWith(indicatif)) {
    chiffres = chiffres.slice(indicatif.length);
  }
  const code = paysParNom(nomPays)?.code;
  return GARDE_LE_ZERO.has(code) ? chiffres : chiffres.replace(/^0/, '');
}

// Chiffres par paires depuis la fin (« 612345678 » -> « 6 12 34 56 78 »)
function parPaires(chiffres) {
  return chiffres.match(/(?:^\d(?=(?:\d{2})*$))|\d{2}/g)?.join(' ') ?? '';
}

// Numéro enregistré au format international E.164 (AN-25) : « 06 12 34 56 78 » ->
// « +33612345678 » ; '' si vide
export function telephoneE164(numero, nomPays) {
  const chiffres = chiffresNationaux(numero ?? '', nomPays);
  return chiffres ? `+${indicatifDe(nomPays)}${chiffres}` : '';
}

// Numéro affiché (récapitulatif, Mon profil) : « +33 6 12 34 56 78 », quelle que soit sa
// forme enregistrée (« +33612345678 », « 0612345678 », « +33 0612345678 »…)
export function telephoneLisible(numero, nomPays) {
  const chiffres = chiffresNationaux(numero ?? '', nomPays);
  return chiffres ? `+${indicatifDe(nomPays)} ${parPaires(chiffres)}` : '';
}

// Numéro dans la zone de saisie : un numéro enregistré en E.164 est remis au format
// national (« +33612345678 » -> « 06 12 34 56 78 ») ; une saisie en cours reste telle quelle
export function telephoneSaisi(numero, nomPays) {
  if (!(numero ?? '').trim().startsWith('+')) return numero ?? '';
  const chiffres = chiffresNationaux(numero, nomPays);
  const zero = GARDE_LE_ZERO.has(paysParNom(nomPays)?.code) ? '' : '0';
  return `${zero}${chiffres}`.replace(/(\d{2})(?=\d)/g, '$1 ');
}

// Chiffres et espaces seulement (« + » en tête accepté pour un numéro déjà enregistré en
// E.164), nombre de chiffres attendu pour le pays de l'indicatif
export function telephoneValide(numero, nomPays) {
  if (!/^\+?[\d ]+$/.test(numero.trim())) return false;
  const chiffres = chiffresNationaux(numero, nomPays);
  const [min, max] = LONGUEURS[paysParNom(nomPays)?.code] ?? [4, 14];
  return (
    chiffres.length >= min &&
    chiffres.length <= max &&
    indicatifDe(nomPays).length + chiffres.length <= 15
  );
}

// Adresse : numéro de la voie (AN-27)
export const MESSAGE_NUMERO_VOIE = 'Indiquez le numéro de la voie';

// Numéro en tête d'une adresse (« 12 », « 12 bis », « 3B »), sinon null
const NUMERO = /^\s*(\d+(?:\s?(?:bis|ter|quater)|[a-z])?)(?=[\s,]|$)/i;
export function numeroDe(adresse) {
  return NUMERO.exec(adresse ?? '')?.[1] ?? null;
}

// Suggestion choisie + texte tapé -> adresse à retenir. Une voie sans numéro (« Rue de la
// Gare », que le service des adresses connaît sans ses numéros) reçoit le numéro tapé
// (« 1 place de la Gare Montmagny » -> « 1 Rue de la Gare ») ; aucun numéro tapé :
// sansNumero = vrai, l'écran demande le numéro au « Suivant ».
export function adresseChoisie(suggestion, saisie) {
  if (numeroDe(suggestion.adresse)) return { ...suggestion, sansNumero: false };
  const numero = numeroDe(saisie);
  return numero
    ? { ...suggestion, adresse: `${numero} ${suggestion.adresse}`, sansNumero: false }
    : { ...suggestion, sansNumero: true };
}

// Adresse prise dans les suggestions sur une voie sans numéro (voieChoisie), toujours sans
// numéro : refusée. Saisie libre (service des adresses en panne, ou adresse réécrite) :
// acceptée telle quelle, le service n'ayant rien pu confirmer.
export function erreurNumeroVoie(adresse, voieChoisie) {
  if (!voieChoisie || numeroDe(adresse)) return null;
  return (adresse ?? '').includes(voieChoisie) ? MESSAGE_NUMERO_VOIE : null;
}
