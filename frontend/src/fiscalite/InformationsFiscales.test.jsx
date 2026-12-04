import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErreurApi } from '../auth.js';
import InformationsFiscales from './InformationsFiscales.jsx';

afterEach(cleanup);

const IDENTITE = () =>
  Promise.resolve({ nomComplet: 'Marie Curie', email: 'm@x.fr', profil: null });
const ENREGISTREES = {
  revenuNetImposable: 40000,
  situationFamiliale: 'seul',
  nombreEnfants: 0,
  parentIsole: false,
};
// US-07 : estimation du portefeuille sans revenu (aucun investissement actif)
const SANS_REVENU = {
  avecInformations: false,
  lignes: [],
  revenus: 0,
  impot: 0,
  net: 0,
  periode: { debut: '2026-12-01', fin: '2027-11-30' },
};

async function afficher(proprietes = {}) {
  const props = {
    lire: vi.fn().mockResolvedValue(null),
    enregistrer: vi.fn().mockImplementation((informations) => Promise.resolve(informations)),
    effacer: vi.fn().mockResolvedValue(null),
    estimer: vi.fn().mockResolvedValue(SANS_REVENU),
    seDeconnecter: vi.fn(),
    chargerIdentite: IDENTITE,
    ...proprietes,
  };
  await act(async () => {
    render(<InformationsFiscales {...props} />);
  });
  return props;
}

// Espaces de milliers (insécables) ramenés à des espaces simples
const texte = (element) => element.textContent.replace(/\s/g, ' ');
const revenu = () => screen.getByLabelText('Revenu net imposable du foyer');
const bouton = (nom) => screen.getByRole('button', { name: nom });
const enfants = () =>
  within(screen.getByRole('group', { name: 'Enfants à charge' })).getByText(/^\d+$/);
const erreurDe = (element) => document.getElementById(element.getAttribute('aria-describedby'));
// Bandeau : pastilles du résumé (informations enregistrées) et chiffre clé (parts)
const bandeau = () => screen.getByRole('heading', { level: 1 }).closest('header');
const pastilles = () =>
  within(bandeau())
    .queryAllByRole('listitem')
    .map((li) => texte(li));
const parts = () => {
  const libelle = within(bandeau()).queryByText('Parts de quotient familial');
  return libelle ? libelle.nextElementSibling.textContent : null;
};
// Estimation avec informations fiscales : foyer à 11 %, 30 % avec les revenus de SCPI
const AVEC_INFORMATIONS = {
  avecInformations: true,
  foyer: { parts: 1, tmi: 11, impotFoyer: 1903, tauxMoyen: 6.58 },
  avecScpi: { tmi: 30, tauxMoyen: 7, depassement: { plafond: 29579, montant: 401 } },
  lignes: [{ scpiId: 2 }],
  revenus: 1000,
  impotRevenuFrance: 60,
  impotRevenuEtranger: 134.56,
  prelevementsSociaux: 34.4,
  impot: 228.96,
  net: 771.04,
  periode: { debut: '2026-12-01', fin: '2027-11-30' },
};

function saisir(valeur) {
  fireEvent.change(revenu(), { target: { value: valeur } });
}

async function cliquer(nom) {
  await act(async () => {
    fireEvent.click(bouton(nom));
  });
}

