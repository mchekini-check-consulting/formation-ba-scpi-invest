import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErreurApi } from '../auth.js';
import Investir from './Investir.jsx';

afterEach(cleanup);

// SCPI du critère d'acceptation : part à 200 €, minimum 1 000 € (5 parts)
const FICHE = {
  id: 7,
  nom: 'SCPI Exemple',
  gerant: 'Gestion Exemple',
  minimum: 1000,
  minimumParts: 5,
  fraisSouscription: 10,
  prixPart: { annee: 2026, valeur: 200 },
  // Correction US-11 : démembrement sur 5 ans (nue-propriété 80 %) et 10 ans (65 %)
  demembrement: true,
  durees: [
    { duree: 5, prixNuePropriete: 160, prixUsufruit: 40 },
    { duree: 10, prixNuePropriete: 130, prixUsufruit: 70 },
  ],
};

function Arrivee() {
  const { pathname, state } = useLocation();
  return <p data-testid="arrivee">{`${pathname} ${state?.transmise ? 'transmise' : ''}`}</p>;
}

async function afficher({ adresse = '/investir/7', ...options } = {}) {
  const props = {
    lire: vi.fn().mockResolvedValue(FICHE),
    creer: vi.fn().mockResolvedValue({ id: 42 }),
    allerA: vi.fn(),
    seDeconnecter: vi.fn().mockResolvedValue(undefined),
    chargerIdentite: () => Promise.resolve({ nomComplet: '', email: '', profil: null }),
    ...options,
  };
  await act(async () => {
    render(
      <MemoryRouter initialEntries={[adresse]}>
        <Routes>
          <Route path="/investir/:id" element={<Investir {...props} />} />
          <Route path="*" element={<Arrivee />} />
        </Routes>
      </MemoryRouter>,
    );
  });
  return props;
}

const texte = () => document.body.textContent.replace(/[  ]/g, ' ');
const champ = () => screen.getByLabelText('Nombre de parts');
const bouton = () => screen.getByRole('button', { name: /Valider ma demande/ });
const saisir = (valeur) => fireEvent.change(champ(), { target: { value: valeur } });
// Ligne du récapitulatif (les frais figurent aussi dans les pastilles du bandeau)
const ligne = (libelle) =>
  within(screen.getByRole('region', { name: 'Récapitulatif' }))
    .getByText(libelle, { selector: 'dt' })
    .closest('div')
    .querySelector('dd').textContent;

