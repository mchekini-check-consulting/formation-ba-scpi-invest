import { describe, expect, it } from 'vitest';
import {
  CATEGORIE_RETRAITE,
  CATEGORIE_SANS_ACTIVITE,
  ETAPES,
  MESSAGE_CHEVRONS,
  SECTEUR_SANS_OBJET,
  MESSAGE_DATE,
  MESSAGE_MAJEUR,
  MESSAGE_OBLIGATOIRE,
  MESSAGE_PAYS,
  MESSAGE_RESIDENCE,
  MESSAGE_US_PERSON,
  MESSAGE_NATIONALITE_US,
  PAYS_RESIDENCE,
  MESSAGE_TELEPHONE,
  age,
  appliquerReponsesImposees,
  champsVisibles,
  erreursEtape,
  nationaliteAmericaine,
  reponseLisible,
  reponsesAEnregistrer,
} from './etapes.js';

const [identite, coordonnees, situation, declarations] = ETAPES;
const AUJOURDHUI = new Date(2026, 10, 4); // 4 novembre 2026

describe('Contenu du KYC (US-04a)', () => {
  it('4 étapes dans l’ordre de la story, avec leurs champs, puis les pièces (US-04c)', () => {
    expect(ETAPES.map((e) => e.titre)).toEqual([
      'Identité',
      'Coordonnées',
      'Situation personnelle et professionnelle',
      'Déclarations réglementaires',
      'Pièces justificatives',
    ]);
    expect(ETAPES[4].champs).toEqual([]);
    const noms = (e) => e.champs.map((c) => c.nom);
    expect(noms(identite)).toEqual([
      'civilite',
      'nom',
      'prenom',
      'nomNaissance',
      'dateNaissance',
      'lieuNaissance',
      'nationalite',
    ]);
    expect(noms(coordonnees)).toContain('email');
    expect(noms(situation)).toEqual(['situationFamiliale', 'profession', 'categorie', 'secteur']);
    expect(noms(declarations)).toEqual(['origineFonds', 'ppe', 'residenceFiscale', 'usPerson']);
  });

  it('propose le secteur « Informatique », juste après « Information, communication »', () => {
    const secteurs = situation.champs.find((c) => c.nom === 'secteur').options;
    const position = secteurs.indexOf('Information, communication');
    expect(secteurs[position + 1]).toBe('Informatique');
    expect(secteurs).toHaveLength(17);
  });
});

