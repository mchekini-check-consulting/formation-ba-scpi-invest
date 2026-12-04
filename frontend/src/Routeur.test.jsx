import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EVENEMENT_SESSION_EXPIREE } from './auth.js';
import { CHEMIN_MISE_A_JOUR } from './navigation/rappel.js';
import Routeur from './Routeur.jsx';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Adresse() {
  return <output data-testid="adresse">{useLocation().pathname}</output>;
}

function afficher(chemin, recherche = '', passer = false, garde = undefined) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[chemin + recherche]}>
        <Routeur passer={passer} garde={garde} />
        <Adresse />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

// Garde des écrans connectés avec lectures simulées : session, KYC et profil investisseur
function gardeSimulee({ kyc = 'complete', valide = false } = {}) {
  return {
    lireUtilisateur: vi.fn().mockResolvedValue({ id: 'u1', email: 'jean@exemple.fr' }),
    lire: vi.fn().mockResolvedValue({ statut: kyc, etape: kyc === 'complete' ? 6 : 2 }),
    lireProfil: vi.fn().mockResolvedValue({ etapeCourante: 1, reponses: {}, valide }),
    allerA: vi.fn(),
    sessionExpiree: () => false,
  };
}

// AN-01 : tous les écrans connectés, sauf le formulaire investisseur (KYC seul)
const ECRANS_CONNECTES = [
  '/catalogue',
  '/catalogue/6',
  '/investir/6',
  '/demandes/42',
  '/comparaison',
  '/simulation',
  '/simulations',
  '/profil',
  CHEMIN_MISE_A_JOUR,
  '/fiscalite',
  '/portefeuille',
  '/versements/nouveau',
];

const titre = () => screen.getByRole('heading', { level: 1 }).textContent;

describe('Routeur', () => {
  it('/outils/import-catalogue : outil de test de l’import (dev et poste)', () => {
    afficher('/outils/import-catalogue');
    expect(titre()).toBe('Import du catalogue');
  });

  it('/ : landing page', () => {
    afficher('/');
    expect(titre()).toContain('Choisissez vos SCPI en confiance');
  });

  it('/inscription : création de compte, email transmis par l’adresse', () => {
    afficher('/inscription/', '?email=jean%40exemple.fr');
    expect(titre()).toBe('Créer mon compte');
    expect(screen.getByLabelText('Adresse e-mail').value).toBe('jean@exemple.fr');
  });

  it('/inscription sans email : champ vide', () => {
    afficher('/inscription');
    expect(screen.getByLabelText('Adresse e-mail').value).toBe('');
  });

  it('/connexion : écran de connexion (US-03a)', () => {
    afficher('/connexion', '?email=jean%40exemple.fr');
    expect(titre()).toBe('Se connecter');
    expect(screen.getByLabelText('Adresse e-mail').value).toBe('jean@exemple.fr');
  });

  it('/connexion sans email : champ vide', () => {
    afficher('/connexion');
    expect(screen.getByLabelText('Adresse e-mail').value).toBe('');
  });

  it('/connaissance-client : écran qui suit la création de compte et la connexion', () => {
    afficher('/connaissance-client');
    expect(titre()).toBe('Connaissance client (KYC)');
  });

  it('/kyc (ancienne adresse) : redirigé vers /connaissance-client', () => {
    afficher('/kyc');
    expect(titre()).toBe('Connaissance client (KYC)');
    expect(localStorage.getItem('scpi-invest.derniere-page')).toBe('/connaissance-client');
  });

  it('/formulaire-investisseur : écran protégé, rien sans session ni KYC validé', () => {
    sessionStorage.clear();
    afficher('/formulaire-investisseur');
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
  });

  it('/catalogue : écran protégé (KYC puis profil validés), dernier écran mémorisé', () => {
    sessionStorage.clear();
    afficher('/catalogue');
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    expect(localStorage.getItem('scpi-invest.derniere-page')).toBe('/catalogue');
  });

  it('/profil : écran protégé (KYC et profil validés), hors parcours de reprise après connexion', () => {
    sessionStorage.clear();
    localStorage.clear();
    afficher('/profil');
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    expect(screen.getByTestId('adresse').textContent).toBe('/profil');
    expect(localStorage.getItem('scpi-invest.derniere-page')).toBeNull();
  });

  it('/indicateurs : définitions des indicateurs', () => {
    afficher('/indicateurs');
    expect(titre()).toBe('Les indicateurs des SCPI, expliqués simplement.');
  });

  it.each([
    ['/mentions-legales', 'Mentions légales'],
    ['/confidentialite', 'Politique de confidentialité'],
    ['/cgu', 'Conditions générales d’utilisation'],
    ['/contact/', 'Contact'],
  ])('%s : page légale du pied de page (US-01b)', (chemin, attendu) => {
    afficher(chemin);
    expect(titre()).toBe(attendu);
    expect(document.body.textContent).not.toContain('bientôt disponible');
  });

  it('adresse inconnue : landing page', () => {
    afficher('/nimporte-quoi');
    expect(titre()).toContain('Choisissez vos SCPI en confiance');
  });
});

