import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import BoiteScpi, { BilanRemise } from './BoiteScpi.jsx';
import { date, euros, masquer } from './boiteScpi.js';

afterEach(cleanup);

const dossier = (idDossier, idMessage, surcharge = {}) => ({
  idMessage,
  idDossier,
  codeSCPI: 'TREU',
  nombreParts: 5,
  prixPart: 200,
  montant: 1000,
  typeInvestissement: 'PLEINE_PROPRIETE',
  modeInvestissement: 'PONCTUELLE',
  dateDemande: '2026-11-26T10:00:00.000Z',
  investisseur: {
    email: 'claire@exemple.test',
    identite: { civilite: 'Madame', nom: 'Martin', prenom: 'Claire', nomNaissance: null },
    coordonnees: { ville: 'Lyon' },
    situation: { profession: 'Ingénieure' },
    declarations: { origineFonds: ['Épargne', 'Héritage'] },
    profil: {
      profil: 'Équilibré',
      score: 42,
      versionQuestionnaire: 'v1',
      valideLe: '2026-11-20T09:00:00.000Z',
    },
  },
  justificatifs: [{ type: 'identite', nomFichier: 'cni.pdf' }],
  ...surcharge,
});

const DONNEES = {
  kafka: {
    active: true,
    connecte: true,
    topic: 'scpi.souscription.dossier.v1',
    groupe: 'societe-gestion',
    erreur: null,
  },
  compteurs: { lus: 3, doublons: 1, invalides: 1 },
  messages: [
    {
      partition: 0,
      offset: '2',
      cle: 'BS-2026-001041',
      recuLe: '2026-11-26T11:00:00.000Z',
      doublon: true,
      invalide: false,
      message: dossier('BS-2026-001041', 'a'),
    },
    {
      partition: 0,
      offset: '1',
      cle: null,
      recuLe: null,
      doublon: false,
      invalide: true,
      message: null,
      brut: 'pas du json',
    },
    {
      partition: 0,
      offset: '0',
      cle: 'BS-2026-001042',
      recuLe: '2026-11-26T10:00:00.000Z',
      doublon: false,
      invalide: false,
      message: dossier('BS-2026-001042', 'b', {
        codeSCPI: 'IRZE',
        typeInvestissement: 'NUE_PROPRIETE',
        investisseur: { ...dossier('x', 'y').investisseur, profil: null },
      }),
    },
  ],
  // AN-46 : accusés de réception déjà envoyés (décision possible)
  accuses: {
    'BS-2026-001041': {
      idMessage: 'acc-0',
      dateReception: '2026-11-26T12:00:00.000Z',
      envoyeLe: '2026-11-26T12:00:00.000Z',
    },
    'BS-2026-001042': {
      idMessage: 'acc-9',
      dateReception: '2026-11-26T12:00:00.000Z',
      envoyeLe: '2026-11-26T12:00:00.000Z',
    },
  },
};

// US-14 : décisions déjà envoyées par la SCPI simulée (plus récente d'abord)
const AVEC_DECISIONS = {
  ...DONNEES,
  decisions: {
    'BS-2026-001041': [
      {
        idMessage: 'd-2',
        decision: 'REFUSEE',
        libelleMotif: null,
        envoyeeLe: '2026-11-30T13:05:00.000Z',
      },
      {
        idMessage: 'd-1',
        decision: 'ACCEPTEE',
        libelleMotif: null,
        referenceVirement: 'SIP-COME-20261130-4HX8QA',
        envoyeeLe: '2026-11-30T13:00:00.000Z',
      },
    ],
    'BS-2026-001042': [
      {
        idMessage: 'd-3',
        decision: 'REFUSEE',
        libelleMotif: 'Dossier KYC incomplet',
        envoyeeLe: '2026-11-30T13:10:00.000Z',
      },
    ],
  },
};

function afficher(
  lire = vi.fn().mockResolvedValue(DONNEES),
  visible = true,
  envoyer = vi.fn(),
  decider = vi.fn(),
  remettre = vi.fn(),
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <BoiteScpi
        lire={lire}
        envoyer={envoyer}
        decider={decider}
        remettre={remettre}
        visible={visible}
      />
    </QueryClientProvider>,
  );
  return lire;
}