describe('Règles de saisie', () => {
  it('champs obligatoires manquants, sauf le nom de naissance', () => {
    const erreurs = erreursEtape(identite, { nom: '   ' }, AUJOURDHUI);
    expect(Object.keys(erreurs)).toEqual([
      'civilite',
      'nom',
      'prenom',
      'dateNaissance',
      'lieuNaissance',
      'nationalite',
    ]);
    expect(erreurs.nom).toBe(MESSAGE_OBLIGATOIRE);
  });

  it('âge révolu, anniversaire compris', () => {
    expect(age('2008-11-04', AUJOURDHUI)).toBe(18);
    expect(age('2008-11-05', AUJOURDHUI)).toBe(17);
    expect(age('2008-12-01', AUJOURDHUI)).toBe(17);
    expect(age('1980-01-15', AUJOURDHUI)).toBe(46);
  });

  it('date de naissance : majeur obligatoire, date plausible', () => {
    const erreur = (dateNaissance) =>
      erreursEtape(identite, { dateNaissance }, AUJOURDHUI).dateNaissance;
    expect(erreur('2008-11-04')).toBeUndefined();
    expect(erreur('2008-11-05')).toBe(MESSAGE_MAJEUR);
    expect(erreur('2030-01-01')).toBe(MESSAGE_DATE);
    expect(erreur('1850-01-01')).toBe(MESSAGE_DATE);
    expect(erreur('04/11/1980')).toBe(MESSAGE_DATE);
  });

  it('téléphone : toujours contrôlé comme un numéro français (+33)', () => {
    const erreur = (reponses) => erreursEtape(coordonnees, reponses, AUJOURDHUI).telephone;
    expect(erreur({ telephone: '06 12 34 56 78' })).toBeUndefined();
    expect(erreur({ telephone: '0612' })).toBe(MESSAGE_TELEPHONE);
    // numéro belge à 8 chiffres : refusé, même avec un ancien indicatif belge enregistré
    expect(erreur({ telephone: '02 123 45 67', indicatif: 'Belgique' })).toBe(MESSAGE_TELEPHONE);
  });

  it('téléphone : indicatif enregistré avec le numéro, affiché au récapitulatif', () => {
    const tel = coordonnees.champs.find((c) => c.nom === 'telephone');
    expect(reponsesAEnregistrer({ telephone: '06 12 34 56 78' }).indicatif).toBe('France');
    expect(reponsesAEnregistrer({ nom: 'Martin' })).not.toHaveProperty('indicatif');
    // AN-25 : enregistré en E.164, affiché « +33 6 12 34 56 78 » (anciennes formes comprises)
    expect(reponsesAEnregistrer({ telephone: '06 12 34 56 78' }).telephone).toBe('+33612345678');
    expect(reponseLisible(tel, '06 12 34 56 78')).toBe('+33 6 12 34 56 78');
    expect(reponseLisible(tel, '+33612345678')).toBe('+33 6 12 34 56 78');
    expect(reponseLisible(tel, '+33 0612345678')).toBe('+33 6 12 34 56 78');
  });

  it('coordonnées : pays fixé à France, non modifiable ; code postal français', () => {
    const pays = coordonnees.champs.find((c) => c.nom === 'pays');
    expect(pays.lectureSeule).toBe(true);
    expect(PAYS_RESIDENCE).toBe('France');
    const erreurs = (reponses) => erreursEtape(coordonnees, reponses, AUJOURDHUI);
    expect(erreurs({ pays: 'France', codePostal: '6900' }).codePostal).toBe(
      'Code postal invalide : 5 chiffres attendus pour ce pays.',
    );
    expect(erreurs({ pays: 'France', codePostal: '69003' }).codePostal).toBeUndefined();
  });

  it('nationalité : un pays de la liste (US-04c)', () => {
    expect(erreursEtape(identite, { nationalite: 'France' }).nationalite).toBeUndefined();
    expect(erreursEtape(identite, { nationalite: 'Française' }).nationalite).toBe(MESSAGE_PAYS);
  });

  it('origine des fonds : au moins un choix', () => {
    expect(erreursEtape(declarations, { origineFonds: [] }).origineFonds).toBe(MESSAGE_OBLIGATOIRE);
    expect(erreursEtape(declarations, { origineFonds: ['Donation'] }).origineFonds).toBeUndefined();
  });

  it('résidence fiscale hors de France refusée : résidents en France uniquement', () => {
    const erreur = (residenceFiscale) =>
      erreursEtape(declarations, { residenceFiscale }).residenceFiscale;
    expect(erreur('France')).toBeUndefined();
    expect(erreur('Autre pays')).toBe(MESSAGE_RESIDENCE);
    expect(erreur('')).toBe(MESSAGE_OBLIGATOIRE);
    const noms = champsVisibles(declarations, { residenceFiscale: 'Autre pays' }).map((c) => c.nom);
    expect(noms).not.toContain('paysResidenceFiscale');
  });

  it('US Person refusée, même résidente en France', () => {
    const erreur = (usPerson) =>
      erreursEtape(declarations, { residenceFiscale: 'France', usPerson }).usPerson;
    expect(erreur('Non')).toBeUndefined();
    expect(erreur('Oui')).toBe(MESSAGE_US_PERSON);
    expect(erreur('')).toBe(MESSAGE_OBLIGATOIRE);
  });
});

