import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import FormulaireKyc, {
  MESSAGE_A_COMPLETER,
  MESSAGE_ENREGISTREMENT,
  MESSAGE_VALIDATION,
} from './FormulaireKyc.jsx';
import { MESSAGE_NATIONALITE_US, MESSAGE_RESIDENCE, MESSAGE_US_PERSON } from './etapes.js';
import { MESSAGE_PIECE_MANQUANTE } from './pieces.js';

afterEach(cleanup);

const AUJOURDHUI = new Date(2026, 10, 4);

function afficher(props = {}) {
  const enregistrer = props.enregistrer ?? vi.fn().mockResolvedValue({});
  const valider = props.valider ?? vi.fn().mockResolvedValue({});
  const apresValidation = vi.fn();
  render(
    <FormulaireKyc
      email="jean@exemple.fr"
      aujourdhui={AUJOURDHUI}
      {...props}
      enregistrer={enregistrer}
      valider={valider}
      apresValidation={apresValidation}
    />,
  );
  return { enregistrer, valider, apresValidation };
}

const saisir = (libelle, valeur) =>
  fireEvent.change(screen.getByLabelText(libelle), { target: { value: valeur } });
const cocher = (libelle) => fireEvent.click(screen.getByLabelText(libelle));
const cliquer = async (nom) => {
  await act(async () => fireEvent.click(screen.getByRole('button', { name: nom })));
};
const titreEtape = () => screen.getByRole('heading', { level: 2 }).textContent;
const progression = () => Number(screen.getByRole('progressbar').getAttribute('aria-valuenow'));
const choisir = (nom, valeur) =>
  fireEvent.click(document.querySelector(`input[name="${nom}"][value="${valeur}"]`));

const IDENTITE = {
  civilite: 'Madame',
  nom: 'Martin',
  prenom: 'Claire',
  dateNaissance: '1980-01-15',
  lieuNaissance: 'Lyon, France',
  nationalite: 'France',
};
const COMPLET = {
  ...IDENTITE,
  adresse: '12 rue des Lilas',
  codePostal: '69003',
  ville: 'Lyon',
  pays: 'France',
  telephone: '06 12 34 56 78',
  situationFamiliale: 'Marié(e)',
  profession: 'Ingénieure',
  categorie: 'Cadre, profession intellectuelle supérieure',
  secteur: 'Industrie',
  origineFonds: ['Épargne issue de mes revenus', 'Donation'],
  ppe: 'Non',
  residenceFiscale: 'France',
  usPerson: 'Non',
};

const piece = (type, nomFichier) => ({
  type,
  nomFichier,
  format: 'application/pdf',
  taille: 1000,
  statut: 'deposee',
  deposeLe: '2026-11-05T10:00:00.000Z',
});
// Pièces obligatoires pour COMPLET (France, non PPE, donation déclarée)
const PIECES = [
  piece('identite', 'cni.pdf'),
  piece('domicile', 'facture.pdf'),
  piece('rib', 'rib.pdf'),
  piece('origine_fonds', 'donation.pdf'),
];

function remplirIdentite() {
  cocher('Madame');
  saisir('Nom', 'Martin');
  saisir('Prénom', 'Claire');
  saisir('Date de naissance', '15/01/1980');
  saisir('Lieu de naissance', 'Lyon, France');
  saisir('Nationalité', 'fran');
  fireEvent.click(screen.getByRole('option', { name: 'France' }));
}