// Maquette A : éléments de la liste des dossiers (hors boutons de filtre)
const elements = (liste) => liste.querySelectorAll('.boite-scpi__element');
// Maquette A : volet « Investisseur, KYC et justificatifs », replié par défaut
const ouvrirDetails = async () =>
  fireEvent.click(
    await screen.findByRole('button', { name: /Investisseur, KYC et justificatifs/ }),
  );
const allerA = async (section) =>
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^${section}`) }));

describe('boîte de réception de la SCPI (dev)', () => {
  it('hors dev : fermée, aucun appel', () => {
    const lire = afficher(vi.fn(), false);
    expect(screen.getByText('Outil indisponible dans cet environnement')).toBeTruthy();
    expect(lire).not.toHaveBeenCalled();
  });

  it('liste les messages, état Kafka et compteurs ; le plus récent est ouvert', async () => {
    afficher();
    const liste = await screen.findByRole('navigation', { name: 'Messages reçus' });
    expect(elements(liste)).toHaveLength(3);
    expect(within(liste).getByText('message illisible')).toBeTruthy();
    expect(within(liste).getByText('doublon')).toBeTruthy();
    expect(screen.getByText('Kafka connecté')).toBeTruthy();
    expect(
      screen.getByRole('heading', { name: 'Demande BS-2026-001041 — SCPI TREU' }),
    ).toBeTruthy();
    expect(screen.getByText('doublon : même idMessage déjà reçu')).toBeTruthy();
  });

  // US-14 : décision déjà envoyée, visible sans renvoyer
  it('sans décision envoyée : ni badge ni encadré', async () => {
    afficher();
    await screen.findByRole('navigation', { name: 'Messages reçus' });
    expect(screen.queryByText('acceptée')).toBeNull();
    expect(screen.queryByText('refusée')).toBeNull();
    expect(screen.queryByLabelText('Décisions envoyées')).toBeNull();
  });

  it('liste : badge de la dernière décision envoyée pour chaque dossier', async () => {
    afficher(vi.fn().mockResolvedValue(AVEC_DECISIONS));
    const liste = await screen.findByRole('navigation', { name: 'Messages reçus' });
    expect(within(liste).getAllByText('refusée')).toHaveLength(2);
    expect(within(liste).queryByText('acceptée')).toBeNull();
  });

  it('dossier ouvert : décisions envoyées, avec la règle de la première décision', async () => {
    afficher(vi.fn().mockResolvedValue(AVEC_DECISIONS));
    const encadre = await screen.findByLabelText('Décisions envoyées');
    expect(encadre.textContent).toContain(
      '2 décisions envoyées (la plus récente d’abord) — SCPI Invest n’applique que la première',
    );
    const lignes = within(encadre).getAllByRole('listitem');
    expect(lignes[0].textContent).toBe(
      `Refusée le ${date('2026-11-30T13:05:00.000Z')} — motif : aucun (non communiqué) idMessage d-2`,
    );
    expect(lignes[1].textContent).toBe(
      `Acceptée le ${date('2026-11-30T13:00:00.000Z')} — référence de virement SIP-COME-20261130-4HX8QA idMessage d-1`,
    );
  });

  it('une seule décision : refus avec son motif', async () => {
    afficher(vi.fn().mockResolvedValue(AVEC_DECISIONS));
    fireEvent.click(await screen.findByRole('button', { name: /BS-2026-001042/ }));
    const encadre = screen.getByLabelText('Décisions envoyées');
    expect(encadre.textContent).toContain('Décision déjà envoyée');
    expect(encadre.textContent).toContain('motif : « Dossier KYC incomplet »');
  });

  it('décision envoyée : la boîte est relue pour l’afficher', async () => {
    const lire = vi.fn().mockResolvedValue(DONNEES);
    const decider = vi.fn().mockResolvedValue({ idMessage: 'dec-1' });
    afficher(lire, true, vi.fn(), decider);
    fireEvent.click(await screen.findByRole('button', { name: 'Accepter' }));
    await screen.findByRole('status');
    await waitFor(() => expect(lire).toHaveBeenCalledTimes(2));
  });

  it('AN-46 : accusé envoyé : la boîte est relue (décision possible ensuite)', async () => {
    const lire = vi.fn().mockResolvedValue(DONNEES);
    const envoyer = vi.fn().mockResolvedValue({ idMessage: 'acc-1' });
    afficher(lire, true, envoyer);
    fireEvent.click(await screen.findByRole('button', { name: 'Accusé de réception' }));
    await screen.findByRole('status');
    await waitFor(() => expect(lire).toHaveBeenCalledTimes(2));
  });

  it('accusé invalide envoyé : la boîte n’est pas relue', async () => {
    const lire = vi.fn().mockResolvedValue(DONNEES);
    const envoyer = vi.fn().mockResolvedValue({ idMessage: 'acc-1' });
    afficher(lire, true, envoyer);
    fireEvent.click(await screen.findByRole('button', { name: 'Accusé invalide' }));
    await screen.findByRole('status');
    expect(lire).toHaveBeenCalledTimes(1);
  });

  it('AN-46 : sans accusé de réception, ni Accepter ni Refuser, avec l’explication', async () => {
    afficher(vi.fn().mockResolvedValue({ ...DONNEES, accuses: undefined }));
    const accepter = await screen.findByRole('button', { name: 'Accepter' });
    expect(accepter.disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Refuser' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Accusé de réception' }).disabled).toBe(false);
    expect(screen.getByRole('note').textContent).toContain('Envoyez d’abord l’accusé de réception');
  });

  it('AN-46 : accusé déjà envoyé : Accepter et Refuser possibles, sans explication', async () => {
    afficher();
    expect((await screen.findByRole('button', { name: 'Accepter' })).disabled).toBe(false);
    expect(screen.getByRole('button', { name: 'Refuser' }).disabled).toBe(false);
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('Accepter : décision acceptée envoyée pour le dossier ouvert', async () => {
    const decider = vi.fn().mockResolvedValue({ idMessage: 'dec-1' });
    afficher(undefined, true, vi.fn(), decider);
    fireEvent.click(await screen.findByRole('button', { name: 'Accepter' }));
    expect(await screen.findByRole('status')).toHaveProperty(
      'textContent',
      'Décision envoyée : acceptée (avec IBAN, BIC et référence de virement) — idMessage dec-1',
    );
    expect(decider).toHaveBeenCalledWith('BS-2026-001041', 'acceptee', undefined, '');
  });

  it('Refuser : motif saisi, puis refus envoyé avec ce motif', async () => {
    const decider = vi.fn().mockResolvedValue({ idMessage: 'dec-2' });
    afficher(undefined, true, vi.fn(), decider);
    const refuser = await screen.findByRole('button', { name: 'Refuser' });
    expect(refuser.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(refuser);
    expect(refuser.getAttribute('aria-expanded')).toBe('true');
    fireEvent.change(screen.getByLabelText('Motif du refus (obligatoire)'), {
      target: { value: 'Dossier KYC incomplet' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer le refus' }));
    expect((await screen.findByRole('status')).textContent).toContain('Décision envoyée : refusée');
    expect(decider).toHaveBeenCalledWith('BS-2026-001041', 'refusee', 'Dossier KYC incomplet', '');
    expect(screen.queryByLabelText('Motif du refus (obligatoire)')).toBeNull();
  });

  it('AN-46 : refus sans motif impossible ; Annuler referme sans rien envoyer', async () => {
    const decider = vi.fn().mockResolvedValue({ idMessage: 'dec-3' });
    afficher(undefined, true, vi.fn(), decider);
    fireEvent.click(await screen.findByRole('button', { name: 'Refuser' }));
    const envoyerRefus = screen.getByRole('button', { name: 'Envoyer le refus' });
    expect(envoyerRefus.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Motif du refus (obligatoire)'), {
      target: { value: '   ' },
    });
    expect(envoyerRefus.disabled).toBe(true);
    fireEvent.submit(envoyerRefus.closest('form'));
    expect(decider).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByLabelText('Motif du refus (obligatoire)')).toBeNull();
    expect(decider).not.toHaveBeenCalled();
  });

  it.each([
    ['Renvoyer la dernière décision (doublon)', 'doublon', 'Doublon de la décision envoyé'],
    ['Décision invalide', 'invalide', 'Décision invalide envoyée'],
  ])('« %s » : variante %s de la décision', async (nom, variante, texte) => {
    const decider = vi.fn().mockResolvedValue({ idMessage: 'dec-4' });
    afficher(undefined, true, vi.fn(), decider);
    fireEvent.click(await screen.findByRole('button', { name: nom }));
    expect((await screen.findByRole('status')).textContent).toContain(texte);
    expect(decider).toHaveBeenCalledWith('BS-2026-001041', variante, undefined, '');
  });

  // US-13
  it('dates de test : réception (accusé) et jouissance imposée (acceptation) transmises', async () => {
    const envoyer = vi.fn().mockResolvedValue({ idMessage: 'a' });
    const decider = vi.fn().mockResolvedValue({ idMessage: 'd' });
    afficher(undefined, true, envoyer, decider);
    fireEvent.change(await screen.findByLabelText('Date de réception (accusé)'), {
      target: { value: '2026-01-20' },
    });
    fireEvent.change(screen.getByLabelText('Jouissance imposée (acceptation)'), {
      target: { value: '2026-02-01' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Accusé de réception — 20/01/2026' }));
    await waitFor(() =>
      expect(envoyer).toHaveBeenCalledWith('BS-2026-001041', 'normal', '2026-01-20'),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Accepter — jouissance 01/02/2026' }));
    await waitFor(() =>
      expect(decider).toHaveBeenCalledWith('BS-2026-001041', 'acceptee', undefined, '2026-02-01'),
    );
  });

  it('antidater : date de dépôt envoyée à SCPI Invest, résultat ou erreur affichés', async () => {
    const antidater = vi
      .fn()
      .mockResolvedValueOnce({ numero: 'BS-2026-001041', demandeLe: '2026-01-15T09:00:00.000Z' })
      .mockRejectedValueOnce(new Error('La date de dépôt doit rester dans la même année.'));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <BoiteScpi lire={vi.fn().mockResolvedValue(DONNEES)} antidater={antidater} visible />
      </QueryClientProvider>,
    );
    const bouton = await screen.findByRole('button', { name: 'Antidater' });
    expect(bouton.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Date de dépôt chez SCPI Invest'), {
      target: { value: '2026-01-15' },
    });
    fireEvent.click(bouton);
    expect((await screen.findByRole('status')).textContent).toContain(
      'Dossier BS-2026-001041 déposé le 15/01/2026',
    );
    expect(antidater).toHaveBeenCalledWith('BS-2026-001041', '2026-01-15');
    fireEvent.click(bouton);
    expect((await screen.findByRole('alert')).textContent).toBe(
      'La date de dépôt doit rester dans la même année.',
    );
  });

  it('Accusé de réception : envoyé pour le dossier ouvert, avec son idMessage', async () => {
    const envoyer = vi.fn().mockResolvedValue({ idMessage: 'acc-1', idDossier: 'BS-2026-001041' });
    afficher(undefined, true, envoyer);
    fireEvent.click(await screen.findByRole('button', { name: 'Accusé de réception' }));
    expect(await screen.findByRole('status')).toHaveProperty(
      'textContent',
      'Accusé de réception envoyé — idMessage acc-1',
    );
    expect(envoyer).toHaveBeenCalledWith('BS-2026-001041', 'normal', '');
  });

  it.each([
    ['Renvoyer le dernier accusé (doublon)', 'doublon', 'Doublon envoyé'],
    ['Accusé invalide', 'invalide', 'Message invalide envoyé'],
  ])('« %s » : variante %s', async (nom, variante, texte) => {
    const envoyer = vi.fn().mockResolvedValue({ idMessage: 'acc-1' });
    afficher(undefined, true, envoyer);
    fireEvent.click(await screen.findByRole('button', { name: nom }));
    expect((await screen.findByRole('status')).textContent).toContain(texte);
    expect(envoyer).toHaveBeenCalledWith('BS-2026-001041', variante, '');
  });

  it('envoi refusé : message de la société de gestion affiché', async () => {
    const envoyer = vi.fn().mockRejectedValue(new Error('Aucun accusé déjà envoyé.'));
    afficher(undefined, true, envoyer);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Renvoyer le dernier accusé (doublon)' }),
    );
    expect((await screen.findByRole('alert')).textContent).toBe('Aucun accusé déjà envoyé.');
  });

  it('message illisible : ni accusé ni décision possibles', async () => {
    afficher();
    fireEvent.click(await screen.findByText('message illisible'));
    for (const nom of ['Accusé de réception', 'Accepter', 'Refuser']) {
      expect(screen.getByRole('button', { name: nom }).disabled).toBe(true);
    }
  });

  it('détails : données personnelles masquées par défaut, puis affichées sur demande', async () => {
    afficher();
    await ouvrirDetails();
    await screen.findByText('Identité');
    expect(screen.queryByText('Martin')).toBeNull();
    expect(screen.queryByText('claire@exemple.test')).toBeNull();
    expect(screen.getByText('Ingénieure')).toBeTruthy(); // situation : non masquée
    expect(screen.getByText('Épargne, Héritage')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Afficher les données personnelles' }));
    expect(screen.getByText('Martin')).toBeTruthy();
    expect(screen.getByText('claire@exemple.test')).toBeTruthy();
    expect(screen.getByText(/ne pas faire de capture d’écran/)).toBeTruthy();
  });

  it('JSON brut : masqué aussi par défaut', async () => {
    afficher();
    await ouvrirDetails();
    fireEvent.click(await screen.findByRole('tab', { name: 'JSON brut' }));
    const json = document.querySelector('.boite-scpi__json').textContent;
    expect(json).toContain('"idDossier": "BS-2026-001041"');
    expect(json).not.toContain('Martin');
  });

  it('sélection d’un autre message ; message illisible : texte brut', async () => {
    afficher();
    const liste = await screen.findByRole('navigation', { name: 'Messages reçus' });
    fireEvent.click(within(liste).getByText('BS-2026-001042'));
    expect(
      screen.getByRole('heading', { name: 'Demande BS-2026-001042 — SCPI IRZE' }),
    ).toBeTruthy();
    await ouvrirDetails();
    expect(screen.getByText('aucun profil validé')).toBeTruthy();

    fireEvent.click(within(liste).getByText('sans clé'));
    expect(screen.getByRole('heading', { name: 'Message illisible' })).toBeTruthy();
    expect(screen.getByText('pas du json')).toBeTruthy();
  });

  it('recherche par dossier ou code SCPI', async () => {
    afficher();
    const champ = await screen.findByRole('searchbox', { name: /Rechercher/ });
    fireEvent.change(champ, { target: { value: 'irze' } });
    const liste = screen.getByRole('navigation', { name: 'Messages reçus' });
    expect(elements(liste)).toHaveLength(1);
    fireEvent.change(champ, { target: { value: 'BS-2026-009999' } });
    expect(screen.getByText('Aucun résultat.')).toBeTruthy();
  });

  it('détails de l’investisseur repliés par défaut ; ouverts puis refermés', async () => {
    afficher();
    const volet = await screen.findByRole('button', { name: /Investisseur, KYC et justificatifs/ });
    expect(volet.getAttribute('aria-expanded')).toBe('false');
    expect(volet.textContent).toContain('données personnelles masquées · 1 pièce');
    expect(screen.queryByText('Identité')).toBeNull();
    fireEvent.click(volet);
    expect(volet.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('Identité')).toBeTruthy();
    fireEvent.click(volet);
    expect(screen.queryByText('Identité')).toBeNull();
  });

  it('menu : une section à la fois, avec ses compteurs', async () => {
    afficher();
    const menu = await screen.findByRole('navigation', { name: 'Sections de la boîte' });
    await waitFor(() =>
      expect(within(menu).getByRole('button', { name: 'Dossiers reçus 3' })).toBeTruthy(),
    );
    expect(within(menu).getByRole('button', { name: 'Virements reçus 0' })).toBeTruthy();
    expect(within(menu).getByRole('button', { name: 'Mandats 0' })).toBeTruthy();
    expect(within(menu).getByRole('button', { name: 'Revenus 0' })).toBeTruthy();
    fireEvent.click(within(menu).getByRole('button', { name: 'Mandats 0' }));
    expect(screen.getByText('Aucun mandat reçu pour l’instant.')).toBeTruthy();
    expect(screen.queryByRole('navigation', { name: 'Messages reçus' })).toBeNull();
    fireEvent.click(within(menu).getByRole('button', { name: 'Revenus 0' }));
    expect(screen.getByRole('heading', { name: 'Verser les revenus' })).toBeTruthy();
  });

  it('filtres : à traiter, acceptés, refusés (décision appliquée = la première)', async () => {
    afficher(vi.fn().mockResolvedValue(AVEC_DECISIONS));
    const liste = await screen.findByRole('navigation', { name: 'Messages reçus' });
    const filtrer = (nom) => fireEvent.click(within(liste).getByRole('button', { name: nom }));
    const numeros = () => [...elements(liste)].map((e) => e.textContent.slice(0, 14));
    filtrer('Acceptés'); // 001041 : acceptée puis refusée -> l'acceptation s'applique
    expect(numeros()).toEqual(['BS-2026-001041']);
    filtrer('Refusés');
    expect(numeros()).toEqual(['BS-2026-001042']);
    filtrer('À traiter');
    expect(elements(liste)).toHaveLength(1); // message illisible
    expect(document.querySelector('.boite-scpi__chiffres-entete').textContent).toBe(
      'à traiter0acceptés1doublons1',
    );
    filtrer('Tous');
    expect(elements(liste)).toHaveLength(3);
  });

  it('étapes du dossier : reçu, décision appliquée (la première), virement rapproché', async () => {
    afficher(
      vi.fn().mockResolvedValue({
        ...DONNEES,
        decisions: {
          'BS-2026-001041': [
            { idMessage: 'd-2', decision: 'REFUSEE', envoyeeLe: '2026-11-30T15:00:00.000Z' },
            {
              idMessage: 'd-1',
              decision: 'ACCEPTEE',
              referenceVirement: 'SIP-TREU-20261130-4HX8QA',
              envoyeeLe: '2026-11-30T14:00:00.000Z',
            },
          ],
        },
        virements: [
          {
            idMessage: 'v-1',
            montant: 1000,
            libelle: 'SIP-TREU-20261130-4HX8QA',
            statut: 'rapproche',
            idDossier: 'BS-2026-001041',
            dateJouissance: '2027-05-01',
            recuLe: '2026-12-01T10:00:00.000Z',
          },
        ],
      }),
    );
    const etapes = await screen.findByRole('list', { name: 'Étapes du dossier' });
    const [recu, decision, virement] = within(etapes).getAllByRole('listitem');
    expect(recu.className).toContain('faite');
    expect(decision.textContent).toBe('✓AcceptéSIP-TREU-20261130-4HX8QA');
    expect(virement.textContent).toContain('jouissance au 01/05/2027');
    expect(virement.className).toContain('faite');
  });

  it('dossier refusé : étape en refus, pas de virement', async () => {
    afficher(vi.fn().mockResolvedValue(AVEC_DECISIONS));
    const liste = await screen.findByRole('navigation', { name: 'Messages reçus' });
    fireEvent.click(within(liste).getByText('BS-2026-001042'));
    const etapes = await screen.findByRole('list', { name: 'Étapes du dossier' });
    const [, decision, virement] = within(etapes).getAllByRole('listitem');
    expect(decision.textContent).toBe('✕Refusé');
    expect(virement.className).not.toContain('faite');
  });

  it('nom de la SCPI (message récent) : dans la liste et le titre', async () => {
    afficher(
      vi.fn().mockResolvedValue({
        ...DONNEES,
        messages: [
          {
            ...DONNEES.messages[0],
            doublon: false,
            message: dossier('BS-2026-001041', 'a', { nomSCPI: 'Transitions Europe' }),
          },
        ],
      }),
    );
    expect(
      await screen.findByRole('heading', {
        name: 'Demande BS-2026-001041 — Transitions Europe (TREU)',
      }),
    ).toBeTruthy();
    const liste = screen.getByRole('navigation', { name: 'Messages reçus' });
    expect(within(liste).getByText('Transitions Europe')).toBeTruthy();
  });

  it('actualiser : nouvelle lecture', async () => {
    const lire = afficher();
    fireEvent.click(await screen.findByRole('button', { name: 'Actualiser' }));
    await waitFor(() => expect(lire).toHaveBeenCalledTimes(2));
  });

  it.each([
    [{ active: false, connecte: false, topic: null }, 'Kafka désactivé'],
    [
      { active: true, connecte: false, topic: 't', erreur: 'NetworkError' },
      'Kafka injoignable (NetworkError)',
    ],
  ])('état Kafka %#', async (kafka, texte) => {
    afficher(
      vi.fn().mockResolvedValue({
        kafka,
        compteurs: { lus: 0, doublons: 0, invalides: 0 },
        messages: [],
      }),
    );
    expect(await screen.findByText(texte)).toBeTruthy();
    expect(screen.getByText('Aucun message reçu pour l’instant.')).toBeTruthy();
  });

  it('backend injoignable : message d’erreur', async () => {
    afficher(vi.fn().mockRejectedValue(new Error('La société de gestion ne répond pas (502).')));
    expect((await screen.findByRole('alert')).textContent).toContain('societe-gestion est lancé');
  });

  // US-15 : référence fixée à l'acceptation, virements reçus et leur rapprochement
  it('acceptation : la référence de virement fixée par la SCPI est affichée', async () => {
    afficher(vi.fn().mockResolvedValue(AVEC_DECISIONS));
    expect((await screen.findAllByText('SIP-COME-20261130-4HX8QA')).length).toBeGreaterThan(0);
  });

  it('virements reçus : rapproché (dossier, jouissance) ou anomalie (motif)', async () => {
    afficher(
      vi.fn().mockResolvedValue({
        ...DONNEES,
        virements: [
          {
            idMessage: 'v-2',
            montant: 10,
            libelle: 'Souscription',
            statut: 'anomalie',
            motifAnomalie: 'Référence de virement absente du libellé',
            recuLe: '2026-11-24T10:05:00.000Z',
          },
          {
            idMessage: 'v-1',
            montant: 3000,
            libelle: 'SIP-COME-20261113-4HX8QA',
            statut: 'rapproche',
            idDossier: 'BS-2026-001041',
            dateJouissance: '2027-05-01',
            recuLe: '2026-11-24T10:00:00.000Z',
          },
        ],
      }),
    );
    await allerA('Virements reçus');
    const tableau = await screen.findByRole('table');
    const lignes = within(tableau).getAllByRole('row');
    expect(lignes[1].textContent).toContain('anomalie Référence de virement absente du libellé');
    expect(lignes[2].textContent).toContain(
      'rapproché dossier BS-2026-001041 — paiement envoyé, jouissance au 01/05/2027',
    );
  });

  it('aucun virement reçu : message', async () => {
    afficher();
    await allerA('Virements reçus');
    expect(await screen.findByText('Aucun virement reçu pour l’instant.')).toBeTruthy();
  });
});

describe('remise à zéro des données de test', () => {
  const BILAN = {
    erreur: null,
    resultats: {
      plateforme: { dossiers: 2, messagesTraites: 1 },
      banque: { virements: 1 },
      scpi: {
        decisions: 2,
        virements: 0,
        messagesBoite: 3,
        kafka: { active: true, messagesEffaces: { a: 3, b: 2 } },
      },
    },
  };
  const ouvrir = async () =>
    fireEvent.click(
      await screen.findByRole('button', { name: 'Remettre à zéro les données de test' }),
    );

  it('confirmation demandée ; Annuler : rien n’est effacé', async () => {
    const remettre = vi.fn();
    afficher(undefined, true, vi.fn(), vi.fn(), remettre);
    await ouvrir();
    const dialogue = screen.getByRole('alertdialog', { name: 'Effacer toutes les demandes ?' });
    expect(dialogue.textContent).toContain('y compris les essais des autres personnes');
    fireEvent.click(within(dialogue).getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(remettre).not.toHaveBeenCalled();
  });

  it('confirmée : tout effacé, bilan par backend, boîte relue', async () => {
    const lire = vi.fn().mockResolvedValue(DONNEES);
    const remettre = vi.fn().mockResolvedValue(BILAN);
    afficher(lire, true, vi.fn(), vi.fn(), remettre);
    await ouvrir();
    fireEvent.click(screen.getByRole('button', { name: 'Oui, tout effacer' }));
    const bilan = await screen.findByRole('status');
    expect(bilan.textContent).toContain('Données de test effacées');
    expect(bilan.textContent).toContain('SCPI Invest : 2 dossiers, 1 message traité');
    expect(bilan.textContent).toContain('Banque : 1 virement émis');
    expect(bilan.textContent).toContain(
      'SCPI : 2 décisions, 0 virement reçu, 3 messages de la boîte ; 5 messages Kafka effacés',
    );
    expect(remettre).toHaveBeenCalledOnce();
    await waitFor(() => expect(lire).toHaveBeenCalledTimes(2));
  });

  it('étape en échec ou Kafka refusé : remise incomplète signalée', async () => {
    const remettre = vi.fn().mockResolvedValue({
      erreur: 'Banque ne répond pas (502) : remise à zéro arrêtée à cette étape.',
      resultats: { plateforme: { dossiers: 0, messagesTraites: 0 } },
    });
    afficher(undefined, true, vi.fn(), vi.fn(), remettre);
    await ouvrir();
    fireEvent.click(screen.getByRole('button', { name: 'Oui, tout effacer' }));
    const alerte = await screen.findByRole('alert');
    expect(alerte.textContent).toContain('Remise à zéro incomplète');
    expect(alerte.textContent).toContain('Banque ne répond pas (502)');
  });

  it.each([
    [{ active: false }, 'Kafka désactivé ici : aucun message à effacer'],
    [{ active: true, erreur: 'Error : refusé' }, 'effacement des messages Kafka impossible'],
    [{ active: true, messagesEffaces: { a: 1 } }, '1 message Kafka effacé'],
  ])('Kafka %j : « %s »', (kafka, texte) => {
    render(
      <BilanRemise
        bilan={{
          erreur: null,
          resultats: { scpi: { decisions: 1, virements: 1, messagesBoite: 1, kafka } },
        }}
      />,
    );
    expect(document.body.textContent).toContain(texte);
  });

  it('US-18 : mouvements de la banque, prélèvements et mandats de la SCPI', () => {
    render(
      <BilanRemise
        bilan={{
          erreur: null,
          resultats: {
            plateforme: { dossiers: 2, messagesTraites: 3, revenus: 2 },
            banque: { virements: 1, mouvements: 3 },
            scpi: {
              decisions: 1,
              virements: 0,
              prelevements: 2,
              revenus: 4,
              messagesBoite: 1,
              mandats: 1,
              kafka: { active: false },
            },
          },
        }}
      />,
    );
    expect(document.body.textContent).toContain(
      'SCPI Invest : 2 dossiers, 3 message traités, 2 revenus reçus',
    );
    expect(document.body.textContent).toContain('Banque : 1 virement émis, 3 mouvements');
    expect(document.body.textContent).toContain(
      'SCPI : 1 décision, 0 virement reçu, 2 prélèvements, 4 revenus versés, 1 message de la boîte, 1 mandat ;',
    );
  });

  it('appel en erreur inattendue : message affiché', async () => {
    afficher(undefined, true, vi.fn(), vi.fn(), vi.fn().mockRejectedValue(new Error('Panne.')));
    await ouvrir();
    fireEvent.click(screen.getByRole('button', { name: 'Oui, tout effacer' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Panne.');
  });
});

describe('formatage', () => {
  it('euros, dates, masquage', () => {
    expect(euros(1000)).toMatch(/1\s?000,00\s?€/);
    expect(euros(undefined)).toBe('—');
    expect(date(null)).toBe('—');
    const m = masquer({ investisseur: { email: 'a@b', identite: { nom: 'X' } } });
    expect(m).toEqual({ investisseur: { email: '•••', identite: { nom: '•••' } } });
    expect(masquer({ idDossier: 'BS-2026-000001' })).toEqual({ idDossier: 'BS-2026-000001' });
  });
});
