import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErreurApi } from '../auth.js';
import { photoScpi } from '../catalogue/photos.js';
import { AUCUN_RESULTAT } from './filtres.js';
import { AUCUN_INVESTISSEMENT } from './investissements.js';
import { ERREUR_VERSEMENTS } from './versements-programmes.js';
import { ERREUR_REVENUS_RECUS } from './revenus-recus.js';
import Portefeuille, { ERREUR_CHARGEMENT } from './Portefeuille.jsx';

afterEach(() => {
  cleanup();
  // Filtres gardés le temps de la session (US-24) : chaque test part sans filtre
  sessionStorage.clear();
});

const dossier = (valeurs) => ({
  mode: 'ponctuel',
  type: 'pleine_propriete',
  jouissanceLe: null,
  referenceVirement: null,
  motifRefus: null,
  ...valeurs,
});

// Critère d'acceptation : 3 dossiers « Transitions Europe » (5 000 € actif, 2 000 € actif,
// 1 000 € refusé), plus une SCPI sans investissement actif
const PORTEFEUILLE = {
  scpis: [
    {
      scpiId: 7,
      scpiNom: 'Transitions Europe',
      gerant: 'Arkéa REIM',
      nombreDossiers: 3,
      montantInvesti: 7000,
      nombreParts: 35,
      revenusMensuels: 42,
      pays: [
        { pays: 'France', pourcentage: 70 },
        { pays: 'Allemagne', pourcentage: 30 },
      ],
      secteurs: [{ secteur: 'Bureaux', pourcentage: 100 }],
      dossiers: [
        dossier({
          id: 103,
          numero: 'BS-2026-000103',
          demandeLe: '2026-11-10T10:00:00.000Z',
          nombreParts: 5,
          montant: 1000,
          statut: 'refusee',
          motifRefus: 'Dossier incomplet',
        }),
        dossier({
          id: 102,
          numero: 'BS-2026-000102',
          demandeLe: '2026-10-10T10:00:00.000Z',
          mode: 'programme',
          type: 'usufruit',
          nombreParts: 10,
          montant: 2000,
          statut: 'investissement_actif',
          jouissanceLe: '2026-12-01',
          revenuMensuel: 0,
        }),
        dossier({
          id: 101,
          numero: 'BS-2026-000101',
          demandeLe: '2026-09-10T10:00:00.000Z',
          nombreParts: 25,
          montant: 5000,
          statut: 'investissement_actif',
          jouissanceLe: '2026-11-01',
          revenuMensuel: 42,
        }),
      ],
    },
    {
      scpiId: 8,
      scpiNom: 'Iroko Zen',
      gerant: null,
      nombreDossiers: 1,
      montantInvesti: 0,
      nombreParts: 0,
      revenusMensuels: 0,
      pays: [{ pays: 'France', pourcentage: 100 }],
      secteurs: [{ secteur: 'Logistique', pourcentage: 100 }],
      dossiers: [
        dossier({
          id: 104,
          numero: 'BS-2026-000104',
          demandeLe: '2026-11-20T10:00:00.000Z',
          nombreParts: 1,
          montant: 202,
          statut: 'acceptee_attente_paiement',
          referenceVirement: 'SIP-IROK-4HX8QA',
        }),
      ],
    },
  ],
};

async function afficher(options = {}) {
  const props = {
    lister: vi.fn().mockResolvedValue(PORTEFEUILLE),
    listerVersements: vi.fn().mockResolvedValue({ versements: [] }),
    listerRevenus: vi.fn().mockResolvedValue({ revenus: [], total: 0 }),
    allerA: vi.fn(),
    seDeconnecter: vi.fn().mockResolvedValue(undefined),
    chargerIdentite: () => Promise.resolve({ nomComplet: '', email: '', profil: null }),
    estimerNet: vi.fn().mockResolvedValue(0.528),
    aujourdHui: '2026-11-17',
    chargerMonde: vi.fn(() => new Promise(() => {})), // carte non chargée (tests rapides)
    ...options,
  };
  await act(async () => {
    render(
      <MemoryRouter initialEntries={['/portefeuille']}>
        <Portefeuille {...props} />
      </MemoryRouter>,
    );
  });
  return props;
}

// Carte d'une SCPI dans la liste (le panneau « Filtres » a aussi un bouton à son nom)
const liste = () => document.querySelector('.portefeuille__scpis');
const ligneScpi = (nom) => within(liste()).getByRole('button', { name: new RegExp(nom) });

