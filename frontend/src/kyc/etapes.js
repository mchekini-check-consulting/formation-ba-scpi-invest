// Contenu du formulaire KYC (US-04a, SCPI-21) : 4 étapes, leurs champs et les règles de
// saisie, puis l'étape des pièces justificatives (US-04c, SCPI-44, règles dans pieces.js).
// Tous les champs sont obligatoires, sauf `facultatif: true`. Un champ avec `visible` n'est
// affiché (et contrôlé) que si la condition est vraie. Type `pays` : liste de pays avec
// recherche (ChoixPays.jsx, pays.js). Coordonnées : pays fixé à France (seuls les résidents
// en France peuvent investir), adresse avec suggestions (ChampAdresse.jsx), code postal et
// téléphone filtrés à la frappe (coordonnees.js).
// L'enregistrement, la reprise et la validation relèvent de l'US-04b (SCPI-37).

import {
  erreurCodePostal,
  erreurNumeroVoie,
  telephoneE164,
  telephoneLisible,
  telephoneValide,
} from './coordonnees.js';
import { NATIONALITES, paysParNom } from './pays.js';

export { telephoneValide } from './coordonnees.js';

export const MESSAGE_OBLIGATOIRE = 'Ce champ est obligatoire.';
export const MESSAGE_MAJEUR = 'Vous devez être majeur pour ouvrir un compte.';
export const MESSAGE_DATE = 'Merci de saisir une date de naissance valide.';
export const MESSAGE_PAYS = 'Choisissez un pays dans la liste.';
// Nom de la voie choisie sans numéro dans les suggestions d'adresse (AN-27)
export const VOIE_SANS_NUMERO = 'voieAdresseSansNumero';
// Rectificatifs KYC : code postal pour lequel le service des communes a répondu « aucune
// commune » (ChampVille.jsx) ; réponse de l'écran seulement, jamais enregistrée
export const CODE_POSTAL_INCONNU = 'codePostalInconnu';
// Seuls les résidents en France peuvent investir : pays de l'adresse fixé, et résidence
// fiscale « Autre pays » refusée (même règle côté backend, backend/src/kyc/champs.ts)
export const PAYS_RESIDENCE = 'France';
// Indicatif du téléphone : toujours celui de la France (+33), affiché en lecture seule
export const PAYS_INDICATIF = PAYS_RESIDENCE;
export const MESSAGE_RESIDENCE =
  'Seuls les résidents fiscaux en France peuvent investir sur notre plateforme.';
// Les US Persons (FATCA) ne peuvent pas investir, même résidentes en France : réponse
// « Oui » refusée (même règle côté backend, backend/src/kyc/champs.ts)
export const MESSAGE_US_PERSON =
  'Les « US Persons » au sens de la réglementation FATCA ne peuvent pas investir sur notre plateforme.';
// Nationalité américaine : la personne est forcément « US Person » (réponse « Oui »
// imposée, « Non » grisé), même contrôle côté backend (backend/src/kyc/champs.ts)
export const MESSAGE_NATIONALITE_US =
  'Vous avez indiqué la nationalité américaine : vous êtes considéré(e) comme « US Person ».';
export const MESSAGE_TELEPHONE =
  'Numéro de téléphone invalide pour cet indicatif : vérifiez le nombre de chiffres.';

const OUI_NON = ['Oui', 'Non'];