describe('écran Investir (US-11)', () => {
  it('règle 1 : rappelle la SCPI, sa société de gestion, son prix et son minimum', async () => {
    const { lire } = await afficher();
    expect(lire).toHaveBeenCalledWith('7');
    expect(
      screen.getByRole('heading', { level: 1, name: 'Investir dans SCPI Exemple' }),
    ).toBeTruthy();
    expect(texte()).toContain('Société de gestion · Gestion Exemple');
    // Maquette « en-têtes homogènes » : rappel de la SCPI en pastilles du bandeau
    const pastilles = within(screen.getByRole('list', { name: 'Résumé' }))
      .getAllByRole('listitem')
      .map((li) => li.textContent.replace(/\s/g, ' '));
    expect(pastilles).toEqual([
      'Demande de souscription',
      'Prix de part 200 €',
      'Minimum 1 000 € · 5 parts',
      'Frais de souscription 10,00 %',
    ]);
    // Décision PO : plus de cartes de chiffres clés dans le corps
    expect(document.querySelector('.fiche__chiffres')).toBeNull();
    expect(texte()).toContain('Montant de votre demande');
  });

  it('bandeau : prix et minimum non communiqués, minimum sans nombre de parts', async () => {
    await afficher({
      lire: vi
        .fn()
        .mockResolvedValue({ ...FICHE, gerant: null, prixPart: null, minimumParts: null }),
    });
    const pastilles = within(screen.getByRole('list', { name: 'Résumé' }))
      .getAllByRole('listitem')
      .map((li) => li.textContent.replace(/\s/g, ' '));
    expect(pastilles[1]).toBe('Prix de part Non communiqué');
    expect(pastilles[2]).toBe('Minimum 1 000 €');
  });

  it('bandeau : « Simuler cet investissement » et « Comparer » avec cette SCPI', async () => {
    await afficher();
    expect(
      screen.getByRole('link', { name: 'Simuler cet investissement' }).getAttribute('href'),
    ).toBe('/simulation?scpi=7:1&retour=%2Finvestir%2F7');
    expect(screen.getByRole('link', { name: 'Comparer' }).getAttribute('href')).toBe(
      '/comparaison?scpi=7',
    );
  });

  it('ouverture : minimum proposé, pleine propriété par défaut, récapitulatif rempli', async () => {
    await afficher();
    expect(champ().value).toBe('5');
    expect(screen.getByRole('radio', { name: /Pleine propriété/ }).checked).toBe(true);
    expect(ligne('Nombre de parts')).toBe('5');
    expect(ligne('Type d’investissement')).toBe('Pleine propriété');
    expect(ligne('Frais de souscription').replace(/\s/g, ' ')).toBe('10,00 %');
    expect(bouton().disabled).toBe(false);
  });

  it('scénario « saisie d’un nombre non entier impossible » : la virgule n’est pas saisie', async () => {
    await afficher();
    saisir('2,5');
    expect(champ().value).toBe('25');
    expect(texte()).toContain('5 000 €');
  });

  it('scénario « minimum non atteint » : message et bouton inactif', async () => {
    await afficher();
    saisir('4');
    expect(screen.getByRole('alert').textContent.replace(/[  ]/g, ' ')).toBe(
      'Le minimum à investir pour cette SCPI est de 1 000 €, soit 5 parts.',
    );
    expect(texte()).not.toContain('Non atteint'); // un seul message, plus de jauge
    expect(texte()).toContain('800 €');
    expect(champ().getAttribute('aria-invalid')).toBe('true');
    expect(bouton().disabled).toBe(true);
  });

  it('scénario « nombre de parts à zéro » : message et bouton inactif', async () => {
    await afficher();
    saisir('0');
    expect(screen.getByRole('alert').textContent).toBe(
      'Saisissez un nombre entier de parts supérieur à 0.',
    );
    expect(ligne('Nombre de parts')).toBe('—');
    expect(bouton().disabled).toBe(true);
  });

  it('règle 5 : le récapitulatif suit le type choisi', async () => {
    await afficher();
    fireEvent.click(screen.getByRole('radio', { name: /Usufruit/ }));
    expect(ligne('Type d’investissement')).toBe('Usufruit');
  });

  it('scénario « demande valide » : dossier créé puis suivi ouvert avec le message', async () => {
    const { creer } = await afficher();
    saisir('6');
    await act(async () => fireEvent.click(bouton()));
    expect(creer).toHaveBeenCalledWith({ scpiId: 7, nombreParts: 6, type: 'pleine_propriete' });
    expect(screen.getByTestId('arrivee').textContent).toBe('/demandes/42 transmise');
  });

  // Correction US-11 : durée du démembrement et décote
  it('pleine propriété : pas de choix de durée', async () => {
    await afficher();
    expect(screen.queryByRole('group', { name: 'Durée du démembrement' })).toBeNull();
    expect(ligne('Prix de part')).toBe('200 €');
  });

  it('nue-propriété : durées de la SCPI avec leur prix, la plus courte choisie d’abord', async () => {
    await afficher();
    saisir('8');
    fireEvent.click(screen.getByRole('radio', { name: /Nue-propriété/ }));
    const durees = screen.getByRole('group', { name: 'Durée du démembrement' });
    expect(within(durees).getByRole('radio', { name: /5 ans/ }).checked).toBe(true);
    expect(texte()).toContain('5 ans160 € la part');
    expect(texte()).toContain('10 ans130 € la part');
    expect(ligne('Prix de part après décote')).toBe('160 €');
    expect(ligne('Durée du démembrement')).toBe('5 ans');
    expect(ligne('Type d’investissement')).toBe('Nue-propriété');
  });

  it('nue-propriété sur 10 ans : montant après décote, durée envoyée avec la demande', async () => {
    const { creer } = await afficher();
    saisir('8');
    fireEvent.click(screen.getByRole('radio', { name: /Nue-propriété/ }));
    fireEvent.click(screen.getByRole('radio', { name: /10 ans/ }));
    expect(ligne('Prix de part après décote')).toBe('130 €');
    expect(texte()).toContain('1 040 €');
    await act(async () => fireEvent.click(bouton()));
    expect(creer).toHaveBeenCalledWith({
      scpiId: 7,
      nombreParts: 8,
      type: 'nue_propriete',
      dureeDemembrement: 10,
    });
  });

  it('usufruit : la part coûte plus cher quand la durée s’allonge', async () => {
    await afficher();
    saisir('30');
    fireEvent.click(screen.getByRole('radio', { name: /Usufruit/ }));
    expect(texte()).toContain('5 ans40 € la part');
    expect(texte()).toContain('10 ans70 € la part');
    fireEvent.click(screen.getByRole('radio', { name: /10 ans/ }));
    expect(ligne('Prix de part après décote')).toBe('70 €');
    // Durée gardée en repassant en nue-propriété
    fireEvent.click(screen.getByRole('radio', { name: /Nue-propriété/ }));
    expect(ligne('Durée du démembrement')).toBe('10 ans');
  });

  it('minimum comparé au montant payé : 7 parts en nue-propriété sur 10 ans refusées', async () => {
    await afficher();
    saisir('7');
    fireEvent.click(screen.getByRole('radio', { name: /Nue-propriété/ }));
    fireEvent.click(screen.getByRole('radio', { name: /10 ans/ }));
    // 1 000 € ÷ 130 € = 7,7 -> 8 parts (et non les 5 parts de la pleine propriété)
    const message = screen.getByRole('alert').textContent;
    expect(message).toMatch(/^Le minimum à investir pour cette SCPI est de 1\s000\s€/);
    expect(message).toContain('soit 8 parts.');
    expect(bouton().disabled).toBe(true);
  });

  it('SCPI sans démembrement : nue-propriété et usufruit grisés, « Non proposé par cette SCPI »', async () => {
    await afficher({
      lire: vi.fn().mockResolvedValue({ ...FICHE, demembrement: false, durees: [] }),
    });
    expect(screen.getByRole('radio', { name: /Nue-propriété/ }).disabled).toBe(true);
    expect(screen.getByRole('radio', { name: /Usufruit/ }).disabled).toBe(true);
    expect(screen.getByRole('radio', { name: /Pleine propriété/ }).disabled).toBe(false);
    expect(screen.getAllByText('Non proposé par cette SCPI')).toHaveLength(2);
  });

  it('demande refusée par le backend : message affiché, nouvelle tentative possible', async () => {
    const creer = vi.fn().mockRejectedValue(new ErreurApi(400, 'Refus du backend'));
    await afficher({ creer });
    await act(async () => fireEvent.click(bouton()));
    expect(screen.getByRole('alert').textContent).toBe('Refus du backend');
    expect(bouton().disabled).toBe(false);
    saisir('7');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('KYC non validé (403) : message dédié et lien vers le formulaire KYC', async () => {
    const creer = vi.fn().mockRejectedValue(new ErreurApi(403, 'Refus du backend'));
    await afficher({ creer });
    await act(async () => fireEvent.click(bouton()));
    expect(screen.getByRole('alert').textContent).toBe(
      'Votre KYC doit être validé avant de pouvoir investir. Complétez-le pour envoyer votre demande.',
    );
    fireEvent.click(screen.getByRole('link', { name: 'Compléter mon KYC' }));
    expect(screen.getByTestId('arrivee').textContent).toBe('/connaissance-client ');
  });

  it('SCPI absente du catalogue : message et lien vers le Catalogue', async () => {
    await afficher({
      lire: vi.fn().mockRejectedValue(new ErreurApi(404, 'Cette SCPI n’est pas disponible')),
    });
    expect(
      screen.getByRole('heading', { level: 1, name: 'Cette SCPI n’est pas disponible' }),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Retour au catalogue' }).getAttribute('href')).toBe(
      '/catalogue',
    );
  });

  it('service indisponible : message d’erreur', async () => {
    await afficher({ lire: vi.fn().mockRejectedValue(new ErreurApi(503, 'Indisponible')) });
    expect(screen.getByRole('alert').textContent).toBe('Indisponible');
  });

  it('session expirée : retour à la connexion', async () => {
    const { allerA } = await afficher({ lire: vi.fn().mockRejectedValue(new ErreurApi(401, '')) });
    expect(allerA).toHaveBeenCalledWith('/connexion');
  });

  it('chargement en cours : message d’attente', async () => {
    await afficher({ lire: vi.fn(() => new Promise(() => {})) });
    expect(texte()).toContain('Chargement…');
  });

  it('ouvert depuis le comparateur : « Retour au comparateur », vers la même sélection', async () => {
    await afficher({ adresse: '/investir/7?retour=%2Fcomparaison%3Fscpi%3D7%2C3' });
    const retour = screen.getByRole('link', { name: /Retour au comparateur/ });
    expect(retour.getAttribute('href')).toBe('/comparaison?scpi=7,3');
    expect(screen.queryByRole('link', { name: /Retour à la fiche/ })).toBeNull();
    // « Simuler » ramènera ensuite à Investir, qui garde son propre retour
    expect(
      screen.getByRole('link', { name: 'Simuler cet investissement' }).getAttribute('href'),
    ).toBe(
      '/simulation?scpi=7:1&retour=%2Finvestir%2F7%3Fretour%3D%252Fcomparaison%253Fscpi%253D7%252C3',
    );
  });

  it('ouvert depuis le catalogue : « Retour au catalogue »', async () => {
    await afficher({ adresse: '/investir/7?retour=%2Fcatalogue' });
    expect(screen.getByRole('link', { name: /Retour au catalogue/ }).getAttribute('href')).toBe(
      '/catalogue',
    );
  });

  it('« Retour à la fiche » ramène à la fiche de la SCPI', async () => {
    await afficher();
    expect(screen.getByRole('link', { name: /Retour à la fiche/ }).getAttribute('href')).toBe(
      '/catalogue/7',
    );
  });
});