// Chiffres d'une carte SCPI : { libellé: valeur }
const chiffres = (bouton) =>
  Object.fromEntries(
    [...bouton.querySelectorAll('.portefeuille__chiffre-texte')].map((c) => [
      c.querySelector('span').textContent,
      c.querySelector('strong').textContent.replace(/\s/g, ' '),
    ]),
  );

describe('Mon portefeuille : Mes investissements (US-20, SCPI-267)', () => {
  it('bandeau : titre, nombre de SCPI et de dossiers, lien vers le catalogue', async () => {
    await afficher();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Mon portefeuille');
    const resume = screen.getByRole('list', { name: 'Résumé' });
    expect(
      within(resume)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['2 SCPI', '4 dossiers']);
    expect(screen.getByRole('link', { name: 'Investir dans une SCPI' }).getAttribute('href')).toBe(
      '/catalogue',
    );
    // Titre du bloc pour les lecteurs d'écran
    expect(screen.getByRole('heading', { name: 'Mes investissements' })).toBeTruthy();
  });

  it('règle 1 : une carte par SCPI avec ses chiffres, dans l’ordre reçu (règle 2)', async () => {
    await afficher();
    const cartes = [...document.querySelectorAll('.portefeuille__entete-scpi')];
    expect(cartes.every((b) => b.getAttribute('aria-expanded') === 'false')).toBe(true);
    expect(cartes.map((b) => b.querySelector('.portefeuille__nom strong').textContent)).toEqual([
      'Transitions Europe',
      'Iroko Zen',
    ]);
    const te = ligneScpi('Transitions Europe');
    expect(te.textContent).toContain('Arkéa REIM');
    expect(chiffres(te)).toEqual({
      Dossiers: '3',
      'Montant investi': '7 000 €',
      Parts: '35',
      'Revenus / mois': '42,00 €',
    });
    // Société de gestion inconnue (SCPI retirée du catalogue)
    expect(ligneScpi('Iroko Zen').textContent).toContain('Non communiqué');
    expect(chiffres(ligneScpi('Iroko Zen'))['Revenus / mois']).toBe('0,00 €');
  });

  it('photo de chaque SCPI : la même que sur sa carte du Catalogue', async () => {
    await afficher();
    const photos = [...document.querySelectorAll('.portefeuille__photo')];
    expect(photos).toHaveLength(2);
    expect(photos[0].getAttribute('src')).toBe(photoScpi(7, 'Transitions Europe'));
    expect(photos[1].getAttribute('src')).toBe(photoScpi(8, 'Iroko Zen'));
    expect(photos[0].getAttribute('alt')).toBe('');
  });

  it('règle 3 : déplier une carte affiche le tableau de ses dossiers, le refusé avec son motif', async () => {
    await afficher();
    const te = ligneScpi('Transitions Europe');
    expect(screen.queryByRole('table', { name: 'Dossiers Transitions Europe' })).toBeNull();

    fireEvent.click(te);
    expect(te.getAttribute('aria-expanded')).toBe('true');
    const tableau = screen.getByRole('table', { name: 'Dossiers Transitions Europe' });
    expect(
      within(tableau)
        .getAllByRole('columnheader')
        .map((th) => th.textContent),
    ).toEqual([
      'Dossier',
      'Demande du',
      'Mode',
      'Type',
      'Parts',
      'Montant',
      'Statut',
      'Information',
    ]);
    const lignes = within(tableau)
      .getAllByRole('row')
      .slice(1)
      .map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent.replace(/\s/g, ' ')));
    expect(lignes).toEqual([
      [
        'BS-2026-000103',
        '10/11/2026',
        'Ponctuelle',
        'Pleine propriété',
        '5',
        '1 000 €',
        'Refusée',
        'Motif : Dossier incomplet',
      ],
      [
        'BS-2026-000102',
        '10/10/2026',
        'Programmé',
        'Usufruit',
        '10',
        '2 000 €',
        'Paiement reçu, investissement actif',
        'Jouissance le 01/12/2026',
      ],
      [
        'BS-2026-000101',
        '10/09/2026',
        'Ponctuelle',
        'Pleine propriété',
        '25',
        '5 000 €',
        'Paiement reçu, investissement actif',
        'Jouissance le 01/11/2026',
      ],
    ]);

    // Replier
    fireEvent.click(te);
    expect(screen.queryByRole('table', { name: 'Dossiers Transitions Europe' })).toBeNull();
  });

  it('règle 3 : référence de virement d’un dossier accepté en attente de paiement', async () => {
    await afficher();
    fireEvent.click(ligneScpi('Iroko Zen'));
    const tableau = screen.getByRole('table', { name: 'Dossiers Iroko Zen' });
    expect(tableau.textContent).toContain('Acceptée, en attente de paiement');
    expect(tableau.textContent).toContain('Réf. virement : SIP-IROK-4HX8QA');
  });

  it('règle 4 : chaque dossier mène à son suivi', async () => {
    await afficher();
    fireEvent.click(ligneScpi('Transitions Europe'));
    const lien = screen.getByRole('link', { name: 'BS-2026-000103' });
    expect(lien.getAttribute('href')).toBe('/demandes/103');
  });

  it('aucun dossier : message et lien vers le catalogue, sans pastilles dans le bandeau', async () => {
    await afficher({ lister: vi.fn().mockResolvedValue({ scpis: [] }) });
    expect(screen.getByText(AUCUN_INVESTISSEMENT)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Découvrir le catalogue' }).getAttribute('href')).toBe(
      '/catalogue',
    );
    expect(screen.queryByRole('list', { name: 'Résumé' })).toBeNull();
  });

  it('chargement en cours : bandeau sans pastilles', async () => {
    await afficher({ lister: () => new Promise(() => {}) });
    expect(screen.getByText('Chargement…')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Mon portefeuille');
    expect(screen.queryByRole('list', { name: 'Résumé' })).toBeNull();
  });

  it('erreur du backend : message compréhensible', async () => {
    await afficher({ lister: vi.fn().mockRejectedValue(new ErreurApi(503, 'indisponible')) });
    expect(screen.getByRole('alert').textContent).toBe(ERREUR_CHARGEMENT);
  });

  it('session expirée : renvoi vers la connexion', async () => {
    const { allerA } = await afficher({
      lister: vi.fn().mockRejectedValue(new ErreurApi(401, 'Session expirée')),
    });
    expect(allerA).toHaveBeenCalledWith('/connexion');
  });

  it('se déconnecter : retour à l’accueil', async () => {
    const { seDeconnecter, allerA } = await afficher();
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: /Se déconnecter/ })[0]);
    });
    const oui = screen.queryByRole('button', { name: /^Oui/ });
    if (oui) {
      await act(async () => {
        fireEvent.click(oui);
      });
    }
    expect(seDeconnecter).toHaveBeenCalled();
    expect(allerA).toHaveBeenCalledWith('/');
  });
});

