import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initiales, lireIdentite } from './identite.js';
import PageApplication from './PageApplication.jsx';
import Sidebar from './Sidebar.jsx';

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

// Écran de test avec la sidebar ; l'adresse courante est affichée pour vérifier la navigation
function Adresse() {
  return <p data-testid="adresse">{useLocation().pathname}</p>;
}

const SANS_IDENTITE = () => Promise.resolve({ nomComplet: '', email: '', profil: null });

function afficher(chemin = '/catalogue') {
  render(
    <MemoryRouter initialEntries={[chemin]}>
      <Routes>
        <Route
          path="*"
          element={
            <>
              <Sidebar actif="catalogue" chargerIdentite={SANS_IDENTITE} />
              <Adresse />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

const menu = () => screen.getByRole('navigation', { name: 'Menu de l’application' });
const liste = () => within(menu()).getByRole('list');
const adresse = () => screen.getByTestId('adresse').textContent;

describe('Sidebar de navigation (US-06)', () => {
  it('scénario 1 : entrées avec icône et libellé, Catalogue sélectionné', () => {
    afficher();
    const entrees = within(liste()).getAllByRole('listitem');
    expect(entrees.map((e) => e.textContent)).toEqual([
      'Catalogue',
      'Comparaison',
      'Simulation',
      'Mes simulations',
      'Portefeuille',
      'Versements programmés',
    ]);
    for (const entree of entrees) {
      expect(entree.querySelector('svg.sidebar__icone')).not.toBeNull();
    }
    const catalogue = within(menu()).getByRole('link', { name: 'Catalogue' });
    expect(catalogue.getAttribute('aria-current')).toBe('page');
  });

  it('scénario 2 : « Catalogue » mène à l’écran Catalogue', () => {
    afficher('/autre-ecran');
    fireEvent.click(within(menu()).getByRole('link', { name: 'Catalogue' }));
    expect(adresse()).toBe('/catalogue');
  });

  it.each([
    ['Comparaison', '/comparaison'],
    ['Simulation', '/simulation'],
    ['Mes simulations', '/simulations'],
    ['Portefeuille', '/portefeuille'],
    ['Versements programmés', '/versements/nouveau'],
    ['Infos fiscales', '/fiscalite'],
  ])('EN-03 : « %s » mène à %s', (libelle, chemin) => {
    afficher();
    fireEvent.click(within(menu()).getByRole('link', { name: libelle }));
    expect(adresse()).toBe(chemin);
  });

  it('écran actif autre que le Catalogue : aucune entrée sélectionnée', () => {
    render(<Sidebar actif="profil" chargerIdentite={SANS_IDENTITE} />);
    expect(screen.getByRole('link', { name: 'Catalogue' }).getAttribute('aria-current')).toBeNull();
  });

  it('logo vers l’accueil du catalogue', () => {
    afficher();
    fireEvent.click(within(menu()).getByRole('link', { name: 'SCPI Invest+ — catalogue' }));
    expect(adresse()).toBe('/catalogue');
  });

  it('flèche : déplie puis replie la barre', () => {
    afficher();
    const fleche = within(menu()).getByRole('button', { name: 'Déplier le menu' });
    expect(fleche.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(fleche);
    expect(menu().classList.contains('sidebar--deplie')).toBe(true);
    expect(fleche.getAttribute('aria-expanded')).toBe('true');
    expect(fleche.getAttribute('aria-label')).toBe('Replier le menu');
    fireEvent.click(fleche);
    expect(menu().classList.contains('sidebar--deplie')).toBe(false);
  });

  it('barre dépliée : reste dépliée sur l’écran suivant (nouvelle sidebar)', () => {
    afficher();
    fireEvent.click(within(menu()).getByRole('button', { name: 'Déplier le menu' }));
    cleanup();
    afficher('/comparaison');
    expect(menu().classList.contains('sidebar--deplie')).toBe(true);
    expect(within(menu()).getByRole('button', { name: 'Replier le menu' })).toBeTruthy();
  });

  it('barre repliée : reste repliée sur l’écran suivant', () => {
    localStorage.setItem('scpi-invest.sidebar-deplie', '1');
    afficher();
    expect(menu().classList.contains('sidebar--deplie')).toBe(true);
    fireEvent.click(within(menu()).getByRole('button', { name: 'Replier le menu' }));
    cleanup();
    afficher('/simulation');
    expect(menu().classList.contains('sidebar--deplie')).toBe(false);
  });

  it('stockage indisponible : barre repliée, dépliable quand même', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqué');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqué');
    });
    afficher();
    expect(menu().classList.contains('sidebar--deplie')).toBe(false);
    fireEvent.click(within(menu()).getByRole('button', { name: 'Déplier le menu' }));
    expect(menu().classList.contains('sidebar--deplie')).toBe(true);
  });

  it('infobulle du libellé sur les entrées, barre repliée', () => {
    afficher();
    const catalogue = within(menu()).getByRole('link', { name: 'Catalogue' });
    expect(catalogue.getAttribute('data-infobulle')).toBe('Catalogue');
  });

  it('initiales, nom et profil de l’investisseur en bas de la barre', async () => {
    const chargerIdentite = vi
      .fn()
      .mockResolvedValue({ nomComplet: 'Marie Curie', email: 'm@x.fr', profil: 'equilibre' });
    await act(async () => {
      render(<Sidebar actif="catalogue" chargerIdentite={chargerIdentite} />);
    });
    const profil = menu().querySelector('.sidebar__profil');
    expect(profil.querySelector('.sidebar__pastille').textContent).toBe('MC');
    expect(profil.textContent).toContain('Marie Curie');
    expect(profil.textContent).toContain('Profil équilibré');
    expect(profil.getAttribute('data-infobulle')).toBe('Marie Curie');
  });

  it('initiales : lien vers la page Profil, sélectionné quand elle est affichée', async () => {
    const chargerIdentite = () =>
      Promise.resolve({ nomComplet: 'Marie Curie', email: 'm@x.fr', profil: null });
    await act(async () => {
      render(
        <MemoryRouter initialEntries={['/catalogue']}>
          <Routes>
            <Route
              path="*"
              element={
                <>
                  <Sidebar actif="catalogue" chargerIdentite={chargerIdentite} />
                  <Adresse />
                </>
              }
            />
          </Routes>
        </MemoryRouter>,
      );
    });
    const lien = screen.getByRole('link', { name: 'Mon profil : Marie Curie' });
    expect(lien.getAttribute('aria-current')).toBeNull();
    fireEvent.click(lien);
    expect(screen.getByTestId('adresse').textContent).toBe('/profil');
    cleanup();

    await act(async () => {
      render(<Sidebar actif="profil" chargerIdentite={chargerIdentite} />);
    });
    const actif = screen.getByRole('link', { name: 'Mon profil : Marie Curie' });
    expect(actif.getAttribute('aria-current')).toBe('page');
    expect(actif.getAttribute('href')).toBe('/profil');
  });

  it('sans nom : initiale de l’email, sans profil', async () => {
    const chargerIdentite = vi
      .fn()
      .mockResolvedValue({ nomComplet: '', email: 'jean@x.fr', profil: null });
    await act(async () => {
      render(<Sidebar actif="catalogue" chargerIdentite={chargerIdentite} />);
    });
    const profil = menu().querySelector('.sidebar__profil');
    expect(profil.textContent).toBe('Jjean@x.fr');
  });

  it('identité inconnue ou indisponible : pas de pastille', async () => {
    await act(async () => {
      render(
        <Sidebar actif="catalogue" chargerIdentite={vi.fn().mockRejectedValue(new Error('x'))} />,
      );
    });
    expect(menu().querySelector('.sidebar__profil')).toBeNull();
  });

  it('sans action de déconnexion : pas de bouton', () => {
    afficher();
    expect(within(menu()).queryByRole('button', { name: 'Se déconnecter' })).toBeNull();
  });
});