describe('Mes informations fiscales (US-06, SCPI-255)', () => {
  it('titre de l’écran et entrée « Infos fiscales » du menu sélectionnée', async () => {
    await afficher();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Mes informations fiscales' }),
    ).toBeTruthy();
    const entree = screen.getByRole('link', { name: 'Infos fiscales' });
    expect(entree.getAttribute('aria-current')).toBe('page');
  });

  it('bandeau : sous-titre, plus de carte « Votre foyer fiscal »', async () => {
    await afficher();
    expect(within(bandeau()).getByText(/Elles servent uniquement à estimer l’impôt/)).toBeTruthy();
    expect(screen.queryByText('Votre foyer fiscal')).toBeNull();
    expect(screen.queryByRole('complementary')).toBeNull();
  });

  it('jamais renseignées : formulaire vide, « Non renseignées », pas de chiffre ni « Effacer »', async () => {
    await afficher();
    expect(revenu().value).toBe('');
    expect(bouton('Seul').getAttribute('aria-pressed')).toBe('false');
    expect(bouton('En couple').getAttribute('aria-pressed')).toBe('false');
    expect(enfants().textContent).toBe('0');
    expect(bouton('Un enfant de moins').disabled).toBe(true);
    expect(pastilles()).toEqual(['Non renseignées']);
    expect(parts()).toBeNull();
    expect(screen.queryByRole('button', { name: 'Effacer mes informations' })).toBeNull();
  });

  it('chargement en cours ou impossible : bandeau sans résumé', async () => {
    await afficher({ lire: () => new Promise(() => {}) });
    expect(pastilles()).toEqual([]);
    expect(parts()).toBeNull();
    cleanup();
    await afficher({ lire: vi.fn().mockRejectedValue(new Error('réseau')) });
    expect(pastilles()).toEqual([]);
    expect(screen.queryByRole('button', { name: 'Effacer mes informations' })).toBeNull();
  });

  it('bandeau : situation, enfants, parent isolé, TMI, taux moyen et parts enregistrés', async () => {
    await afficher({
      lire: vi.fn().mockResolvedValue({ ...ENREGISTREES, nombreEnfants: 1, parentIsole: true }),
      estimer: vi.fn().mockResolvedValue(AVEC_INFORMATIONS),
    });
    expect(pastilles()).toEqual([
      'Seul',
      '1 enfant à charge',
      'Parent isolé',
      'TMI 11 % → 30 %',
      'Taux moyen 7,00 %',
    ]);
    expect(parts()).toBe('2');
    // Effacer : le bouton contour du bandeau
    expect(
      within(bandeau()).getByRole('button', { name: 'Effacer mes informations' }),
    ).toBeTruthy();
  });

  it('bandeau : TMI sans changement de tranche, taux moyen du foyer sans revenus de SCPI', async () => {
    await afficher({
      lire: vi
        .fn()
        .mockResolvedValue({ ...ENREGISTREES, situationFamiliale: 'couple', nombreEnfants: 3 }),
      estimer: vi.fn().mockResolvedValue({
        ...AVEC_INFORMATIONS,
        foyer: { parts: 4, tmi: 11, impotFoyer: 500, tauxMoyen: 1.5 },
        avecScpi: null,
      }),
    });
    expect(pastilles()).toEqual([
      'En couple',
      '3 enfants à charge',
      'TMI 11 %',
      'Taux moyen 1,50 %',
    ]);
    expect(parts()).toBe('4');
  });

  it('bandeau : TMI et taux moyen retirés pendant le recalcul après « Enregistrer » (AN-48)', async () => {
    let terminer;
    const estimer = vi
      .fn()
      .mockResolvedValueOnce(AVEC_INFORMATIONS)
      .mockReturnValue(new Promise((resolve) => (terminer = resolve)));
    await afficher({ lire: vi.fn().mockResolvedValue(ENREGISTREES), estimer });
    expect(pastilles()).toEqual([
      'Seul',
      '0 enfant à charge',
      'TMI 11 % → 30 %',
      'Taux moyen 7,00 %',
    ]);
    await cliquer('En couple');
    await cliquer('Enregistrer');
    // Estimation de l'ancienne situation : plus affichée tant que le recalcul n'est pas fini
    expect(pastilles()).toEqual(['En couple', '0 enfant à charge']);
    await act(async () =>
      terminer({
        ...AVEC_INFORMATIONS,
        foyer: { parts: 2, tmi: 0, impotFoyer: 0, tauxMoyen: 0 },
        avecScpi: { tmi: 11, tauxMoyen: 1.2, depassement: null },
      }),
    );
    expect(pastilles()).toEqual([
      'En couple',
      '0 enfant à charge',
      'TMI 0 % → 11 %',
      'Taux moyen 1,20 %',
    ]);
  });

  it('bandeau : TMI et taux moyen retirés pendant le recalcul après « Effacer »', async () => {
    let terminer;
    const estimer = vi
      .fn()
      .mockResolvedValueOnce(AVEC_INFORMATIONS)
      .mockReturnValue(new Promise((resolve) => (terminer = resolve)));
    await afficher({ lire: vi.fn().mockResolvedValue(ENREGISTREES), estimer });
    expect(pastilles()).toContain('TMI 11 % → 30 %');
    await cliquer('Effacer mes informations');
    await cliquer('Effacer');
    expect(pastilles()).toEqual(['Non renseignées']);
    await act(async () => terminer(SANS_REVENU));
    expect(pastilles()).toEqual(['Non renseignées']);
  });

  it('enregistrer : 40 000 €, Seul, 0 enfant -> message de confirmation', async () => {
    const { enregistrer } = await afficher();
    saisir('40 000');
    await cliquer('Seul');
    await cliquer('Enregistrer');

    expect(enregistrer).toHaveBeenCalledWith(ENREGISTREES);
    expect(
      screen.getByText('Vos informations fiscales sont enregistrées.').getAttribute('role'),
    ).toBe('status');
    expect(bouton('Effacer mes informations')).toBeTruthy();
  });

  it('valeurs enregistrées ré-affichées en rouvrant l’écran', async () => {
    await afficher({
      lire: vi.fn().mockResolvedValue({
        revenuNetImposable: 90000,
        situationFamiliale: 'couple',
        nombreEnfants: 3,
      }),
    });
    expect(revenu().value.replace(/\s/g, ' ')).toBe('90 000');
    expect(bouton('En couple').getAttribute('aria-pressed')).toBe('true');
    expect(enfants().textContent).toBe('3');
    expect(bouton('Effacer mes informations')).toBeTruthy();
  });

  it('bandeau : valeurs enregistrées seulement, pas la saisie en cours (AN-48)', async () => {
    await afficher();
    saisir('90000');
    fireEvent.blur(revenu());
    expect(revenu().value.replace(/\s/g, ' ')).toBe('90 000');
    await cliquer('En couple');
    for (let i = 0; i < 3; i++) await cliquer('Un enfant de plus');
    expect(enfants().textContent).toBe('3');
    // Rien d'enregistré : le résumé reste vide
    expect(pastilles()).toEqual(['Non renseignées']);
    expect(parts()).toBeNull();

    await cliquer('Enregistrer');
    expect(pastilles()).toEqual(['En couple', '3 enfants à charge']);
    expect(parts()).toBe('4');

    // Nouvelle saisie non enregistrée : résumé inchangé
    await cliquer('Un enfant de moins');
    await cliquer('Seul');
    expect(enfants().textContent).toBe('2');
    expect(pastilles()).toEqual(['En couple', '3 enfants à charge']);
    expect(parts()).toBe('4');
  });

  it('effacer, ressaisir sans enregistrer : résumé vide (AN-48)', async () => {
    await afficher({ lire: vi.fn().mockResolvedValue(ENREGISTREES) });
    expect(pastilles()).toEqual(['Seul', '0 enfant à charge']);
    expect(parts()).toBe('1');
    await cliquer('Effacer mes informations');
    await cliquer('Effacer');
    expect(pastilles()).toEqual(['Non renseignées']);
    expect(parts()).toBeNull();

    saisir('55000');
    await cliquer('Seul');
    expect(pastilles()).toEqual(['Non renseignées']);
  });

  it('enregistrement en échec : le résumé garde les valeurs enregistrées (AN-48)', async () => {
    await afficher({
      lire: vi.fn().mockResolvedValue(ENREGISTREES),
      enregistrer: vi.fn().mockRejectedValue(new ErreurApi(503, 'Service indisponible.')),
    });
    saisir('70000');
    await cliquer('En couple');
    await cliquer('Enregistrer');
    expect(screen.getByRole('alert').textContent).toBe('Service indisponible.');
    expect(pastilles()).toEqual(['Seul', '0 enfant à charge']);
  });

  it('résumé alimenté par la réponse du backend, pas par la saisie (AN-48)', async () => {
    await afficher({
      enregistrer: vi.fn().mockResolvedValue({ ...ENREGISTREES, situationFamiliale: 'couple' }),
    });
    saisir('40000');
    await cliquer('Seul');
    await cliquer('Enregistrer');
    expect(pastilles()).toEqual(['En couple', '0 enfant à charge']);
    expect(parts()).toBe('2');
  });

  it('parent isolé : question posée seulement seul avec enfant, + 0,5 part (AN-34)', async () => {
    const question = () =>
      screen.queryByRole('group', { name: 'Vivez-vous seul(e) avec vos enfants ?' });
    const { enregistrer } = await afficher();
    saisir('30000');
    await cliquer('Seul');
    expect(question()).toBeNull();
    await cliquer('Un enfant de plus');
    expect(question()).toBeTruthy();

    // Réponse obligatoire quand la question est posée
    await cliquer('Enregistrer');
    expect(enregistrer).not.toHaveBeenCalled();
    expect(erreurDe(question()).textContent).toBe('Ce champ est obligatoire.');

    await cliquer('Oui');
    expect(bouton('Oui').getAttribute('aria-pressed')).toBe('true');
    await cliquer('Enregistrer');
    expect(enregistrer).toHaveBeenCalledWith({
      revenuNetImposable: 30000,
      situationFamiliale: 'seul',
      nombreEnfants: 1,
      parentIsole: true,
    });
    expect(pastilles()).toEqual(['Seul', '1 enfant à charge', 'Parent isolé']);
    expect(parts()).toBe('2');

    // En couple : question masquée, réponse oubliée
    await cliquer('En couple');
    expect(question()).toBeNull();
    await cliquer('Seul');
    expect(bouton('Oui').getAttribute('aria-pressed')).toBe('false');
  });

  it('parent isolé enregistré : ré-affiché en rouvrant l’écran (AN-34)', async () => {
    await afficher({
      lire: vi.fn().mockResolvedValue({ ...ENREGISTREES, nombreEnfants: 2, parentIsole: false }),
    });
    expect(bouton('Non').getAttribute('aria-pressed')).toBe('true');
    expect(pastilles()).toEqual(['Seul', '2 enfants à charge']);
    expect(parts()).toBe('2');
  });

  it('parent isolé sans réponse puis question masquée : erreur oubliée (AN-34)', async () => {
    const question = () =>
      screen.getByRole('group', { name: 'Vivez-vous seul(e) avec vos enfants ?' });
    await afficher();
    saisir('30000');
    await cliquer('Seul');
    await cliquer('Un enfant de plus');
    await cliquer('Enregistrer');
    expect(erreurDe(question()).textContent).toBe('Ce champ est obligatoire.');
    await cliquer('Un enfant de moins');
    await cliquer('Un enfant de plus');
    expect(erreurDe(question()).textContent).toBe('');
  });

  it('sans revenu : « Ce champ est obligatoire. » sous le revenu, rien enregistré', async () => {
    const { enregistrer } = await afficher();
    await cliquer('Seul');
    await cliquer('Enregistrer');

    expect(enregistrer).not.toHaveBeenCalled();
    expect(revenu().getAttribute('aria-invalid')).toBe('true');
    expect(erreurDe(revenu()).textContent).toBe('Ce champ est obligatoire.');

    // Quitter le champ ne retire pas l'erreur ; la corriger, si
    fireEvent.blur(revenu());
    expect(erreurDe(revenu()).textContent).toBe('Ce champ est obligatoire.');
    saisir('12');
    expect(erreurDe(revenu()).textContent).toBe('');
    expect(revenu().getAttribute('aria-invalid')).toBeNull();
  });

  it('sans situation familiale : message sous les deux choix', async () => {
    const { enregistrer } = await afficher();
    saisir('1');
    await cliquer('Enregistrer');
    expect(enregistrer).not.toHaveBeenCalled();
    const groupe = screen.getByRole('group', { name: 'Situation familiale' });
    expect(erreurDe(groupe).textContent).toBe('Ce champ est obligatoire.');
  });

  it('revenu invalide : message dédié', async () => {
    await afficher();
    saisir('12,5');
    await cliquer('Seul');
    await cliquer('Enregistrer');
    expect(erreurDe(revenu()).textContent).toBe('Saisissez un nombre entier positif ou nul.');
  });

  it('enregistrement refusé par le serveur : message affiché', async () => {
    await afficher({
      enregistrer: vi.fn().mockRejectedValue(new ErreurApi(503, 'Service indisponible.')),
    });
    saisir('1');
    await cliquer('Seul');
    await cliquer('Enregistrer');
    expect(screen.getByRole('alert').textContent).toBe('Service indisponible.');
  });

  it('effacer après confirmation : formulaire vide, bouton retiré', async () => {
    const { effacer } = await afficher({ lire: vi.fn().mockResolvedValue(ENREGISTREES) });
    await cliquer('Effacer mes informations');

    const fenetre = screen.getByRole('alertdialog', {
      name: 'Effacer vos informations fiscales ?',
    });
    expect(effacer).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(within(fenetre).getByRole('button', { name: 'Effacer' }));
    });

    expect(effacer).toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(revenu().value).toBe('');
    expect(bouton('Seul').getAttribute('aria-pressed')).toBe('false');
    expect(enfants().textContent).toBe('0');
    expect(screen.queryByRole('button', { name: 'Effacer mes informations' })).toBeNull();
    expect(screen.getByText('Vos informations fiscales sont effacées.').getAttribute('role')).toBe(
      'status',
    );
  });

  it('effacer puis « Annuler » : rien n’est supprimé', async () => {
    const { effacer } = await afficher({ lire: vi.fn().mockResolvedValue(ENREGISTREES) });
    await cliquer('Effacer mes informations');
    await cliquer('Annuler');
    expect(effacer).not.toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(revenu().value.replace(/\s/g, ' ')).toBe('40 000');
  });

  it('effacement en échec : message affiché, valeurs gardées', async () => {
    await afficher({
      lire: vi.fn().mockResolvedValue(ENREGISTREES),
      effacer: vi.fn().mockRejectedValue(new ErreurApi(503, 'Service indisponible.')),
    });
    await cliquer('Effacer mes informations');
    await cliquer('Effacer');
    expect(screen.getByRole('alert').textContent).toBe('Service indisponible.');
    expect(revenu().value.replace(/\s/g, ' ')).toBe('40 000');
  });

  it('chargement impossible : message, pas de formulaire', async () => {
    await afficher({ lire: vi.fn().mockRejectedValue(new Error('réseau')) });
    expect(screen.getByRole('alert').textContent).toContain('n’ont pas pu être chargées');
    expect(screen.queryByRole('form')).toBeNull();
  });
});