describe('Réponses enregistrées et récapitulatif (US-04b)', () => {
  it('enregistre les champs affichés seulement, sans l’email', () => {
    const reponses = {
      nom: 'Martin',
      email: 'jean@exemple.fr',
      residenceFiscale: 'France',
      paysResidenceFiscale: 'Belgique',
      inconnu: 'x',
    };
    expect(reponsesAEnregistrer(reponses)).toEqual({ nom: 'Martin', residenceFiscale: 'France' });
  });

  it('réponses lisibles : date, choix multiples, champ vide', () => {
    const [date, texte] = [{ type: 'date' }, { type: 'texte' }];
    expect(reponseLisible(date, '1980-01-15')).toBe('15/01/1980');
    expect(reponseLisible(texte, 'Martin')).toBe('Martin');
    expect(reponseLisible(texte, ['Donation', 'Gains au jeu'])).toBe('Donation, Gains au jeu');
    expect(reponseLisible(texte, [])).toBe('Non renseigné');
    expect(reponseLisible(texte, '  ')).toBe('Non renseigné');
    expect(reponseLisible(texte, undefined)).toBe('Non renseigné');
  });
});

describe('AN-24 : nationalité = État souverain', () => {
  it.each(['Guyane française', 'Polynésie française', 'La Réunion', 'Porto Rico'])(
    '%s : refusée (territoire)',
    (nationalite) =>
      expect(erreursEtape(identite, { nationalite }, AUJOURDHUI).nationalite).toBe(MESSAGE_PAYS),
  );

  it('France et États-Unis : acceptées', () => {
    for (const nationalite of ['France', 'États-Unis']) {
      expect(erreursEtape(identite, { nationalite }, AUJOURDHUI).nationalite).toBeUndefined();
    }
  });
});

describe('Nationalité américaine : « US Person » forcément « Oui »', () => {
  const AMERICAIN = { nationalite: 'États-Unis', residenceFiscale: 'France' };

  it('nationalité américaine reconnue par le pays choisi', () => {
    expect(nationaliteAmericaine(AMERICAIN)).toBe(true);
    expect(nationaliteAmericaine({ nationalite: 'France' })).toBe(false);
    expect(nationaliteAmericaine({})).toBe(false);
  });

  it('« Non » bloque l’étape avec le message ; « Oui » : refus US Person habituel', () => {
    const erreur = (usPerson) => erreursEtape(declarations, { ...AMERICAIN, usPerson }).usPerson;
    expect(erreur('Non')).toBe(MESSAGE_NATIONALITE_US);
    expect(erreur('Oui')).toBe(MESSAGE_US_PERSON);
    // autre nationalité : « Non » accepté
    expect(
      erreursEtape(declarations, {
        nationalite: 'France',
        residenceFiscale: 'France',
        usPerson: 'Non',
      }).usPerson,
    ).toBeUndefined();
  });

  it('réponse « Oui » imposée à la reprise et quand la nationalité devient américaine', () => {
    expect(appliquerReponsesImposees({ nationalite: 'États-Unis', usPerson: 'Non' }).usPerson).toBe(
      'Oui',
    );
    expect(appliquerReponsesImposees({ nationalite: 'États-Unis' }).usPerson).toBe('Oui');
    const avant = { nationalite: 'France', usPerson: 'Non' };
    expect(appliquerReponsesImposees({ ...avant, nationalite: 'États-Unis' }, avant).usPerson).toBe(
      'Oui',
    );
  });

  it('nationalité qui n’est plus américaine : réponse effacée, à redonner', () => {
    const avant = { nationalite: 'États-Unis', usPerson: 'Oui' };
    const apres = appliquerReponsesImposees({ ...avant, nationalite: 'France' }, avant);
    expect(apres).not.toHaveProperty('usPerson');
    // sans lien avec la nationalité américaine : réponse gardée
    const francais = { nationalite: 'France', usPerson: 'Non' };
    expect(appliquerReponsesImposees({ ...francais, nom: 'Martin' }, francais).usPerson).toBe(
      'Non',
    );
  });
});

