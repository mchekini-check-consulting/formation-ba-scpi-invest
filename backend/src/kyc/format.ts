import type { ReponsesKyc } from '../db/schema.js';

// Règles de format des réponses du KYC, mêmes règles qu'à l'écran (frontend/src/kyc/etapes.js
// et coordonnees.js), aussi appliquées aux modifications de Mon profil (src/informations/).

// AN-22 : noms et prénoms en lettres (accents compris), espaces, tirets et apostrophes ;
// textes libres sans « < » ni « > »
export const MESSAGE_CHEVRONS = 'Ce champ ne peut pas contenir les caractères < et >.';
export const MESSAGES_LETTRES: Record<string, string> = {
  nom: 'Le nom ne peut contenir que des lettres.',
  prenom: 'Le prénom ne peut contenir que des lettres.',
  nomNaissance: 'Le nom de naissance ne peut contenir que des lettres.',
};
export const MESSAGE_TELEPHONE =
  'Numéro de téléphone invalide pour cet indicatif : vérifiez le nombre de chiffres.';

const LETTRES = /^(?=.*\p{L})[\p{L}\p{M} '’-]+$/u;

// AN-23 : sans activité professionnelle, secteur imposé à « Sans objet » ; retraité, secteur
// facultatif
export const CATEGORIE_SANS_ACTIVITE = 'Sans activité professionnelle';
export const CATEGORIE_RETRAITE = 'Retraité';
export const SECTEUR_SANS_OBJET = 'Sans objet (sans activité)';

// AN-25 : téléphone enregistré au format international E.164 (« +33612345678 »). Seul
// l'indicatif de la France est proposé à l'écran : 9 chiffres après le 0 initial retiré.
const PAYS_INDICATIF = 'France';
const INDICATIF = '33';
const CHIFFRES_NATIONAUX = 9;

// Numéro en E.164 : « 06 12 34 56 78 », « 0033 6… », « +33 0612345678 » -> « +33612345678 » ;
// null s'il ne peut pas être un numéro de l'indicatif (autre pays, nombre de chiffres)
export function telephoneE164(numero: string, indicatif?: string): string | null {
  if (indicatif && indicatif !== PAYS_INDICATIF) return null;
  const brut = numero.trim();
  if (!/^\+?[\d .()-]+$/.test(brut)) return null;
  let chiffres = brut.replace(/\D/g, '');
  if (chiffres.startsWith(`00${INDICATIF}`)) chiffres = chiffres.slice(INDICATIF.length + 2);
  else if (brut.startsWith('+')) {
    if (!chiffres.startsWith(INDICATIF)) return null;
    chiffres = chiffres.slice(INDICATIF.length);
  }
  chiffres = chiffres.replace(/^0/, '');
  return chiffres.length === CHIFFRES_NATIONAUX ? `+${INDICATIF}${chiffres}` : null;
}

// Réponses avec les valeurs normalisées : téléphone en E.164 (laissé tel quel s'il ne peut
// pas l'être, erreurFormat le signale) et secteur imposé sans activité professionnelle
export function normaliser(reponses: ReponsesKyc): ReponsesKyc {
  const propre = { ...reponses };
  if (typeof propre.telephone === 'string' && propre.telephone.trim() !== '') {
    const indicatif = typeof propre.indicatif === 'string' ? propre.indicatif : undefined;
    propre.telephone = telephoneE164(propre.telephone, indicatif) ?? propre.telephone;
  }
  if (propre.categorie === CATEGORIE_SANS_ACTIVITE) propre.secteur = SECTEUR_SANS_OBJET;
  return propre;
}

// Vrai si le secteur peut rester vide (retraité ; sans activité : imposé)
export function secteurFacultatif(reponses: ReponsesKyc): boolean {
  return reponses.categorie === CATEGORIE_RETRAITE;
}

// Champs remplis au mauvais format, avec leur message ; objet vide si tout est correct
export function erreursFormat(reponses: ReponsesKyc): Record<string, string> {
  const erreurs: Record<string, string> = {};
  for (const [champ, valeur] of Object.entries(reponses)) {
    const textes = Array.isArray(valeur) ? valeur : [valeur ?? ''];
    if (textes.some((texte) => /[<>]/.test(texte))) {
      erreurs[champ] = MESSAGE_CHEVRONS;
    } else if (
      MESSAGES_LETTRES[champ] &&
      typeof valeur === 'string' &&
      valeur.trim() !== '' &&
      !LETTRES.test(valeur.trim())
    ) {
      erreurs[champ] = MESSAGES_LETTRES[champ];
    }
  }
  const telephone = reponses.telephone;
  if (typeof telephone === 'string' && telephone.trim() !== '' && !erreurs.telephone) {
    const indicatif = typeof reponses.indicatif === 'string' ? reponses.indicatif : undefined;
    // Autre indicatif que la France : pas de contrôle ici (l'écran n'en propose pas d'autre)
    if ((!indicatif || indicatif === PAYS_INDICATIF) && !telephoneE164(telephone, indicatif)) {
      erreurs.telephone = MESSAGE_TELEPHONE;
    }
  }
  return erreurs;
}

// Premier message d'erreur de format ; null si tout est correct
export function premiereErreurFormat(reponses: ReponsesKyc): string | null {
  return Object.values(erreursFormat(reponses))[0] ?? null;
}
