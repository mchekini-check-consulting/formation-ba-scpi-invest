import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErreurApi } from '../auth.js';
import MesSimulations, { MENTION } from './MesSimulations.jsx';
import { LISTE_INDISPONIBLE } from './regles.js';

afterEach(cleanup);

const SCPIS = [
  { id: 1, nom: 'Iroko Zen' },
  { id: 2, nom: 'Transitions Europe' },
];
const ligne = (scpiId) => ({
  scpiId,
  parts: 10,
  type: 'pleine-propriete',
  dureeDemembrement: null,
  duree: 10,
});
const RETRAITE = {
  id: 7,
  nom: 'Retraite',
  note: 'À comparer avec Mistral',
  lignes: [ligne(1), ligne(2)],
  montant: 4020,
  revenusNetsAn: 193.86,
  duree: 15,
  creeLe: '2026-11-28T09:00:00Z',
};
const PROJET = {
  id: 8,
  nom: 'Projet',
  note: null,
  lignes: [ligne(2)],
  montant: 610000,
  revenusNetsAn: null,
  duree: 10,
  creeLe: '2026-12-02T09:00:00Z',
};

async function afficher(options = {}) {
  const api = {
    lister: vi.fn().mockResolvedValue([RETRAITE, PROJET]),
    renommer: vi.fn(async (id, nom) => ({ ...RETRAITE, nom })),
    dupliquer: vi.fn().mockResolvedValue({ ...RETRAITE, id: 9, nom: 'Retraite (copie)' }),
    supprimer: vi.fn().mockResolvedValue(null),
    ...options.api,
  };
  const props = {
    api,
    lireScpis: vi.fn().mockResolvedValue(SCPIS),
    allerA: vi.fn(),
    seDeconnecter: vi.fn().mockResolvedValue(undefined),
    chargerIdentite: () => Promise.resolve({ nomComplet: '', email: '', profil: null }),
    ...options.props,
  };
  await act(async () => {
    render(
      <MemoryRouter>
        <MesSimulations {...props} />
      </MemoryRouter>,
    );
  });
  return { api, props };
}

const texte = (el = document.body) => el.textContent.replace(/\s/g, ' ');
const lignes = () => screen.getAllByRole('row').slice(1);
const ligneDe = (nom) => lignes().find((tr) => within(tr).queryByText(nom));
const menu = (nom) =>
  fireEvent.click(within(ligneDe(nom)).getByRole('button', { name: /Plus d’actions/ }));