describe('AN-22 : noms en lettres, textes libres sans < ni >', () => {
  const tousLesChamps = { champs: ETAPES.flatMap((etape) => etape.champs) };
  const erreurs = (reponses) => erreursEtape(tousLesChamps, reponses, AUJOURDHUI);

  it('nom, prénom, nom de naissance : lettres, accents, espaces, tirets, apostrophes', () => {
    const valides = erreurs({
      nom: 'De La Fontaine-Ébrard',
      prenom: 'Marie-Hélène',
      nomNaissance: 'Skłodowska d’Arc O’Neil',
    });
    expect(valides.nom).toBeUndefined();
    expect(valides.prenom).toBeUndefined();
    expect(valides.nomNaissance).toBeUndefined();
    const refuses = erreurs({ nom: 'Test123', prenom: 'J0hn', nomNaissance: 'A.B' });
    expect(refuses.nom).toBe('Le nom ne peut contenir que des lettres.');
    expect(refuses.prenom).toBe('Le prénom ne peut contenir que des lettres.');
    expect(refuses.nomNaissance).toBe('Le nom de naissance ne peut contenir que des lettres.');
  });

  it('profession, lieu de naissance, adresse, ville : < et > refusés', () => {
    const refuses = erreurs({
      profession: '<script>alert(1)</script>',
      lieuNaissance: 'Lyon >',
      adresse: '12 rue <b>',
      ville: '<Lyon',
    });
    for (const nom of ['profession', 'lieuNaissance', 'adresse', 'ville']) {
      expect(refuses[nom]).toBe(MESSAGE_CHEVRONS);
    }
    expect(erreurs({ profession: 'Ingénieure R&D', lieuNaissance: 'Paris 15e' }).profession).toBe(
      undefined,
    );
  });

  it('valeur refusée saisie dans une autre étape : pas envoyée (le backend refuserait tout)', () => {
    const envoyees = reponsesAEnregistrer({
      nom: 'Test123',
      prenom: 'Claire',
      profession: '<b>',
      telephone: '06 12',
    });
    expect(envoyees).toEqual({ prenom: 'Claire' });
  });
});

describe('AN-23 : secteur selon la catégorie socio-professionnelle', () => {
  const situation = ETAPES.find((e) => e.id === 'situation');
  const secteur = situation.champs.find((c) => c.nom === 'secteur');
  const base = { situationFamiliale: 'Célibataire', profession: 'Aucune' };

  it('sans activité : « Sans objet » imposé, puis effacé si la catégorie change', () => {
    expect(secteur.options).toContain(SECTEUR_SANS_OBJET);
    const sansActivite = appliquerReponsesImposees({
      ...base,
      categorie: CATEGORIE_SANS_ACTIVITE,
      secteur: 'Informatique',
    });
    expect(sansActivite.secteur).toBe(SECTEUR_SANS_OBJET);
    expect(secteur.impose(sansActivite)).toEqual({
      valeur: SECTEUR_SANS_OBJET,
      message: expect.any(String),
    });
    expect(erreursEtape(situation, sansActivite)).toEqual({});
    const employe = appliquerReponsesImposees(
      { ...sansActivite, categorie: 'Employé' },
      sansActivite,
    );
    expect(employe.secteur).toBe('');
    expect(secteur.impose(employe)).toBeNull();
    // Autre changement : secteur choisi gardé
    const informatique = { ...employe, secteur: 'Informatique' };
    expect(
      appliquerReponsesImposees({ ...informatique, profession: 'X' }, informatique).secteur,
    ).toBe('Informatique');
  });

  it('retraité : secteur facultatif ; autre catégorie : obligatoire', () => {
    expect(erreursEtape(situation, { ...base, categorie: CATEGORIE_RETRAITE })).toEqual({});
    expect(erreursEtape(situation, { ...base, categorie: 'Employé' })).toEqual({
      secteur: MESSAGE_OBLIGATOIRE,
    });
  });
});