describe('AN-01 : garde unique des écrans connectés (KYC puis profil investisseur)', () => {
  it.each(ECRANS_CONNECTES)(
    '%s : profil investisseur non validé -> /formulaire-investisseur',
    async (chemin) => {
      const garde = gardeSimulee({ valide: false });
      afficher(chemin, '', false, garde);
      await vi.waitFor(() => expect(garde.allerA).toHaveBeenCalledWith('/formulaire-investisseur'));
      expect(garde.allerA).toHaveBeenCalledTimes(1);
      // L'écran n'est jamais monté : aucun appel de sa part
      expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    },
  );

  it.each([...ECRANS_CONNECTES, '/formulaire-investisseur'])(
    '%s : KYC non validé -> /connaissance-client, profil non lu',
    async (chemin) => {
      const garde = gardeSimulee({ kyc: 'en_cours' });
      afficher(chemin, '', false, garde);
      await vi.waitFor(() => expect(garde.allerA).toHaveBeenCalledWith('/connaissance-client'));
      expect(garde.allerA).toHaveBeenCalledTimes(1);
      expect(garde.lireProfil).not.toHaveBeenCalled();
      expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    },
  );

  it('/formulaire-investisseur : KYC seul exigé, profil non validé sans redirection', async () => {
    // Appels propres du formulaire : laissés en attente
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => {})),
    );
    const garde = gardeSimulee({ valide: false });
    afficher('/formulaire-investisseur', '', false, garde);
    await vi.waitFor(() => expect(garde.lire).toHaveBeenCalled());
    await act(async () => {});
    expect(garde.lireProfil).not.toHaveBeenCalled();
    expect(garde.allerA).not.toHaveBeenCalled();
  });
});

describe('Raccourci de test du poste : formulaires passés', () => {
  it.each(['/connaissance-client', '/kyc', '/formulaire-investisseur'])(
    '%s -> Catalogue',
    async (chemin) => {
      afficher(chemin, '', true);
      expect((await screen.findByTestId('adresse')).textContent).toBe('/catalogue');
    },
  );

  it('écran connecté : ni KYC ni profil lus, aucune redirection', async () => {
    const garde = gardeSimulee({ kyc: 'en_cours', valide: false });
    afficher('/fiscalite', '', true, garde);
    await vi.waitFor(() => expect(garde.lireUtilisateur).toHaveBeenCalled());
    await act(async () => {});
    expect(garde.lire).not.toHaveBeenCalled();
    expect(garde.lireProfil).not.toHaveBeenCalled();
    expect(garde.allerA).not.toHaveBeenCalled();
  });

  it('sans le raccourci : le KYC reste affiché', () => {
    afficher('/connaissance-client');
    expect(screen.getByTestId('adresse').textContent).toBe('/connaissance-client');
  });

  it('US-03b : session expirée signalée par auth.js -> écran de connexion', () => {
    afficher('/mentions-legales');
    act(() => {
      window.dispatchEvent(new Event(EVENEMENT_SESSION_EXPIREE));
    });
    expect(screen.getByTestId('adresse').textContent).toBe('/connexion');
    expect(titre()).toBe('Se connecter');
  });
});

describe('AN-43 : accueil, inscription et connexion avec une session ouverte', () => {
  const ouvrirSession = () => sessionStorage.setItem('scpi-invest.session', 'jeton-essai');
  afterEach(() => sessionStorage.clear());

  it.each(['/', '/inscription', '/connexion', '/nimporte-quoi'])(
    '%s : profil complet -> Catalogue',
    async (chemin) => {
      ouvrirSession();
      afficher(chemin, '', false, gardeSimulee({ valide: true }));
      await vi.waitFor(() => expect(screen.getByTestId('adresse').textContent).toBe('/catalogue'));
    },
  );

  it('KYC non validé -> /connaissance-client, profil non lu', async () => {
    ouvrirSession();
    const garde = gardeSimulee({ kyc: 'en_cours' });
    afficher('/', '', false, garde);
    await vi.waitFor(() =>
      expect(screen.getByTestId('adresse').textContent).toBe('/connaissance-client'),
    );
    expect(garde.lireProfil).not.toHaveBeenCalled();
  });

  it('profil investisseur non validé -> /formulaire-investisseur', async () => {
    ouvrirSession();
    afficher('/inscription', '', false, gardeSimulee({ valide: false }));
    await vi.waitFor(() =>
      expect(screen.getByTestId('adresse').textContent).toBe('/formulaire-investisseur'),
    );
  });

  it('raccourci de test du poste : directement au Catalogue, sans KYC ni profil lus', async () => {
    ouvrirSession();
    const garde = gardeSimulee({ kyc: 'en_cours' });
    afficher('/connexion', '', true, garde);
    await vi.waitFor(() => expect(screen.getByTestId('adresse').textContent).toBe('/catalogue'));
    expect(garde.lire).not.toHaveBeenCalled();
  });

  it('sans session : accueil affiché, aucune lecture', () => {
    const garde = gardeSimulee({ valide: true });
    afficher('/', '', false, garde);
    expect(titre()).toContain('Choisissez vos SCPI en confiance');
    expect(garde.lireUtilisateur).not.toHaveBeenCalled();
  });

  it('session expirée côté backend : écran de connexion affiché', async () => {
    ouvrirSession();
    const garde = { ...gardeSimulee(), lireUtilisateur: vi.fn().mockResolvedValue(null) };
    afficher('/connexion', '', false, garde);
    expect(await screen.findByRole('heading', { level: 1, name: 'Se connecter' })).toBeTruthy();
    expect(screen.getByTestId('adresse').textContent).toBe('/connexion');
  });

  it('service indisponible : l’écran demandé reste affiché', async () => {
    ouvrirSession();
    const garde = { ...gardeSimulee(), lire: vi.fn().mockRejectedValue(new Error('panne')) };
    afficher('/', '', false, garde);
    expect(await screen.findByRole('heading', { level: 1 })).toBeTruthy();
    expect(titre()).toContain('Choisissez vos SCPI en confiance');
  });
});