describe('écran « Mes simulations »', () => {
  it('menu : pas d’entrée « Mes simulations », « Simulation » reste sélectionné', async () => {
    await afficher();
    expect(screen.queryByRole('link', { name: 'Mes simulations' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Simulation' }).getAttribute('aria-current')).toBe(
      'page',
    );
  });

  it('tableau : nom, SCPI, note, montant, revenus nets, durée, date, plus récentes d’abord', async () => {
    await afficher();
    expect(screen.getByRole('heading', { level: 1, name: 'Mes simulations' })).toBeTruthy();
    const bandeau = document.querySelector('.application__haut .bandeau-page');
    // Maquette A : retour à la simulation, fil, nombre et date de la dernière
    expect(
      within(bandeau)
        .getByRole('link', { name: /Retour à la simulation/ })
        .getAttribute('href'),
    ).toBe('/simulation');
    expect(texte(bandeau)).toContain('Simulation › Mes simulations');
    expect(
      within(within(bandeau).getByRole('list', { name: 'Résumé' }))
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['2 simulations enregistrées', 'Dernière le 02/12/2026']);
    expect(
      screen.getByRole('heading', { level: 2, name: 'Simulations enregistrées' }),
    ).toBeTruthy();
    // Recherche et tri figés sous le bandeau
    const outils = document.querySelector('.application__haut .application__outils');
    expect(within(outils).getByRole('searchbox')).toBeTruthy();
    expect(within(outils).getByLabelText('Trier')).toBeTruthy();
    expect(lignes().map((tr) => within(tr).getAllByRole('link')[0].textContent)).toEqual([
      'Projet',
      'Retraite',
    ]);
    const retraite = texte(ligneDe('Retraite'));
    for (const attendu of [
      'Iroko Zen, Transitions Europe',
      ' · À comparer avec Mistral',
      '4 020 €',
      '193,86 € / an',
      '15 ans',
      '28/11/2026',
    ]) {
      expect(retraite).toContain(attendu);
    }
    expect(texte(ligneDe('Projet'))).toContain('Non communiqué');
    // Photo du Catalogue de la première SCPI, revenus et durée en pastilles
    expect(
      ligneDe('Retraite').querySelector('img.mes-simulations__photo').getAttribute('alt'),
    ).toBe('');
    expect(ligneDe('Retraite').querySelector('.mes-simulations__duree').textContent).toBe('15 ans');
    expect(screen.getByText(MENTION)).toBeTruthy();
  });

  it('ouvrir : écran Simuler rempli ; « + Nouvelle simulation »', async () => {
    await afficher();
    const liens = within(ligneDe('Retraite')).getAllByRole('link');
    expect(liens.map((a) => a.getAttribute('href'))).toEqual([
      '/simulation?simulation=7&retour=%2Fsimulations',
      '/simulation?simulation=7&retour=%2Fsimulations',
    ]);
    const nouvelle = screen.getByRole('link', { name: '+ Nouvelle simulation' });
    expect(nouvelle.getAttribute('href')).toBe('/simulation?nouvelle&retour=%2Fsimulations');
    expect(nouvelle.className).toBe('fiche__bouton fiche__bouton--principal');
    expect(nouvelle.closest('.bandeau-page')).toBeTruthy();
  });

  it('une seule simulation : pastille au singulier', async () => {
    await afficher({ api: { lister: vi.fn().mockResolvedValue([RETRAITE]) } });
    expect(screen.getByRole('list', { name: 'Résumé' }).firstChild.textContent).toBe(
      '1 simulation enregistrée',
    );
  });

  it('recherche par nom ou SCPI ; aucun résultat', async () => {
    await afficher();
    const recherche = screen.getByRole('searchbox', { name: /Rechercher une simulation/ });
    fireEvent.change(recherche, { target: { value: 'iroko' } });
    expect(lignes()).toHaveLength(1);
    fireEvent.change(recherche, { target: { value: 'zzz' } });
    expect(screen.queryByRole('table')).toBeNull();
    expect(texte()).toContain('Aucune simulation ne correspond à votre recherche.');
  });

  it('tri par nom', async () => {
    await afficher();
    fireEvent.change(screen.getByLabelText('Trier'), { target: { value: 'nom' } });
    expect(lignes().map((tr) => within(tr).getAllByRole('link')[0].textContent)).toEqual([
      'Projet',
      'Retraite',
    ]);
    fireEvent.change(screen.getByLabelText('Trier'), { target: { value: 'anciennes' } });
    expect(within(lignes()[0]).getAllByRole('link')[0].textContent).toBe('Retraite');
  });

  it('menu ⋯ : dupliquer ; investir dans chaque SCPI', async () => {
    const { api } = await afficher();
    menu('Retraite');
    expect(screen.getByRole('link', { name: 'Investir dans Iroko Zen' }).getAttribute('href')).toBe(
      '/investir/1?retour=%2Fsimulations',
    );
    expect(screen.getByRole('link', { name: 'Investir dans Transitions Europe' })).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Dupliquer' })));
    expect(api.dupliquer).toHaveBeenCalledWith(7);
    expect(screen.getByRole('status').textContent).toBe('Simulation « Retraite » dupliquée');
    expect(lignes()).toHaveLength(3);
  });

  it('menu ⋯ : se referme (bouton, Échap)', async () => {
    await afficher();
    menu('Retraite');
    menu('Retraite');
    expect(screen.queryByRole('button', { name: 'Dupliquer' })).toBeNull();
    menu('Retraite');
    fireEvent.keyDown(within(ligneDe('Retraite')).getByRole('button', { name: /Plus/ }), {
      key: 'Escape',
    });
    expect(screen.queryByRole('button', { name: 'Dupliquer' })).toBeNull();
  });

  it('renommer dans une fenêtre ; Annuler ; refus', async () => {
    const { api } = await afficher();
    menu('Retraite');
    fireEvent.click(screen.getByRole('button', { name: 'Renommer' }));
    const fenetre = screen.getByRole('dialog', { name: 'Renommer la simulation' });
    fireEvent.change(within(fenetre).getByLabelText('Nom de la simulation'), {
      target: { value: ' Retraite 2040 ' },
    });
    await act(async () =>
      fireEvent.click(within(fenetre).getByRole('button', { name: 'Renommer' })),
    );
    expect(api.renommer).toHaveBeenCalledWith(7, 'Retraite 2040');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(ligneDe('Retraite 2040')).toBeTruthy();

    menu('Retraite 2040');
    fireEvent.click(screen.getByRole('button', { name: 'Renommer' }));
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByRole('dialog')).toBeNull();

    api.renommer.mockRejectedValueOnce(new ErreurApi(400, 'Nom invalide'));
    menu('Retraite 2040');
    fireEvent.click(screen.getByRole('button', { name: 'Renommer' }));
    await act(async () =>
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Renommer' })),
    );
    expect(within(screen.getByRole('dialog')).getByRole('alert').textContent).toBe('Nom invalide');
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('supprimer après confirmation ; « Annuler » ne supprime rien ; refus', async () => {
    const { api } = await afficher();
    menu('Retraite');
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer' }));
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(api.supprimer).not.toHaveBeenCalled();

    menu('Retraite');
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer' }));
    const fenetre = screen.getByRole('alertdialog');
    expect(fenetre.textContent).toContain('« Retraite » sera définitivement supprimée');
    await act(async () =>
      fireEvent.click(within(fenetre).getByRole('button', { name: 'Supprimer' })),
    );
    expect(api.supprimer).toHaveBeenCalledWith(7);
    expect(lignes()).toHaveLength(1);
    expect(screen.getByRole('status').textContent).toBe('Simulation « Retraite » supprimée');

    api.supprimer.mockRejectedValueOnce(new ErreurApi(404, 'Introuvable'));
    menu('Projet');
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer' }));
    await act(async () =>
      fireEvent.click(
        within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Supprimer' }),
      ),
    );
    expect(screen.getByRole('alert').textContent).toBe('Introuvable');
  });

  it('état vide : message, bouton et trois étapes, sans recherche ni tableau', async () => {
    await afficher({ api: { lister: vi.fn().mockResolvedValue([]) } });
    expect(texte()).toContain('Aucune simulation enregistrée pour l’instant.');
    expect(screen.getByRole('heading', { name: /pas encore enregistré/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Faire une simulation' }).getAttribute('href')).toBe(
      '/simulation?nouvelle&retour=%2Fsimulations',
    );
    expect(
      screen
        .getAllByRole('listitem')
        .map((li) => li.querySelector('strong')?.textContent)
        .filter(Boolean),
    ).toEqual(['Simulez', 'Enregistrez', 'Retrouvez-la ici']);
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
    // Bandeau : sous-titre seul, ni pastille ni action
    const bandeau = document.querySelector('.bandeau-page');
    expect(bandeau.querySelector('.fiche__pastilles')).toBeNull();
    expect(bandeau.querySelector('.fiche__actions')).toBeNull();
    expect(document.querySelector('.application__outils')).toBeNull();
  });

  it('liste indisponible ; noms des SCPI indisponibles ; session perdue', async () => {
    await afficher({
      api: { lister: vi.fn().mockRejectedValue(new ErreurApi(503, 'x')) },
    });
    expect(screen.getByRole('alert').textContent).toBe(LISTE_INDISPONIBLE);
    cleanup();
    await afficher({ props: { lireScpis: vi.fn().mockRejectedValue(new Error('x')) } });
    expect(lignes()).toHaveLength(2);
    cleanup();
    const { props } = await afficher({
      api: { lister: vi.fn().mockRejectedValue(new ErreurApi(401, 'x')) },
    });
    expect(props.allerA).toHaveBeenCalledWith('/connexion');
  });

  it('déconnexion depuis le menu', async () => {
    const { props } = await afficher();
    fireEvent.click(screen.getByRole('button', { name: /Se déconnecter/ }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Oui' })));
    expect(props.seDeconnecter).toHaveBeenCalled();
    expect(props.allerA).toHaveBeenCalledWith('/');
  });
});
