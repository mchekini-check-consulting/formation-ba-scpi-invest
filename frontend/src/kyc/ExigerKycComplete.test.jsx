import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ExigerKycComplete from './ExigerKycComplete.jsx';

afterEach(cleanup);

const JEAN = { id: 'u1', email: 'jean@exemple.fr' };

function afficher({
  utilisateur = JEAN,
  kyc,
  lire,
  avancement = { valide: true },
  lireProfil,
  exigerProfil,
  passer = false,
  sessionExpiree,
} = {}) {
  const allerA = vi.fn();
  const lireKyc = lire ?? vi.fn().mockResolvedValue(kyc);
  const lireAvancement = lireProfil ?? vi.fn().mockResolvedValue(avancement);
  const lireUtilisateur =
    utilisateur instanceof Error
      ? vi.fn().mockRejectedValue(utilisateur)
      : vi.fn().mockResolvedValue(utilisateur);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ExigerKycComplete
        lireUtilisateur={lireUtilisateur}
        lire={lireKyc}
        lireProfil={lireAvancement}
        exigerProfil={exigerProfil}
        allerA={allerA}
        passer={passer}
        sessionExpiree={sessionExpiree}
      >
        <p>Écran protégé</p>
      </ExigerKycComplete>
    </QueryClientProvider>,
  );
  return { allerA, lireKyc, lireAvancement };
}

const KYC_VALIDE = { statut: 'complete', etape: 5 };

describe('AN-01 : accès bloqué tant que le profil investisseur n’est pas validé', () => {
  it('KYC validé, profil non validé : redirection vers le formulaire investisseur', async () => {
    const { allerA } = afficher({ kyc: KYC_VALIDE, avancement: { valide: false } });
    await vi.waitFor(() => expect(allerA).toHaveBeenCalledWith('/formulaire-investisseur'));
    expect(screen.queryByText('Écran protégé')).toBeNull();
  });

  it('KYC non validé : profil non lu, redirection vers le KYC d’abord', async () => {
    const { allerA, lireAvancement } = afficher({
      kyc: { statut: 'en_cours', etape: 2 },
      avancement: { valide: false },
    });
    await vi.waitFor(() => expect(allerA).toHaveBeenCalledWith('/connaissance-client'));
    expect(lireAvancement).not.toHaveBeenCalled();
    expect(allerA).not.toHaveBeenCalledWith('/formulaire-investisseur');
  });

  it('formulaire investisseur (exigerProfil={false}) : KYC seul exigé, pas de boucle', async () => {
    const { allerA, lireAvancement } = afficher({
      kyc: KYC_VALIDE,
      avancement: { valide: false },
      exigerProfil: false,
    });
    expect(await screen.findByText('Écran protégé')).toBeDefined();
    expect(lireAvancement).not.toHaveBeenCalled();
    expect(allerA).not.toHaveBeenCalled();
  });

  it('profil illisible : message « service indisponible », écran non affiché', async () => {
    afficher({ kyc: KYC_VALIDE, lireProfil: vi.fn().mockRejectedValue(new Error('panne')) });
    expect((await screen.findByRole('alert')).textContent).toContain('momentanément indisponible');
    expect(screen.queryByText('Écran protégé')).toBeNull();
  });
});

describe('Accès bloqué tant que le KYC n’est pas validé (US-04b, scénario 2)', () => {
  it('KYC non validé : redirection vers le formulaire KYC, écran non affiché', async () => {
    const { allerA } = afficher({ kyc: { statut: 'en_cours', etape: 2 } });
    await vi.waitFor(() => expect(allerA).toHaveBeenCalledWith('/connaissance-client'));
    expect(screen.queryByText('Écran protégé')).toBeNull();
  });

  it('KYC et profil investisseur validés : l’écran demandé s’affiche', async () => {
    const { allerA } = afficher({ kyc: { statut: 'complete', etape: 5 } });
    expect(await screen.findByText('Écran protégé')).toBeDefined();
    expect(allerA).not.toHaveBeenCalled();
  });

  it('sans session : page de connexion', async () => {
    const { allerA, lireKyc } = afficher({ utilisateur: null });
    await vi.waitFor(() => expect(allerA).toHaveBeenCalledWith('/connexion'));
    expect(lireKyc).not.toHaveBeenCalled();
  });

  it('US-03b : session expirée, pas de rechargement (le routeur ouvre « Se connecter »)', async () => {
    const { allerA } = afficher({ utilisateur: null, sessionExpiree: () => true });
    await act(async () => {});
    expect(allerA).not.toHaveBeenCalled();
    expect(screen.queryByText('Écran protégé')).toBeNull();
  });

  it('service indisponible : message, écran non affiché', async () => {
    afficher({ lire: vi.fn().mockRejectedValue(new Error('panne')) });
    expect((await screen.findByRole('alert')).textContent).toContain('momentanément indisponible');
    expect(screen.queryByText('Écran protégé')).toBeNull();
  });

  it('session illisible : message', async () => {
    afficher({ utilisateur: new Error('panne') });
    expect(await screen.findByRole('alert')).toBeDefined();
  });
});

describe('Raccourci de test du poste : formulaires passés', () => {
  it('KYC et profil non exigés : l’écran s’affiche sans les lire', async () => {
    const { allerA, lireKyc, lireAvancement } = afficher({ passer: true });
    expect(await screen.findByText('Écran protégé')).toBeDefined();
    expect(lireKyc).not.toHaveBeenCalled();
    expect(lireAvancement).not.toHaveBeenCalled();
    expect(allerA).not.toHaveBeenCalled();
  });

  it('connexion toujours exigée', async () => {
    const { allerA } = afficher({ passer: true, utilisateur: null });
    await vi.waitFor(() => expect(allerA).toHaveBeenCalledWith('/connexion'));
    expect(screen.queryByText('Écran protégé')).toBeNull();
  });
});