describe('Mise en page des écrans de l’application (US-06)', () => {
  it('sidebar avec déconnexion, titre et contenu', async () => {
    let deconnecte = false;
    render(
      <PageApplication
        titre="Catalogue des SCPI"
        actif="catalogue"
        chargerIdentite={SANS_IDENTITE}
        seDeconnecter={() => {
          deconnecte = true;
        }}
      >
        <p>Contenu de l’écran</p>
      </PageApplication>,
    );
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Catalogue des SCPI');
    expect(screen.getByRole('navigation', { name: 'Menu de l’application' })).toBeDefined();
    expect(screen.getByRole('main').textContent).toContain('Contenu de l’écran');
    const menuApp = screen.getByRole('navigation', { name: 'Menu de l’application' });
    await act(async () =>
      fireEvent.click(within(menuApp).getByRole('button', { name: 'Se déconnecter' })),
    );
    expect(deconnecte).toBe(false); // confirmation demandée d'abord
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Oui' })));
    expect(deconnecte).toBe(true);
  });
});

describe('Identité de la sidebar', () => {
  const lecteurs = (utilisateur, kyc, profil) => ({
    lireUtilisateur: () => utilisateur,
    lireLeKyc: () => kyc,
    lireLeProfil: () => profil,
  });

  it('nom du KYC, email et profil connu', async () => {
    const identite = await lireIdentite(
      lecteurs(
        Promise.resolve({ email: 'm@x.fr' }),
        Promise.resolve({ reponses: { prenom: ' Marie ', nom: 'Curie' } }),
        Promise.resolve({ profil: 'prudent' }),
      ),
    );
    expect(identite).toEqual({
      nomComplet: 'Marie Curie',
      email: 'm@x.fr',
      profil: 'prudent',
      aMettreAJour: false,
    });
  });

  it('services indisponibles ou réponses incomplètes : valeurs vides', async () => {
    const erreur = Promise.reject(new Error('x'));
    erreur.catch(() => {});
    const identite = await lireIdentite(
      lecteurs(
        erreur,
        Promise.resolve({ reponses: { prenom: 3 } }),
        Promise.resolve({ profil: 'x' }),
      ),
    );
    expect(identite).toEqual({ nomComplet: '', email: '', profil: null, aMettreAJour: false });
  });

  it('initiales : prénom et nom, nom composé, email, rien', () => {
    expect(initiales({ nomComplet: 'marie curie', email: '' })).toBe('MC');
    expect(initiales({ nomComplet: 'Jean-Paul Martin', email: '' })).toBe('JM');
    expect(initiales({ nomComplet: 'Marie', email: '' })).toBe('M');
    expect(initiales({ nomComplet: '', email: 'zoe@x.fr' })).toBe('Z');
    expect(initiales({ nomComplet: '', email: '' })).toBe('');
  });
});