describe('Formulaire KYC en 4 étapes (US-04a)', () => {
  it('commence à l’étape 1 « Identité », barre de progression à 1/5', () => {
    afficher();
    expect(titreEtape()).toBe('Identité');
    expect(screen.getByText('Étape 1/5')).toBeDefined();
    expect(progression()).toBe(1);
    expect(screen.queryByRole('button', { name: 'Précédent' })).toBeNull();
  });

  it('scénario 2 : étape remplie, « Suivant » affiche l’étape suivante et la barre avance', async () => {
    afficher();
    remplirIdentite();
    await cliquer('Suivant');
    expect(titreEtape()).toBe('Coordonnées');
    expect(screen.getByText('Étape 2/5')).toBeDefined();
    expect(progression()).toBe(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('scénario 3 : champ obligatoire manquant signalé en rouge avec un message, on reste sur l’étape', async () => {
    const { enregistrer } = afficher();
    remplirIdentite();
    saisir('Prénom', '');
    await cliquer('Suivant');
    expect(titreEtape()).toBe('Identité');
    expect(progression()).toBe(1);
    expect(enregistrer).not.toHaveBeenCalled();
    const prenom = screen.getByLabelText('Prénom');
    expect(prenom.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById('kyc-prenom-erreur').textContent).toBe(
      'Ce champ est obligatoire.',
    );
    expect(screen.getByRole('alert').textContent).toContain('Un champ est à compléter');
    expect(document.activeElement).toBe(prenom);
    // le message disparaît dès que le champ est corrigé
    saisir('Prénom', 'Claire');
    expect(document.getElementById('kyc-prenom-erreur')).toBeNull();
    expect(screen.getByLabelText('Prénom').getAttribute('aria-invalid')).toBeNull();
  });

  it('scénario 3 : choix non fait (civilité) signalé, autres erreurs comptées', async () => {
    afficher();
    await cliquer('Suivant');
    expect(document.getElementById('kyc-civilite-erreur').textContent).toBe(
      'Ce champ est obligatoire.',
    );
    expect(screen.getByLabelText('Madame').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('alert').textContent).toContain('6 champs sont à compléter');
    // nom de naissance facultatif : jamais signalé
    expect(document.getElementById('kyc-nomNaissance-erreur')).toBeNull();
  });

  it('refuse un utilisateur mineur', async () => {
    afficher();
    remplirIdentite();
    saisir('Date de naissance', '01/05/2010');
    await cliquer('Suivant');
    expect(titreEtape()).toBe('Identité');
    expect(document.getElementById('kyc-dateNaissance-erreur').textContent).toBe(
      'Vous devez être majeur pour ouvrir un compte.',
    );
  });

  it('étape 2 : email du compte prérempli et non modifiable', async () => {
    afficher();
    remplirIdentite();
    await cliquer('Suivant');
    const email = screen.getByLabelText('Adresse e-mail');
    expect(email.value).toBe('jean@exemple.fr');
    expect(email.readOnly).toBe(true);
  });

  it('scénario 4 : « Précédent » revient à l’étape précédente avec les réponses conservées', async () => {
    afficher();
    remplirIdentite();
    await cliquer('Suivant');
    saisir('Ville', 'Lyon');
    await cliquer('Précédent');
    expect(titreEtape()).toBe('Identité');
    expect(progression()).toBe(1);
    expect(screen.getByLabelText('Nom').value).toBe('Martin');
    expect(screen.getByLabelText('Madame').checked).toBe(true);
    expect(screen.getByLabelText('Date de naissance').value).toBe('15/01/1980');
    await cliquer('Suivant');
    expect(screen.getByLabelText('Ville').value).toBe('Lyon');
  });

  it('étape 4 : résidence fiscale hors de France refusée, on reste sur l’étape', async () => {
    const { enregistrer } = afficher({ etapeInitiale: 4, reponsesInitiales: COMPLET });
    expect(titreEtape()).toBe('Déclarations réglementaires');
    cocher('Autre pays');
    expect(screen.queryByLabelText('Pays de résidence fiscale')).toBeNull();
    await cliquer('Suivant');
    expect(titreEtape()).toBe('Déclarations réglementaires');
    expect(enregistrer).not.toHaveBeenCalled();
    expect(document.getElementById('kyc-residenceFiscale-erreur').textContent).toBe(
      MESSAGE_RESIDENCE,
    );
    // résidence fiscale en France : le message disparaît
    cocher('France');
    expect(document.getElementById('kyc-residenceFiscale-erreur')).toBeNull();
    // choix multiple : cocher puis décocher
    cocher('Gains au jeu');
    cocher('Gains au jeu');
    expect(screen.getByLabelText('Gains au jeu').checked).toBe(false);
  });

  it('étape 4 : US Person refusée même résidente en France, on reste sur l’étape', async () => {
    const { enregistrer } = afficher({ etapeInitiale: 4, reponsesInitiales: COMPLET });
    choisir('usPerson', 'Oui');
    await cliquer('Suivant');
    expect(titreEtape()).toBe('Déclarations réglementaires');
    expect(enregistrer).not.toHaveBeenCalled();
    expect(document.getElementById('kyc-usPerson-erreur').textContent).toBe(MESSAGE_US_PERSON);
    // « Non » : le message disparaît
    choisir('usPerson', 'Non');
    expect(document.getElementById('kyc-usPerson-erreur')).toBeNull();
  });
});

describe('Enregistrement à chaque étape (US-04b)', () => {
  it('« Suivant » enregistre l’étape atteinte et les réponses, sans l’email', async () => {
    const { enregistrer } = afficher();
    remplirIdentite();
    await cliquer('Suivant');
    expect(enregistrer).toHaveBeenCalledWith(2, { ...IDENTITE, pays: 'France' });
  });

  it('scénario 1 : reprise à l’étape atteinte avec les réponses déjà saisies', () => {
    afficher({ etapeInitiale: 3, reponsesInitiales: IDENTITE });
    expect(titreEtape()).toBe('Situation personnelle et professionnelle');
    expect(screen.getByText('Étape 3/5')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Précédent' }));
    fireEvent.click(screen.getByRole('button', { name: 'Précédent' }));
    expect(screen.getByLabelText('Nom').value).toBe('Martin');
  });

  it('échec de l’enregistrement : message, on reste sur l’étape avec ses saisies', async () => {
    afficher({ enregistrer: vi.fn().mockRejectedValue(new Error('panne')) });
    remplirIdentite();
    await cliquer('Suivant');
    expect(titreEtape()).toBe('Identité');
    expect(screen.getByRole('alert').textContent).toBe(MESSAGE_ENREGISTREMENT);
    expect(screen.getByLabelText('Nom').value).toBe('Martin');
    expect(screen.getByRole('button', { name: 'Suivant' }).disabled).toBe(false);
  });

  it('ancien pays de résidence fiscale : jamais enregistré', async () => {
    const { enregistrer } = afficher({
      etapeInitiale: 4,
      reponsesInitiales: {
        ...COMPLET,
        residenceFiscale: 'Autre pays',
        paysResidenceFiscale: 'Belgique',
      },
    });
    choisir('residenceFiscale', 'France');
    await cliquer('Suivant');
    expect(enregistrer.mock.calls[0][0]).toBe(5);
    expect(enregistrer.mock.calls[0][1]).not.toHaveProperty('paysResidenceFiscale');
  });
});

describe('Récapitulatif et validation (US-04b, scénario 3)', () => {
  it('après l’étape 5 : récapitulatif des 5 étapes avec les réponses et les pièces', async () => {
    afficher({ etapeInitiale: 5, reponsesInitiales: COMPLET, piecesInitiales: PIECES });
    await cliquer('Suivant');
    expect(titreEtape()).toBe('Récapitulatif');
    expect(screen.getByText('Récapitulatif', { selector: 'p' })).toBeDefined();
    expect(progression()).toBe(5);
    const etapes = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(etapes).toEqual([
      '1. Identité',
      '2. Coordonnées',
      '3. Situation personnelle et professionnelle',
      '4. Déclarations réglementaires',
      '5. Pièces justificatives',
    ]);
    const texte = document.body.textContent;
    expect(texte).toContain('donation.pdf');
    expect(texte).toContain('Non fourni'); // verso de la carte, facultatif
    expect(texte).toContain('15/01/1980');
    expect(texte).toContain('Épargne issue de mes revenus, Donation');
    expect(texte).toContain('jean@exemple.fr');
    expect(texte).toContain('Non renseigné'); // nom de naissance facultatif
  });

  it('« Modifier » ramène à l’étape choisie avec les réponses', async () => {
    afficher({ etapeInitiale: 6, reponsesInitiales: COMPLET });
    await cliquer('Modifier l’étape Coordonnées');
    expect(titreEtape()).toBe('Coordonnées');
    expect(screen.getByLabelText('Ville').value).toBe('Lyon');
  });

  it('AN-26 : « Modifier » puis « Enregistrer et revenir au récapitulatif » : retour direct', async () => {
    const { enregistrer } = afficher({
      etapeInitiale: 6,
      reponsesInitiales: COMPLET,
      piecesInitiales: PIECES,
    });
    await cliquer('Modifier l’étape Identité');
    expect(titreEtape()).toBe('Identité');
    expect(screen.queryByRole('button', { name: 'Suivant' })).toBeNull();
    saisir('Prénom', 'Claire-Marie');
    await cliquer('Enregistrer et revenir au récapitulatif');
    expect(titreEtape()).toBe('Récapitulatif');
    expect(document.body.textContent).toContain('Claire-Marie');
    // étape atteinte enregistrée : le récapitulatif (6), pas l'étape suivante
    expect(enregistrer).toHaveBeenCalledWith(
      6,
      expect.objectContaining({ prenom: 'Claire-Marie' }),
    );
  });

  it('AN-26 : en modification, l’étape est contrôlée avant le retour au récapitulatif', async () => {
    const { enregistrer } = afficher({
      etapeInitiale: 6,
      reponsesInitiales: COMPLET,
      piecesInitiales: PIECES,
    });
    await cliquer('Modifier l’étape Coordonnées');
    saisir('Ville', '');
    await cliquer('Enregistrer et revenir au récapitulatif');
    expect(titreEtape()).toBe('Coordonnées');
    expect(screen.getByText('Ce champ est obligatoire.')).toBeDefined();
    expect(enregistrer).not.toHaveBeenCalled();
  });

  it('AN-26 : modification qui rend les pièces incomplètes (titre de séjour) : étape des pièces', async () => {
    const { enregistrer } = afficher({
      etapeInitiale: 6,
      reponsesInitiales: COMPLET,
      piecesInitiales: PIECES,
    });
    await cliquer('Modifier l’étape Identité');
    saisir('Nationalité', 'Maroc');
    fireEvent.click(screen.getByRole('option', { name: 'Maroc' }));
    await cliquer('Enregistrer et revenir au récapitulatif');
    expect(titreEtape()).toBe('Pièces justificatives');
    expect(screen.getByRole('status').textContent).toBe(MESSAGE_A_COMPLETER);
    expect(screen.getByText(MESSAGE_PIECE_MANQUANTE)).toBeDefined(); // titre de séjour
    expect(enregistrer).toHaveBeenCalledWith(5, expect.objectContaining({ nationalite: 'Maroc' }));
    // toujours en modification : une fois la pièce déposée, retour au récapitulatif
    expect(
      screen.getByRole('button', { name: 'Enregistrer et revenir au récapitulatif' }),
    ).toBeDefined();
  });

  it('AN-26 : hors modification, parcours normal avec « Suivant »', async () => {
    afficher({ etapeInitiale: 6, reponsesInitiales: COMPLET, piecesInitiales: PIECES });
    await cliquer('Modifier l’étape Identité');
    await cliquer('Enregistrer et revenir au récapitulatif');
    await cliquer('Précédent');
    expect(titreEtape()).toBe('Pièces justificatives');
    expect(screen.getByRole('button', { name: 'Suivant' })).toBeDefined();
  });

  it('« Précédent » ramène à l’étape 5, avec les pièces déposées', async () => {
    afficher({ etapeInitiale: 6, reponsesInitiales: COMPLET, piecesInitiales: PIECES });
    await cliquer('Précédent');
    expect(titreEtape()).toBe('Pièces justificatives');
    expect(screen.getByText('rib.pdf')).toBeDefined();
  });

  it('« Valider » : KYC validé, puis direction l’écran suivant', async () => {
    const { valider, apresValidation } = afficher({
      etapeInitiale: 6,
      reponsesInitiales: COMPLET,
    });
    await cliquer('Valider');
    expect(valider).toHaveBeenCalledOnce();
    expect(apresValidation).toHaveBeenCalledOnce();
  });

  it('échec de la validation : message, on reste sur le récapitulatif', async () => {
    const { apresValidation } = afficher({
      etapeInitiale: 6,
      reponsesInitiales: COMPLET,
      valider: vi.fn().mockRejectedValue(new Error('panne')),
    });
    await cliquer('Valider');
    expect(screen.getByRole('alert').textContent).toBe(MESSAGE_VALIDATION);
    expect(titreEtape()).toBe('Récapitulatif');
    expect(apresValidation).not.toHaveBeenCalled();
  });

  it('validation refusée par le backend (incomplet) : son message', async () => {
    const refus = Object.assign(new Error('Le formulaire KYC est incomplet'), { status: 400 });
    afficher({
      etapeInitiale: 6,
      reponsesInitiales: COMPLET,
      valider: vi.fn().mockRejectedValue(refus),
    });
    await cliquer('Valider');
    expect(screen.getByRole('alert').textContent).toBe('Le formulaire KYC est incomplet');
  });
});

describe('Coordonnées : pays, adresse avec suggestions, code postal et téléphone', () => {
  const LILAS = {
    libelle: '12 Rue des Lilas 69008 Lyon',
    adresse: '12 Rue des Lilas',
    codePostal: '69008',
    ville: 'Lyon',
  };

  it('pays en premier, toujours France et non modifiable (résidents en France)', () => {
    afficher({ etapeInitiale: 2, reponsesInitiales: { ...IDENTITE, pays: 'Belgique' } });
    const champs = [...document.querySelectorAll('.kyc__champs label')].map((l) => l.textContent);
    expect(champs[0]).toBe('Pays');
    const pays = screen.getByLabelText('Pays');
    expect(pays.value).toBe('France');
    expect(pays.readOnly).toBe(true);
  });

  it('France : une suggestion d’adresse remplit adresse, code postal et ville', async () => {
    const chercherAdresses = vi.fn().mockResolvedValue([LILAS]);
    afficher({ etapeInitiale: 2, reponsesInitiales: IDENTITE, chercherAdresses });
    saisir('Adresse postale', '12 rue des li');
    await act(async () => {
      await new Promise((fin) => setTimeout(fin, 300));
    });
    expect(chercherAdresses).toHaveBeenCalledWith('12 rue des li');
    fireEvent.click(screen.getByRole('option', { name: LILAS.libelle }));
    expect(screen.getByLabelText('Adresse postale').value).toBe('12 Rue des Lilas');
    expect(screen.getByLabelText('Code postal').value).toBe('69008');
    expect(screen.getByLabelText('Ville').value).toBe('Lyon');
  });

  const attendreSuggestions = () =>
    act(async () => {
      await new Promise((fin) => setTimeout(fin, 300));
    });
  const GARE = {
    libelle: 'Rue de la Gare 95360 Montmagny',
    adresse: 'Rue de la Gare',
    codePostal: '95360',
    ville: 'Montmagny',
  };

  it('AN-27 : voie proposée sans numéro, numéro tapé gardé et enregistré', async () => {
    const chercherAdresses = vi.fn().mockResolvedValue([GARE]);
    const { enregistrer } = afficher({
      etapeInitiale: 2,
      reponsesInitiales: IDENTITE,
      chercherAdresses,
    });
    saisir('Adresse postale', '1 place de la Gare Montmagny');
    await attendreSuggestions();
    fireEvent.click(screen.getByRole('option', { name: GARE.libelle }));
    expect(screen.getByLabelText('Adresse postale').value).toBe('1 Rue de la Gare');
    saisir('Téléphone', '06 12 34 56 78');
    await cliquer('Suivant');
    expect(enregistrer).toHaveBeenCalledWith(3, {
      ...IDENTITE,
      pays: 'France',
      adresse: '1 Rue de la Gare',
      codePostal: '95360',
      ville: 'Montmagny',
      telephone: '+33612345678',
      indicatif: 'France',
    });
  });

  it('AN-27 : voie proposée sans numéro et aucun numéro tapé : numéro demandé', async () => {
    const chercherAdresses = vi.fn().mockResolvedValue([GARE]);
    const { enregistrer } = afficher({
      etapeInitiale: 2,
      reponsesInitiales: IDENTITE,
      chercherAdresses,
    });
    saisir('Adresse postale', 'rue de la gare montmagny');
    await attendreSuggestions();
    fireEvent.click(screen.getByRole('option', { name: GARE.libelle }));
    saisir('Téléphone', '06 12 34 56 78');
    await cliquer('Suivant');
    expect(enregistrer).not.toHaveBeenCalled();
    expect(document.getElementById('kyc-adresse-erreur').textContent).toBe(
      'Indiquez le numéro de la voie',
    );
    saisir('Adresse postale', '7 Rue de la Gare');
    await attendreSuggestions();
    await cliquer('Suivant');
    expect(enregistrer).toHaveBeenCalledWith(
      3,
      expect.objectContaining({ adresse: '7 Rue de la Gare' }),
    );
    expect(enregistrer.mock.calls[0][1]).not.toHaveProperty('voieAdresseSansNumero');
  });

  it('service des adresses en panne : adresse tapée acceptée telle quelle, « Suivant » libre', async () => {
    const chercherAdresses = vi.fn().mockRejectedValue(new Error('délai dépassé'));
    const { enregistrer } = afficher({
      etapeInitiale: 2,
      reponsesInitiales: IDENTITE,
      chercherAdresses,
    });
    saisir('Adresse postale', 'Lieu-dit Le Bourg');
    await attendreSuggestions();
    expect(chercherAdresses).toHaveBeenCalled();
    expect(screen.queryByRole('option')).toBeNull();
    saisir('Code postal', '23000');
    saisir('Ville', 'Guéret');
    saisir('Téléphone', '06 12 34 56 78');
    await cliquer('Suivant');
    expect(enregistrer).toHaveBeenCalledWith(
      3,
      expect.objectContaining({ adresse: 'Lieu-dit Le Bourg', codePostal: '23000' }),
    );
  });

  it('code postal : chiffres seuls (France)', () => {
    afficher({ etapeInitiale: 2, reponsesInitiales: IDENTITE });
    saisir('Code postal', '69a0035');
    expect(screen.getByLabelText('Code postal').value).toBe('69003');
    expect(screen.getByLabelText('Code postal').getAttribute('inputmode')).toBe('numeric');
  });

  it('téléphone : indicatif +33 non modifiable, chiffres seuls', async () => {
    const { enregistrer } = afficher({ etapeInitiale: 2, reponsesInitiales: IDENTITE });
    const indicatif = screen.getByLabelText('Indicatif du téléphone');
    expect(indicatif.value).toBe('+33');
    expect(indicatif.readOnly).toBe(true);
    expect(screen.queryByRole('combobox', { name: /indicatif/i })).toBeNull();
    saisir('Téléphone', '06.12.34.ab56.78');
    expect(screen.getByLabelText('Téléphone').value).toBe('0612345678');
    saisir('Adresse postale', '12 rue des Lilas');
    saisir('Code postal', '69003');
    saisir('Ville', 'Lyon');
    // fixe belge à 8 chiffres : refusé (un numéro français a 9 chiffres après le 0)
    saisir('Téléphone', '02 123 45 67');
    await cliquer('Suivant');
    expect(document.getElementById('kyc-telephone-erreur').textContent).toContain(
      'Numéro de téléphone invalide',
    );
    saisir('Téléphone', '06 12 34 56 78');
    await cliquer('Suivant');
    expect(enregistrer).toHaveBeenCalledWith(3, {
      ...IDENTITE,
      pays: 'France',
      adresse: '12 rue des Lilas',
      codePostal: '69003',
      ville: 'Lyon',
      telephone: '+33612345678', // E.164 (AN-25)
      indicatif: 'France',
    });
  });

  it('AN-25 : numéro enregistré en E.164 remis au format national dans la zone de saisie', async () => {
    const { enregistrer } = afficher({
      etapeInitiale: 2,
      reponsesInitiales: {
        ...IDENTITE,
        adresse: '12 rue des Lilas',
        codePostal: '69003',
        ville: 'Lyon',
        telephone: '+33612345678',
      },
    });
    expect(screen.getByLabelText('Téléphone').value).toBe('06 12 34 56 78');
    await cliquer('Suivant');
    expect(enregistrer).toHaveBeenCalledWith(
      3,
      expect.objectContaining({ telephone: '+33612345678' }),
    );
  });

  it('AN-25 : récapitulatif « +33 6 12 34 56 78 », quelle que soit la forme enregistrée', () => {
    afficher({
      etapeInitiale: 6,
      reponsesInitiales: { ...COMPLET, telephone: '+33 0612345678' },
      piecesInitiales: PIECES,
    });
    expect(screen.getByText('+33 6 12 34 56 78')).toBeDefined();
  });
});

describe('AN-22, AN-23 : formats et secteur d’activité', () => {
  it('AN-22 : nom avec chiffres refusé', async () => {
    const { enregistrer } = afficher({ reponsesInitiales: { ...IDENTITE, nom: 'Test123' } });
    await cliquer('Suivant');
    expect(enregistrer).not.toHaveBeenCalled();
    expect(document.getElementById('kyc-nom-erreur').textContent).toBe(
      'Le nom ne peut contenir que des lettres.',
    );
  });

  it('AN-22 : profession avec < > refusée', async () => {
    const { enregistrer } = afficher({ etapeInitiale: 3, reponsesInitiales: COMPLET });
    saisir('Profession', '<script>alert(1)</script>');
    await cliquer('Suivant');
    expect(enregistrer).not.toHaveBeenCalled();
    expect(document.getElementById('kyc-profession-erreur').textContent).toBe(
      'Ce champ ne peut pas contenir les caractères < et >.',
    );
  });

  it('AN-23 : sans activité -> secteur « Sans objet » grisé ; retraité -> secteur facultatif', async () => {
    const { enregistrer } = afficher({ etapeInitiale: 3, reponsesInitiales: COMPLET });
    const secteur = () => screen.getByLabelText('Secteur d’activité');
    saisir('Catégorie socio-professionnelle', 'Sans activité professionnelle');
    expect(secteur().value).toBe('Sans objet (sans activité)');
    expect(secteur().disabled).toBe(true);
    saisir('Catégorie socio-professionnelle', 'Retraité');
    expect(secteur().value).toBe('');
    expect(secteur().disabled).toBe(false);
    await cliquer('Suivant');
    expect(enregistrer).toHaveBeenCalledWith(
      4,
      expect.objectContaining({ categorie: 'Retraité', secteur: '' }),
    );
  });
});

describe('Nationalité américaine : « US Person » imposé à « Oui »', () => {
  const radio = (valeur) => document.querySelector(`input[name="usPerson"][value="${valeur}"]`);

  it('étape 4 : « Oui » coché, « Non » grisé, message rouge sous la question', async () => {
    const { enregistrer } = afficher({
      etapeInitiale: 4,
      reponsesInitiales: { ...COMPLET, nationalite: 'États-Unis', usPerson: 'Non' },
    });
    expect(radio('Oui').checked).toBe(true);
    expect(radio('Oui').disabled).toBe(false);
    expect(radio('Non').disabled).toBe(true);
    expect(radio('Non').checked).toBe(false);
    expect(document.getElementById('kyc-usPerson-impose').textContent).toBe(MESSAGE_NATIONALITE_US);
    // « Oui » : refus habituel des US Persons, l'étape n'est pas envoyée
    await cliquer('Suivant');
    expect(enregistrer).not.toHaveBeenCalled();
    expect(document.getElementById('kyc-usPerson-erreur').textContent).toBe(MESSAGE_US_PERSON);
  });

  it('autre nationalité : les deux réponses possibles, pas de message', () => {
    afficher({ etapeInitiale: 4, reponsesInitiales: COMPLET });
    expect(radio('Non').disabled).toBe(false);
    expect(radio('Non').checked).toBe(true);
    expect(document.getElementById('kyc-usPerson-impose')).toBeNull();
  });

  it('nationalité changée à l’étape 1 : réponse recalculée et enregistrée', async () => {
    const { enregistrer } = afficher({ etapeInitiale: 1, reponsesInitiales: COMPLET });
    saisir('Nationalité', 'etats-u');
    fireEvent.click(screen.getByRole('option', { name: 'États-Unis' }));
    await cliquer('Suivant');
    expect(enregistrer.mock.calls[0][1]).toMatchObject({
      nationalite: 'États-Unis',
      usPerson: 'Oui',
    });
  });
});

describe('rectificatifs KYC : code postal', () => {
  const COORDONNEES = {
    ...IDENTITE,
    adresse: '12 rue des Lilas',
    ville: 'Paris',
    telephone: '06 12 34 56 78',
  };

  it('00000 refusé même sans service des communes', async () => {
    const { enregistrer } = afficher({
      etapeInitiale: 2,
      reponsesInitiales: { ...COORDONNEES, codePostal: '00000' },
    });
    await cliquer('Suivant');
    expect(enregistrer).not.toHaveBeenCalled();
    expect(document.getElementById('kyc-codePostal-erreur').textContent).toContain(
      'Code postal invalide : il ne correspond à aucun département français.',
    );
  });

  it('code postal sans commune refusé ; corrigé : enregistré, sans la réponse de l’écran', async () => {
    const chercherCommunes = vi.fn(async (code) => (code === '75999' ? [] : ['Paris']));
    let props;
    await act(async () => {
      props = afficher({
        etapeInitiale: 2,
        reponsesInitiales: { ...COORDONNEES, codePostal: '75999' },
        chercherCommunes,
      });
    });
    await cliquer('Suivant');
    expect(props.enregistrer).not.toHaveBeenCalled();
    expect(document.getElementById('kyc-codePostal-erreur').textContent).toContain(
      'Code postal inconnu : aucune commune ne correspond à ce code postal.',
    );
    await act(async () => {
      saisir('Code postal', '75001');
    });
    await cliquer('Suivant');
    expect(props.enregistrer).toHaveBeenCalledWith(
      3,
      expect.objectContaining({ codePostal: '75001', ville: 'Paris' }),
    );
    expect(props.enregistrer.mock.calls[0][1]).not.toHaveProperty('codePostalInconnu');
  });
});