export const ETAPES = [
  {
    id: 'identite',
    titre: 'Identité',
    champs: [
      { nom: 'civilite', libelle: 'Civilité', type: 'choix', options: ['Madame', 'Monsieur'] },
      {
        nom: 'nom',
        libelle: 'Nom',
        type: 'texte',
        autoComplete: 'family-name',
        lettres: 'Le nom ne peut contenir que des lettres.',
      },
      {
        nom: 'prenom',
        libelle: 'Prénom',
        type: 'texte',
        autoComplete: 'given-name',
        lettres: 'Le prénom ne peut contenir que des lettres.',
      },
      {
        nom: 'nomNaissance',
        libelle: 'Nom de naissance',
        type: 'texte',
        facultatif: true,
        lettres: 'Le nom de naissance ne peut contenir que des lettres.',
        aide: 'À renseigner s’il est différent de votre nom actuel.',
      },
      { nom: 'dateNaissance', libelle: 'Date de naissance', type: 'date', autoComplete: 'bday' },
      {
        nom: 'lieuNaissance',
        libelle: 'Lieu de naissance',
        type: 'texte',
        aide: 'Ville et pays, par exemple : Lyon, France.',
      },
      {
        nom: 'nationalite',
        libelle: 'Nationalité',
        type: 'pays',
        liste: NATIONALITES, // États souverains seulement, sans les territoires (AN-24)
        aide: 'Tapez le nom du pays pour le trouver.',
      },
    ],
  },
  {
    id: 'coordonnees',
    titre: 'Coordonnées',
    champs: [
      // Toujours France (PAYS_RESIDENCE), affiché sans pouvoir être modifié
      { nom: 'pays', libelle: 'Pays', type: 'texte', lectureSeule: true },
      {
        nom: 'adresse',
        libelle: 'Adresse postale',
        type: 'adresse',
        autoComplete: 'street-address',
        aide: 'Numéro et nom de la voie. Choisissez votre adresse dans les suggestions : code postal et ville se remplissent seuls.',
      },
      {
        nom: 'codePostal',
        libelle: 'Code postal',
        type: 'codePostal',
        autoComplete: 'postal-code',
      },
      {
        nom: 'ville',
        libelle: 'Ville',
        type: 'ville',
        autoComplete: 'address-level2',
        aide: 'La ville est proposée d’après le code postal.',
      },
      {
        nom: 'telephone',
        libelle: 'Téléphone',
        type: 'tel',
        autoComplete: 'tel-national',
        indicatif: 'indicatif',
        aide: 'Tapez votre numéro (chiffres uniquement), par exemple : 06 12 34 56 78.',
      },
      {
        nom: 'email',
        libelle: 'Adresse e-mail',
        type: 'email',
        lectureSeule: true,
      },
    ],
  },
  {
    id: 'situation',
    titre: 'Situation personnelle et professionnelle',
    champs: [
      {
        nom: 'situationFamiliale',
        libelle: 'Situation familiale',
        type: 'liste',
        options: [
          'Célibataire',
          'Marié(e)',
          'Pacsé(e)',
          'En concubinage',
          'Divorcé(e)',
          'Veuf ou veuve',
        ],
      },
      {
        nom: 'profession',
        libelle: 'Profession',
        type: 'texte',
        autoComplete: 'organization-title',
      },
      {
        nom: 'categorie',
        libelle: 'Catégorie socio-professionnelle',
        type: 'liste',
        options: [
          'Agriculteur exploitant',
          'Artisan, commerçant, chef d’entreprise',
          'Cadre, profession intellectuelle supérieure',
          'Profession intermédiaire',
          'Employé',
          'Ouvrier',
          'Retraité',
          'Sans activité professionnelle',
        ],
      },
      {
        nom: 'secteur',
        libelle: 'Secteur d’activité',
        type: 'liste',
        aide: 'Facultatif pour les retraités. « Sans objet » pour les personnes sans activité professionnelle.',
        // AN-23 : imposé à « Sans objet » sans activité professionnelle, facultatif retraité
        impose: secteurImpose,
        facultatifSi: (reponses) => reponses.categorie === CATEGORIE_RETRAITE,
        options: [
          'Agriculture',
          'Industrie',
          'Construction, BTP',
          'Commerce',
          'Transports, logistique',
          'Hôtellerie, restauration',
          'Information, communication',
          'Informatique',
          'Banque, finance, assurance',
          'Immobilier',
          'Conseil, activités juridiques et techniques',
          'Fonction publique',
          'Enseignement',
          'Santé, action sociale',
          'Arts, culture, loisirs',
          'Autre secteur',
          'Sans objet (sans activité)',
        ],
      },
    ],
  },
  {
    id: 'declarations',
    titre: 'Déclarations réglementaires',
    champs: [
      {
        nom: 'origineFonds',
        libelle: 'Origine des fonds que vous allez investir',
        type: 'cases',
        aide: 'Plusieurs choix possibles.',
        options: [
          'Épargne issue de mes revenus',
          'Vente d’un bien immobilier',
          'Héritage ou succession',
          'Donation',
          'Cession d’entreprise ou de parts sociales',
          'Indemnité (licenciement, assurance…)',
          'Gains au jeu',
          'Autre origine',
        ],
      },
      {
        nom: 'ppe',
        libelle: 'Êtes-vous une personne politiquement exposée (PPE) ?',
        type: 'choix',
        options: OUI_NON,
        aide: 'Vous exercez, ou avez exercé depuis moins d’un an, une fonction politique, juridictionnelle ou administrative importante (ministre, parlementaire, magistrat d’une haute juridiction, ambassadeur, dirigeant d’une entreprise publique…), ou vous êtes un proche d’une telle personne.',
      },
      {
        nom: 'residenceFiscale',
        libelle: 'Résidence fiscale',
        type: 'choix',
        options: ['France', 'Autre pays'],
        refus: { valeur: 'Autre pays', message: MESSAGE_RESIDENCE },
      },
      {
        nom: 'usPerson',
        libelle: 'Êtes-vous une « US Person » au sens de la réglementation FATCA ?',
        type: 'choix',
        options: OUI_NON,
        aide: 'C’est le cas si vous avez la nationalité américaine, une carte verte, êtes né aux États-Unis ou y êtes résident fiscal.',
        refus: { valeur: 'Oui', message: MESSAGE_US_PERSON },
        impose: reponseUsPersonImposee,
      },
    ],
  },
  // US-04c : dépôt des fichiers (EtapePieces.jsx), pas de champ de saisie
  { id: 'pieces', titre: 'Pièces justificatives', champs: [] },
];