describe('Mon portefeuille : filtres (US-24, SCPI-271)', () => {
  const ouvrir = () => fireEvent.click(screen.getByRole('button', { name: /^Filtres/ }));
  const panneau = () => screen.getByRole('dialog', { name: 'Filtres' });
  const groupe = (nom) => within(panneau()).getByRole('group', { name: nom });
  const cocher = (groupeNom, nom) => fireEvent.click(within(groupe(groupeNom)).getByLabelText(nom));
  const choisir = (groupeNom, nom) =>
    fireEvent.click(within(groupe(groupeNom)).getByRole('button', { name: nom }));
  const cartes = () =>
    [...document.querySelectorAll('.portefeuille__nom strong')].map((n) => n.textContent);
  const resume = () =>
    within(screen.getByRole('list', { name: 'Résumé' }))
      .getAllByRole('listitem')
      .map((li) => li.textContent);
  const pastilles = () =>
    [...document.querySelectorAll('.pastille-filtre')].map((p) => p.firstChild.textContent);

  it('bouton « Filtres » : panneau avec les valeurs de mes dossiers, fermé par la croix', async () => {
    await afficher();
    expect(screen.queryByRole('dialog')).toBeNull();
    ouvrir();
    expect(
      within(groupe('SCPI'))
        .getAllByRole('checkbox')
        .map((c) => c.parentElement.textContent),
    ).toEqual(['Iroko Zen', 'Transitions Europe']);
    expect(
      within(groupe('Pays'))
        .getAllByRole('checkbox')
        .map((c) => c.parentElement.textContent),
    ).toEqual(['Allemagne', 'France']);
    expect(within(groupe('Statut')).getAllByRole('checkbox')).toHaveLength(5);
    expect(within(panneau()).getByRole('button', { name: 'Réinitialiser' }).disabled).toBe(true);
    expect(within(panneau()).getByRole('button', { name: 'Voir 4 dossiers' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Fermer les filtres' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    // Aucun filtre actif : pas de pastilles
    expect(screen.queryByRole('list', { name: 'Filtres actifs' })).toBeNull();
  });

  it('filtre par statut : seul le dossier refusé, 0 € investi, compteur et pastille', async () => {
    await afficher();
    ouvrir();
    cocher('Statut', 'Refusée');
    expect(within(panneau()).getByRole('button', { name: 'Voir 1 dossier' })).toBeTruthy();
    fireEvent.click(within(panneau()).getByRole('button', { name: 'Voir 1 dossier' }));
    expect(cartes()).toEqual(['Transitions Europe']);
    expect(chiffres(ligneScpi('Transitions Europe'))).toMatchObject({
      Dossiers: '1',
      'Montant investi': '0 €',
    });
    expect(resume()).toEqual(['1 SCPI', '1 dossier']);
    expect(screen.getByRole('button', { name: 'Filtres, 1 actif' })).toBeTruthy();
    expect(pastilles()).toEqual(['Refusée']);
  });

  it('encours uniquement puis étranger ; retirer une pastille ; réinitialiser', async () => {
    await afficher();
    ouvrir();
    fireEvent.click(within(panneau()).getByLabelText('Encours uniquement'));
    choisir('Localisation', 'Étranger');
    fireEvent.keyDown(panneau(), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(cartes()).toEqual(['Transitions Europe']);
    fireEvent.click(ligneScpi('Transitions Europe'));
    expect(
      within(screen.getByRole('table', { name: 'Dossiers Transitions Europe' })).getAllByRole(
        'row',
      ),
    ).toHaveLength(3); // en-tête + 2 dossiers actifs
    expect(pastilles()).toEqual(['Encours uniquement', 'Étranger']);

    fireEvent.click(screen.getByRole('button', { name: 'Retirer le filtre Étranger' }));
    expect(pastilles()).toEqual(['Encours uniquement']);

    fireEvent.click(screen.getByRole('button', { name: 'Réinitialiser les filtres' }));
    expect(cartes()).toEqual(['Transitions Europe', 'Iroko Zen']);
    expect(resume()).toEqual(['2 SCPI', '4 dossiers']);
  });

  it('aucun dossier ne correspond : message, photos inchangées', async () => {
    await afficher();
    ouvrir();
    cocher('Secteur', 'Logistique');
    expect(document.querySelector('.portefeuille__photo').getAttribute('src')).toBe(
      photoScpi(8, 'Iroko Zen'),
    );
    cocher('Statut', 'Refusée');
    expect(screen.getByRole('status').textContent).toBe(AUCUN_RESULTAT);
    expect(resume()).toEqual(['0 SCPI', '0 dossier']);
  });

  it('période de souscription et période des revenus', async () => {
    await afficher();
    ouvrir();
    const dates = groupe('Période de souscription');
    fireEvent.change(within(dates).getByLabelText('Du'), { target: { value: '2026-10-01' } });
    fireEvent.change(within(dates).getByLabelText('Au'), { target: { value: '2026-10-31' } });
    expect(cartes()).toEqual(['Transitions Europe']);
    expect(chiffres(ligneScpi('Transitions Europe')).Dossiers).toBe('1');
    // Règle 5 : la période des revenus ne retire aucun dossier
    choisir('Période d’affichage des revenus', '3 mois');
    expect(chiffres(ligneScpi('Transitions Europe')).Dossiers).toBe('1');
    expect(pastilles()).toEqual(['Souscrit du 01/10/2026 au 31/10/2026', 'Revenus : 3 mois']);
    // Réinitialiser depuis le panneau
    fireEvent.click(within(panneau()).getByRole('button', { name: 'Réinitialiser' }));
    expect(cartes()).toEqual(['Transitions Europe', 'Iroko Zen']);
  });

  it('pas de bouton « Filtres » sans investissement', async () => {
    await afficher({ lister: vi.fn().mockResolvedValue({ scpis: [] }) });
    expect(screen.queryByRole('button', { name: /^Filtres/ })).toBeNull();
  });

  it('pays : mode « Uniquement », règle affichée, phrase « Votre recherche », pastille', async () => {
    await afficher();
    ouvrir();
    const pays = groupe('Pays');
    expect(within(pays).getByText('Plusieurs cases : au moins une (OU)')).toBeTruthy();
    fireEvent.click(within(pays).getByLabelText('France'));
    fireEvent.click(within(pays).getByRole('button', { name: 'Uniquement' }));
    // Transitions Europe : 70 % France, 30 % Allemagne (principal) -> écartée
    expect(within(panneau()).getByRole('button', { name: 'Voir 1 dossier' })).toBeTruthy();
    expect(
      within(pays).getByText('Seulement ces pays, sans compter ceux de 25 % ou moins (exclusif)'),
    ).toBeTruthy();
    expect(panneau().querySelector('.filtres__recherche').textContent).toBe(
      'Votre recherchePays : uniquement France',
    );
    fireEvent.click(within(panneau()).getByRole('button', { name: 'Voir 1 dossier' }));
    expect(cartes()).toEqual(['Iroko Zen']);
    expect(document.querySelector('.groupe-actif__mode').textContent).toBe('Uniquement');
  });

  it('curseur de montant : bornes de mes dossiers', async () => {
    await afficher();
    ouvrir();
    const minimum = within(panneau()).getByRole('slider', { name: 'Montant du dossier : minimum' });
    expect([minimum.getAttribute('min'), minimum.getAttribute('max')]).toEqual(['200', '5000']);
  });

  it('filtres gardés en quittant puis en revenant sur l’écran', async () => {
    await afficher();
    ouvrir();
    cocher('Statut', 'Refusée');
    cleanup();
    await afficher();
    expect(cartes()).toEqual(['Transitions Europe']);
    expect(pastilles()).toEqual(['Refusée']);
  });

  it('aucun résultat : « Réinitialiser les filtres » à côté du message', async () => {
    await afficher();
    ouvrir();
    cocher('Statut', 'Refusée');
    cocher('Secteur', 'Logistique');
    fireEvent.click(screen.getByRole('button', { name: 'Fermer les filtres' }));
    const vide = screen.getByRole('status').parentElement;
    fireEvent.click(within(vide).getByRole('button', { name: 'Réinitialiser les filtres' }));
    expect(cartes()).toEqual(['Transitions Europe', 'Iroko Zen']);
  });

  it('panneau : case décochée, focus gardé dans le panneau, clic à côté pour fermer', async () => {
    await afficher();
    ouvrir();
    cocher('Type', 'Usufruit');
    cocher('Type', 'Usufruit');
    expect(within(panneau()).getByRole('button', { name: 'Voir 4 dossiers' })).toBeTruthy();
    const elements = [...panneau().querySelectorAll('button, input:not([disabled])')];
    elements.at(-1).focus();
    fireEvent.keyDown(elements.at(-1), { key: 'Tab' });
    expect(document.activeElement).toBe(elements[0]);
    fireEvent.keyDown(elements[0], { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(elements.at(-1));
    fireEvent.keyDown(elements[0], { key: 'a' });
    fireEvent.mouseDown(panneau());
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.mouseDown(panneau().parentElement);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Filtres/ }));
  });
});

describe('Mon portefeuille : mes revenus (US-23, SCPI-270)', () => {
  // SCPI mensuelle en jouissance depuis le 01/09/2026 : septembre et octobre terminés
  const AVEC_REVENUS = {
    scpis: [
      {
        ...PORTEFEUILLE.scpis[0],
        frequence: 'Mensuelle',
        dossiers: [
          dossier({
            id: 201,
            numero: 'BS-2026-000201',
            demandeLe: '2026-07-10T10:00:00.000Z',
            nombreParts: 25,
            montant: 5000,
            statut: 'investissement_actif',
            jouissanceLe: '2026-09-01',
            revenuMensuel: 42,
          }),
        ],
      },
    ],
  };
  const totaux = () =>
    within(screen.getByRole('list', { name: 'Totaux de la période' }))
      .getAllByRole('listitem')
      .map((li) => li.textContent.replaceAll(/\s/g, ' '));

  // Revenus réellement reçus (US-18) : 80 € sur le dossier du portefeuille, versés en octobre
  const RECUS = {
    revenus: [
      {
        id: 1,
        scpiNom: 'Iroko Zen',
        numeroDossier: 'BS-2026-000201',
        periodeDebut: '2026-09',
        periodeFin: '2026-10',
        nombreParts: 25,
        montant: 80,
        verseLe: '2026-10-28',
      },
    ],
    total: 80,
  };

  it('bloc sous les investissements : versé = revenus reçus, net de l’estimation fiscale', async () => {
    const { estimerNet } = await afficher({
      lister: vi.fn().mockResolvedValue(AVEC_REVENUS),
      listerRevenus: vi.fn().mockResolvedValue(RECUS),
      estimerNet: vi.fn().mockResolvedValue(0.5),
    });
    expect(estimerNet).toHaveBeenCalledWith([{ scpiId: 7, revenuAnnuel: 504 }]);
    expect(
      screen.getByRole('heading', { name: 'Mes revenus · de septembre 2026 à octobre 2026' }),
    ).toBeTruthy();
    expect(totaux()).toEqual([
      'Total acquis estimé84 €',
      'Total versé brut80 €',
      'Total versé net estimé40 €',
      'Reste à verser estimé4 €',
    ]);
    // Même chiffre dans les indicateurs et dans le bloc « Revenus reçus »
    const texte = (libelle) =>
      screen.getByText(libelle).closest('li, p').textContent.replaceAll(/\s/g, ' ');
    expect(texte('Revenus versés')).toContain('80,00 €');
    expect(texte('Revenus versés')).toContain('En attente de versement (estimé) : 4,00 €');
    expect(texte('Total reçu')).toContain('80,00 €');
  });

  it('filtre actif : le versé ne compte que les revenus reçus des dossiers retenus', async () => {
    const programme = dossier({
      id: 202,
      numero: 'BS-2026-000202',
      demandeLe: '2026-07-12T10:00:00.000Z',
      mode: 'programme',
      nombreParts: 5,
      montant: 1000,
      statut: 'investissement_actif',
      jouissanceLe: '2026-09-01',
      revenuMensuel: 10,
    });
    const [scpi] = AVEC_REVENUS.scpis;
    const deuxDossiers = { scpis: [{ ...scpi, dossiers: [...scpi.dossiers, programme] }] };
    const recus = {
      revenus: [
        ...RECUS.revenus,
        {
          ...RECUS.revenus[0],
          id: 2,
          numeroDossier: 'BS-2026-000202',
          nombreParts: 5,
          montant: 15,
        },
      ],
      total: 95,
    };
    sessionStorage.setItem(
      'scpi-invest.portefeuille.filtres',
      JSON.stringify({ modes: ['programme'] }),
    );
    await afficher({
      lister: vi.fn().mockResolvedValue(deuxDossiers),
      listerRevenus: vi.fn().mockResolvedValue(recus),
      estimerNet: vi.fn().mockResolvedValue(0.5),
    });
    expect(totaux()).toEqual([
      'Total acquis estimé20 €',
      'Total versé brut15 €',
      'Total versé net estimé7,50 €',
      'Reste à verser estimé5 €',
    ]);
    const texte = (libelle) =>
      screen.getByText(libelle).closest('li, p').textContent.replaceAll(/\s/g, ' ');
    expect(texte('Revenus versés')).toContain('15,00 €');
    // Le tableau « Revenus reçus » n'est pas filtré
    expect(texte('Total reçu')).toContain('95,00 €');
  });

  it('revenus reçus indisponibles : versé non communiqué, jamais 0 €', async () => {
    await afficher({
      lister: vi.fn().mockResolvedValue(AVEC_REVENUS),
      listerRevenus: vi.fn().mockRejectedValue(new ErreurApi(503, 'indisponible')),
    });
    expect(totaux()[0]).toBe('Total acquis estimé84 €');
    expect(totaux()[1]).toBe('Total versé brutNon communiqué');
    expect(totaux()[3]).toBe('Reste à verser estiméNon communiqué');
  });

  it('estimation fiscale indisponible : net non communiqué', async () => {
    await afficher({
      lister: vi.fn().mockResolvedValue(AVEC_REVENUS),
      estimerNet: vi.fn().mockRejectedValue(new ErreurApi(503, 'Indisponible')),
    });
    expect(totaux()[2]).toBe('Total versé net estiméNon communiqué');
  });

  it('aucun revenu sur un mois terminé : message de la story', async () => {
    await afficher();
    expect(screen.getByText('Aucun revenu perçu pour l’instant.')).toBeTruthy();
  });

  it('période d’affichage des revenus (filtre) : défaut « Depuis le début », puis 3 mois', async () => {
    const depuis2025 = structuredClone(AVEC_REVENUS);
    depuis2025.scpis[0].dossiers[0].jouissanceLe = '2025-01-01';
    const lister = vi.fn().mockResolvedValue(depuis2025);
    await afficher({ lister });
    expect(
      screen.getByRole('heading', { name: 'Mes revenus · de janvier 2025 à octobre 2026' }),
    ).toBeTruthy();
    cleanup();

    sessionStorage.setItem(
      'scpi-invest.portefeuille.filtres',
      JSON.stringify({ periodeRevenus: '3_mois' }),
    );
    await afficher({ lister });
    expect(
      screen.getByRole('heading', { name: 'Mes revenus · d’août 2026 à octobre 2026' }),
    ).toBeTruthy();
    expect(screen.getByText('Revenus : 3 mois')).toBeTruthy();
  });
});

describe('Mon portefeuille : ma répartition (US-22, SCPI-269)', () => {
  const parts = (nom) =>
    within(screen.getByRole('list', { name: nom }))
      .getAllByRole('listitem')
      .map((li) => li.textContent.replaceAll(/\s/g, ' '));

  it('entre la liste et « Mes revenus », investissements actifs seulement', async () => {
    await afficher();
    const titres = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    const position = titres.indexOf('Ma répartition');
    expect(position).toBeGreaterThan(-1);
    expect(titres[position + 1]).toMatch(/^Mes revenus/);
    // 7 000 € actifs sur Transitions Europe ; Iroko Zen (aucun actif) ignorée
    expect(parts('Répartition géographique')).toEqual([
      'France70 %4 900 €',
      'Allemagne30 %2 100 €',
    ]);
    expect(parts('Répartition sectorielle')).toEqual(['Bureaux100 %7 000 €']);
  });

  it('suit les filtres : dossier refusé seul, « Aucune donnée »', async () => {
    sessionStorage.setItem(
      'scpi-invest.portefeuille.filtres',
      JSON.stringify({ statuts: ['refusee'] }),
    );
    await afficher();
    expect(screen.getByRole('heading', { name: 'Ma répartition' })).toBeTruthy();
    expect(screen.getAllByText('Aucune donnée')).toHaveLength(2);
  });
});

describe('Indicateurs en tête du portefeuille (US-19, SCPI-272)', () => {
  const nombre = (libelle) =>
    screen.getByText(libelle).closest('li').textContent.replace(/[  ]/g, ' ');

  it('trois indicateurs avant « Mes investissements », sur les SCPI affichées', async () => {
    await afficher();
    const bloc = screen.getByRole('region', { name: 'Mes indicateurs' });
    const liste = screen.getByRole('region', { name: 'Mes investissements' });
    // eslint-disable-next-line no-bitwise
    expect(bloc.compareDocumentPosition(liste) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(nombre('Montant total investi')).toContain('7 000 €');
    expect(nombre('Revenus mensuels estimés')).toContain('Octobre 2026');
  });

  it('aucun dossier : pas d’indicateurs, « Vous n’avez encore rien investi. »', async () => {
    await afficher({ lister: vi.fn().mockResolvedValue({ scpis: [] }) });
    expect(screen.queryByRole('region', { name: 'Mes indicateurs' })).toBeNull();
    expect(screen.getByText('Vous n’avez encore rien investi.')).toBeTruthy();
  });
});

// US-21 (SCPI-268) : bloc « Mes versements programmés »
describe('Mon portefeuille : mes versements programmés (US-21)', () => {
  const versement = (valeurs) => ({
    id: 1,
    scpiId: 8,
    scpiNom: 'Iroko Zen',
    nombreParts: 1,
    montant: 202,
    intervalleMois: 3,
    prochaineEcheanceLe: '2026-12-05',
    cumulVerse: 404,
    statut: 'actif',
    dernierRejet: null,
    ...valeurs,
  });
  const bloc = () => screen.queryByRole('region', { name: 'Mes versements programmés' });
  const texte = (element) => element.textContent.replace(/\s/g, ' ');

  it('critère d’acceptation : versement actif, sous « Mes investissements »', async () => {
    await afficher({
      listerVersements: vi.fn().mockResolvedValue({ versements: [versement()] }),
    });
    const ligne = within(bloc()).getByRole('listitem');
    expect(texte(ligne)).toContain('Iroko Zen');
    expect(texte(ligne)).toContain('1 part, 202 € tous les 3 mois');
    expect(texte(ligne)).toContain('Prochaine échéance05/12/2026');
    expect(texte(ligne)).toContain('Cumul versé404 €');
    expect(texte(ligne)).toContain('Actif');
    expect(texte(ligne)).not.toContain('rejeté');
    // Ordre des blocs : investissements, puis versements programmés
    const titres = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(titres.indexOf('Mes versements programmés')).toBe(
      titres.indexOf('Mes investissements') + 1,
    );
  });

  it('critère d’acceptation : dernier prélèvement rejeté, avec sa date et son motif', async () => {
    await afficher({
      listerVersements: vi.fn().mockResolvedValue({
        versements: [
          versement({ dernierRejet: { le: '2026-09-05', motif: 'Provision insuffisante' } }),
        ],
      }),
    });
    expect(
      within(bloc()).getByText('Dernier prélèvement rejeté le 05/09/2026 : Provision insuffisante'),
    ).toBeTruthy();
  });

  it('plusieurs parts, versement mensuel', async () => {
    await afficher({
      listerVersements: vi
        .fn()
        .mockResolvedValue({ versements: [versement({ nombreParts: 3, intervalleMois: 1 })] }),
    });
    expect(texte(bloc())).toContain('3 parts, 202 € tous les mois');
  });

  it('critère d’acceptation : aucun versement, bloc non affiché', async () => {
    await afficher();
    expect(bloc()).toBeNull();
  });

  it('règle 3 : lien « Programmer un versement » dans le bandeau', async () => {
    await afficher();
    expect(screen.getByRole('link', { name: 'Programmer un versement' }).getAttribute('href')).toBe(
      '/versements/nouveau',
    );
  });

  it('erreur du backend : message compréhensible, le reste du portefeuille reste affiché', async () => {
    await afficher({
      listerVersements: vi.fn().mockRejectedValue(new ErreurApi(503, 'indisponible')),
    });
    expect(screen.getByRole('alert').textContent).toBe(ERREUR_VERSEMENTS);
    expect(screen.getByRole('heading', { name: 'Mes investissements' })).toBeTruthy();
    expect(bloc()).toBeNull();
  });

  it('session expirée : pas de message en plus (renvoi vers la connexion)', async () => {
    await afficher({
      listerVersements: vi.fn().mockRejectedValue(new ErreurApi(401, 'Session expirée')),
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

// US-18 (SCPI-266) : bloc « Revenus reçus »
describe('Mon portefeuille : revenus reçus (US-18)', () => {
  const REVENUS = {
    revenus: [
      {
        id: 2,
        scpiNom: 'Transitions Europe',
        numeroDossier: 'BS-2026-001050',
        periodeDebut: '2026-10',
        periodeFin: '2026-12',
        nombreParts: 5,
        montant: 12.5,
        verseLe: '2027-01-15',
      },
    ],
    total: 12.5,
  };
  const bloc = () => screen.queryByRole('region', { name: 'Revenus reçus' });

  it('revenus versés : bloc sous « Mes versements programmés », total en tête', async () => {
    await afficher({
      listerVersements: vi.fn().mockResolvedValue({
        versements: [
          {
            id: 1,
            scpiId: 8,
            scpiNom: 'Iroko Zen',
            nombreParts: 1,
            montant: 202,
            intervalleMois: 3,
            prochaineEcheanceLe: '2026-12-05',
            cumulVerse: 404,
            statut: 'actif',
            dernierRejet: null,
          },
        ],
      }),
      listerRevenus: vi.fn().mockResolvedValue(REVENUS),
    });
    expect(within(bloc()).getByText('Total reçu').nextSibling.textContent).toMatch(/12,50\s€/);
    expect(within(bloc()).getByRole('cell', { name: 'BS-2026-001050' })).toBeTruthy();
    const titres = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(titres.indexOf('Revenus reçus')).toBe(titres.indexOf('Mes versements programmés') + 1);
  });

  it('aucun revenu : bloc non affiché', async () => {
    await afficher();
    expect(bloc()).toBeNull();
  });

  it('erreur du backend : message compréhensible, le reste du portefeuille reste affiché', async () => {
    await afficher({
      listerRevenus: vi.fn().mockRejectedValue(new ErreurApi(503, 'indisponible')),
    });
    expect(screen.getByRole('alert').textContent).toBe(ERREUR_REVENUS_RECUS);
    expect(screen.getByRole('heading', { name: 'Mes investissements' })).toBeTruthy();
    expect(bloc()).toBeNull();
  });

  it('session expirée : pas de message en plus', async () => {
    await afficher({
      listerRevenus: vi.fn().mockRejectedValue(new ErreurApi(401, 'Session expirée')),
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
