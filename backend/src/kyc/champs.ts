import type { ReponsesKyc } from '../db/schema.js';
import { erreursFormat, normaliser, secteurFacultatif } from './format.js';

// Champs du formulaire KYC (US-04a), même liste que frontend/src/kyc/etapes.js.
// L'email n'en fait pas partie : c'est celui du compte, déjà connu.
type Champ = { nom: string; multiple?: boolean; facultatif?: boolean };

// Seuls les résidents en France peuvent investir : pays de l'adresse et résidence fiscale
// doivent être la France (même règle à l'écran, frontend/src/kyc/etapes.js)
export const PAYS_RESIDENCE = 'France';

export const CHAMPS_KYC: Champ[] = [
  // 1. Identité
  { nom: 'civilite' },
  { nom: 'nom' },
  { nom: 'prenom' },
  { nom: 'nomNaissance', facultatif: true },
  { nom: 'dateNaissance' },
  { nom: 'lieuNaissance' },
  { nom: 'nationalite' },
  // 2. Coordonnées
  { nom: 'adresse' },
  { nom: 'codePostal' },
  { nom: 'ville' },
  { nom: 'pays' },
  { nom: 'telephone' },
  // Pays de l'indicatif du téléphone (« France ») ; facultatif : absent des KYC commencés
  // avant le menu des indicatifs (l'écran prend alors le pays de l'adresse)
  { nom: 'indicatif', facultatif: true },
  // 3. Situation personnelle et professionnelle
  { nom: 'situationFamiliale' },
  { nom: 'profession' },
  { nom: 'categorie' },
  { nom: 'secteur' },
  // 4. Déclarations réglementaires
  { nom: 'origineFonds', multiple: true },
  { nom: 'ppe' },
  { nom: 'residenceFiscale' },
  { nom: 'usPerson' },
];

// Étapes 1 à 4, 5 = pièces justificatives (US-04c), puis 6 = récapitulatif avant validation
export const ETAPE_RECAPITULATIF = 6;

const LONGUEUR_MAX = 300;
const CHOIX_MAX = 20;

// Garde seulement les champs connus, au bon format (texte, ou liste de textes pour les
// choix multiples), coupés à une longueur raisonnable
export function nettoyer(reponses: unknown): ReponsesKyc {
  const propre: ReponsesKyc = {};
  if (typeof reponses !== 'object' || reponses === null || Array.isArray(reponses)) {
    return propre;
  }
  const brutes = reponses as Record<string, unknown>;
  for (const champ of CHAMPS_KYC) {
    const valeur = brutes[champ.nom];
    if (champ.multiple && Array.isArray(valeur)) {
      propre[champ.nom] = valeur
        .filter((v): v is string => typeof v === 'string')
        .slice(0, CHOIX_MAX)
        .map((v) => v.slice(0, LONGUEUR_MAX));
    } else if (!champ.multiple && typeof valeur === 'string') {
      propre[champ.nom] = valeur.slice(0, LONGUEUR_MAX);
    }
  }
  // Téléphone en E.164, secteur imposé sans activité (AN-23, AN-25, format.ts)
  return normaliser(propre);
}

function rempli(valeur: string | string[] | undefined): boolean {
  if (Array.isArray(valeur)) return valeur.length > 0;
  return (valeur ?? '').trim() !== '';
}

// Vrai si l'adresse et la résidence fiscale sont en France
export function residentFrance(reponses: ReponsesKyc): boolean {
  return reponses.pays === PAYS_RESIDENCE && reponses.residenceFiscale === PAYS_RESIDENCE;
}

// Vrai si la personne s'est déclarée « US Person » (FATCA) : elle ne peut pas investir,
// même résidente en France (même règle à l'écran, frontend/src/kyc/etapes.js)
export function usPerson(reponses: ReponsesKyc): boolean {
  return reponses.usPerson === 'Oui';
}

function sansAccents(texte: string): string {
  return texte.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

// Vrai si la nationalité est américaine : pays choisi à l'écran (« États-Unis »), ou texte
// libre des KYC plus anciens (« Américaine », « franco-américain »…)
export function nationaliteAmericaine(reponses: ReponsesKyc): boolean {
  const nationalite = reponses.nationalite;
  if (typeof nationalite !== 'string') return false;
  const texte = sansAccents(nationalite);
  return /etats[- ]unis|americain/.test(texte);
}

// Vrai si la personne de nationalité américaine a répondu « Non » à « US Person » : la
// nationalité américaine suffit à être « US Person » (FATCA), l'écran impose « Oui »
export function usPersonNiee(reponses: ReponsesKyc): boolean {
  return nationaliteAmericaine(reponses) && reponses.usPerson === 'Non';
}

// Âge révolu à une date donnée, depuis une date « AAAA-MM-JJ »
export function age(dateIso: string, le: Date): number {
  const [annee, mois, jour] = dateIso.split('-').map(Number);
  let ans = le.getFullYear() - annee;
  const moisCourant = le.getMonth() + 1;
  if (moisCourant < mois || (moisCourant === mois && le.getDate() < jour)) ans -= 1;
  return ans;
}

// Champ obligatoire pour ces réponses (secteur facultatif selon la catégorie : AN-23)
function obligatoire(champ: (typeof CHAMPS_KYC)[number], reponses: ReponsesKyc): boolean {
  if (champ.facultatif) return false;
  return !(champ.nom === 'secteur' && secteurFacultatif(reponses));
}

// Champs obligatoires vides ou invalides : rien ne doit manquer pour valider le KYC
export function champsIncomplets(reponses: ReponsesKyc, le: Date): string[] {
  const manquants = CHAMPS_KYC.filter(
    (champ) => obligatoire(champ, reponses) && !rempli(reponses[champ.nom]),
  ).map((champ) => champ.nom);
  // Champs au mauvais format (AN-22, AN-25), enregistrés avant ces contrôles
  for (const nom of Object.keys(erreursFormat(reponses))) {
    if (!manquants.includes(nom)) manquants.push(nom);
  }
  const naissance = reponses.dateNaissance;
  if (typeof naissance === 'string' && rempli(naissance)) {
    const valide = /^\d{4}-\d{2}-\d{2}$/.test(naissance) && age(naissance, le) >= 18;
    if (!valide) manquants.push('dateNaissance');
  }
  return manquants;
}