describe('Mes informations fiscales : bloc d’estimation (US-07, SCPI-256)', () => {
  const bloc = () =>
    screen.getByRole('region', { name: 'Estimation fiscale de mes revenus de SCPI' });

  it('calculée à l’ouverture', async () => {
    const { estimer } = await afficher();
    expect(estimer).toHaveBeenCalledTimes(1);
    expect(within(bloc()).getByText(/Aucun investissement actif/)).toBeTruthy();
  });

  it('recalculée après « Enregistrer » et après « Effacer »', async () => {
    const { estimer } = await afficher();
    saisir('40000');
    await cliquer('Seul');
    await cliquer('Enregistrer');
    expect(estimer).toHaveBeenCalledTimes(2);

    await cliquer('Effacer mes informations');
    await cliquer('Effacer');
    expect(estimer).toHaveBeenCalledTimes(3);
  });

  it('pas recalculée pendant la saisie ni si l’enregistrement échoue', async () => {
    const { estimer } = await afficher({
      enregistrer: vi.fn().mockRejectedValue(new ErreurApi(503, 'Service indisponible.')),
    });
    saisir('40000');
    await cliquer('Seul');
    await cliquer('Enregistrer');
    expect(estimer).toHaveBeenCalledTimes(1);
  });

  it('calcul impossible : message dans le bloc, formulaire toujours utilisable', async () => {
    await afficher({ estimer: vi.fn().mockRejectedValue(new Error('réseau')) });
    expect(within(bloc()).getByRole('alert').textContent).toContain('n’a pas pu être calculée');
    expect(revenu().disabled).toBe(false);
  });

  it('seule la dernière demande est affichée', async () => {
    let terminerPremiere;
    const estimer = vi
      .fn()
      .mockReturnValueOnce(new Promise((resolve) => (terminerPremiere = resolve)))
      .mockResolvedValue({ ...SANS_REVENU });
    await afficher({ estimer });
    saisir('40000');
    await cliquer('Seul');
    await cliquer('Enregistrer');
    await act(async () => terminerPremiere({ ...SANS_REVENU, lignes: null }));
    // La première réponse (arrivée après la seconde) est ignorée : pas d'erreur d'affichage
    expect(within(bloc()).getByText(/Aucun investissement actif/)).toBeTruthy();
  });
});