// Vrai si la nationalité choisie est celle des États-Unis (une seule nationalité saisie)
export function nationaliteAmericaine(reponses) {
  return paysParNom(reponses.nationalite, NATIONALITES)?.code === 'us';
}

// Réponse imposée à la question « US Person » : « Oui » si nationalité américaine, sinon
// aucune (champ `impose` : { valeur, message } ou null)
function reponseUsPersonImposee(reponses) {
  return nationaliteAmericaine(reponses)
    ? { valeur: 'Oui', message: MESSAGE_NATIONALITE_US }
    : null;
}

// AN-23 : sans activité professionnelle, secteur imposé à « Sans objet » (liste grisée) ;
// retraité, secteur facultatif (même règle côté backend, backend/src/kyc/format.ts)
export const CATEGORIE_SANS_ACTIVITE = 'Sans activité professionnelle';
export const CATEGORIE_RETRAITE = 'Retraité';
export const SECTEUR_SANS_OBJET = 'Sans objet (sans activité)';
export const MESSAGE_SECTEUR_SANS_OBJET =
  'Sans activité professionnelle, le secteur d’activité est « Sans objet ».';

function secteurImpose(reponses) {
  return reponses.categorie === CATEGORIE_SANS_ACTIVITE
    ? { valeur: SECTEUR_SANS_OBJET, message: MESSAGE_SECTEUR_SANS_OBJET }
    : null;
}

// Secteur recalculé après un changement de catégorie : imposé sans activité ; effacé (à
// redonner) quand la catégorie n'est plus « sans activité »
export function secteurSelonCategorie(reponses, avant = null) {
  if (reponses.categorie === CATEGORIE_SANS_ACTIVITE) {
    return reponses.secteur === SECTEUR_SANS_OBJET
      ? reponses
      : { ...reponses, secteur: SECTEUR_SANS_OBJET };
  }
  if (avant?.categorie === CATEGORIE_SANS_ACTIVITE && reponses.secteur === SECTEUR_SANS_OBJET) {
    return { ...reponses, secteur: '' };
  }
  return reponses;
}

// Réponses recalculées après un changement (ou à la reprise du KYC) : nationalité
// américaine -> « US Person » = « Oui » ; nationalité qui n'est plus américaine -> réponse
// effacée, à redonner ; secteur selon la catégorie (AN-23). avant : réponses précédentes
// (null à la reprise)
export function appliquerReponsesImposees(reponsesSaisies, avant = null) {
  const reponses = secteurSelonCategorie(reponsesSaisies, avant);
  if (nationaliteAmericaine(reponses)) {
    return reponses.usPerson === 'Oui' ? reponses : { ...reponses, usPerson: 'Oui' };
  }
  if (avant && nationaliteAmericaine(avant)) {
    const autres = { ...reponses };
    delete autres.usPerson;
    return autres;
  }
  return reponses;
}

export function champsVisibles(etape, reponses) {
  return etape.champs.filter((c) => !c.visible || c.visible(reponses));
}

function vide(valeur) {
  if (Array.isArray(valeur)) return valeur.length === 0;
  return (valeur ?? '').toString().trim() === '';
}

// Âge révolu à la date du jour, à partir d'une date « AAAA-MM-JJ » (champ date)
export function age(dateIso, aujourdhui = new Date()) {
  const [annee, mois, jour] = dateIso.split('-').map(Number);
  let ans = aujourdhui.getFullYear() - annee;
  const moisCourant = aujourdhui.getMonth() + 1;
  if (moisCourant < mois || (moisCourant === mois && aujourdhui.getDate() < jour)) {
    ans -= 1;
  }
  return ans;
}

function erreurDateNaissance(valeur, aujourdhui) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valeur)) return MESSAGE_DATE;
  const ans = age(valeur, aujourdhui);
  if (ans < 0 || ans > 120) return MESSAGE_DATE;
  if (ans < 18) return MESSAGE_MAJEUR;
  return null;
}

// Réponses à enregistrer (US-04b) : seulement les champs affichés (un champ saisi puis
// masqué n'est pas gardé), sans l'email, qui est celui du compte ; téléphone au format
// international E.164, « +33612345678 » (AN-25)
// Une valeur au mauvais format saisie dans une autre étape que celle contrôlée (nom
// « Test123 », numéro incomplet…) n'est pas envoyée : le backend refuserait tout
// l'enregistrement (400) ; elle sera redemandée à son étape.
function formatRefuse(champ, valeur) {
  if (champ.type === 'tel') return !telephoneValide(valeur ?? '', PAYS_INDICATIF);
  return erreurTexte(champ, valeur) !== null;
}

// Réponse d'un champ à envoyer au backend (téléphone en E.164 : AN-25)
function garderReponse(aGarder, champ, valeur) {
  if (valeur === undefined || formatRefuse(champ, valeur)) return;
  if (champ.nom !== 'email') {
    aGarder[champ.nom] = champ.type === 'tel' ? telephoneE164(valeur, PAYS_INDICATIF) : valeur;
  }
  if (champ.indicatif) aGarder[champ.indicatif] = PAYS_INDICATIF;
}

export function reponsesAEnregistrer(reponses) {
  const aGarder = {};
  for (const etape of ETAPES) {
    for (const champ of champsVisibles(etape, reponses)) {
      garderReponse(aGarder, champ, reponses[champ.nom]);
    }
  }
  return aGarder;
}

// Libellé d'une réponse pour le récapitulatif : date en JJ/MM/AAAA, choix multiples
// séparés par des virgules, téléphone « +33 6 12 34 56 78 » (AN-25), « Non renseigné » si vide
export function reponseLisible(champ, valeur) {
  if (Array.isArray(valeur)) return valeur.length ? valeur.join(', ') : 'Non renseigné';
  if (!valeur || valeur.toString().trim() === '') return 'Non renseigné';
  if (champ.type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(valeur)) {
    const [annee, mois, jour] = valeur.split('-');
    return `${jour}/${mois}/${annee}`;
  }
  if (champ.type === 'tel') return telephoneLisible(valeur, PAYS_INDICATIF) || valeur;
  return valeur;
}

// Contrôle de format d'un champ rempli, selon son type ; null si la valeur est correcte
const FORMATS = {
  date: (valeur, _reponses, aujourdhui) => erreurDateNaissance(valeur, aujourdhui),
  tel: (valeur) => (telephoneValide(valeur, PAYS_INDICATIF) ? null : MESSAGE_TELEPHONE),
  pays: (valeur, _reponses, _aujourdhui, champ) =>
    paysParNom(valeur, champ.liste) ? null : MESSAGE_PAYS,
  // Voie choisie dans les suggestions sans numéro (AN-27) ; saisie libre acceptée.
  // VOIE_SANS_NUMERO : réponse de l'écran seulement, jamais enregistrée (pas un champ)
  adresse: (valeur, reponses) => erreurNumeroVoie(valeur, reponses[VOIE_SANS_NUMERO]),
  codePostal: (valeur, reponses) =>
    erreurCodePostal(valeur, reponses.pays, reponses[CODE_POSTAL_INCONNU]),
};

// AN-22 : noms et prénoms en lettres (accents compris), espaces, tirets et apostrophes ;
// textes libres sans « < » ni « > » (même règle côté backend, backend/src/kyc/format.ts)
export const MESSAGE_CHEVRONS = 'Ce champ ne peut pas contenir les caractères < et >.';
const LETTRES = /^(?=.*\p{L})[\p{L}\p{M} '’-]+$/u;

function erreurTexte(champ, valeur) {
  if (typeof valeur !== 'string') return null;
  if (/[<>]/.test(valeur)) return MESSAGE_CHEVRONS;
  if (champ.lettres && !LETTRES.test(valeur.trim())) return champ.lettres;
  return null;
}

// Réponse refusée par une règle métier (résidence fiscale hors de France, US Person,
// réponse imposée non donnée), sinon format
function erreurFormat(champ, valeur, reponses, aujourdhui) {
  if (champ.refus && valeur === champ.refus.valeur) return champ.refus.message;
  const impose = champ.impose?.(reponses);
  if (impose && valeur !== impose.valeur) return impose.message;
  return (
    erreurTexte(champ, valeur) ?? FORMATS[champ.type]?.(valeur, reponses, aujourdhui, champ) ?? null
  );
}

// Erreurs de l'étape, par nom de champ ; objet vide si l'étape est complète
export function erreursEtape(etape, reponses, aujourdhui = new Date()) {
  const erreurs = {};
  for (const champ of champsVisibles(etape, reponses)) {
    const valeur = reponses[champ.nom];
    const facultatif = champ.facultatif || champ.facultatifSi?.(reponses);
    const message = vide(valeur)
      ? !facultatif && MESSAGE_OBLIGATOIRE
      : erreurFormat(champ, valeur, reponses, aujourdhui);
    if (message) erreurs[champ.nom] = message;
  }
  return erreurs;
}
