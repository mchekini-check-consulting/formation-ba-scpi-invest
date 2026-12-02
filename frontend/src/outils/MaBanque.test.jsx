import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import MaBanque from './MaBanque.jsx';

afterEach(cleanup);

const VIREMENT = {
  idMessage: 'v-1',
  ibanBeneficiaire: 'FR7630006000011234567890189',
  bicBeneficiaire: 'AGRIFRPPXXX',
  montant: 3000,
  libelle: 'SIP-COME-20261113-4HX8QA',
  dateExecution: '2026-11-24',
  emisLe: '2026-11-24T10:00:00.000Z',
};

// US-18 : prélèvement rejeté de V-2002, prélèvement effectué, revenus du 4e trimestre
const MOUVEMENTS = [
  {
    idMessage: 'mv-3',
    sens: 'CREDIT',
    nature: 'REVENUS',
    statut: 'EFFECTUE',
    emetteur: 'Transitions Europe',
    montant: 37.5,
    date: '2027-01-15',
    libelle: 'Revenus T4 2026 — Transitions Europe',
    motif: null,
    recuLe: '2027-01-15T09:00:00.000Z',
  },
  {
    idMessage: 'mv-2',
    sens: 'DEBIT',
    nature: 'PRELEVEMENT',
    statut: 'REJETE',
    emetteur: 'Transitions Europe',
    montant: 200,
    date: '2027-03-05',
    libelle: 'Versement programmé V-2002',
    motif: 'Provision insuffisante',
    recuLe: '2027-03-05T09:00:00.000Z',
  },
  {
    idMessage: 'mv-1',
    sens: 'DEBIT',
    nature: 'PRELEVEMENT',
    statut: 'EFFECTUE',
    emetteur: 'Transitions Europe',
    montant: 200,
    date: '2026-12-05',
    libelle: 'Versement programmé V-2002',
    motif: null,
    recuLe: '2026-12-05T09:00:00.000Z',
  },
];

function afficher({
  lire = vi.fn().mockResolvedValue([]),
  emettre = vi.fn(),
  lireRecus = vi.fn().mockResolvedValue([]),
  visible = true,
} = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <MaBanque lire={lire} emettre={emettre} lireRecus={lireRecus} visible={visible} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { lire, emettre, lireRecus };
}

const saisir = (libelle, valeur) =>
  fireEvent.change(screen.getByLabelText(libelle), { target: { value: valeur } });

describe('Ma banque : banque simulée de l’investisseur (US-15, dev)', () => {
  it('virement saisi puis envoyé ; formulaire vidé, historique relu', async () => {
    const { lire, emettre } = afficher({ emettre: vi.fn().mockResolvedValue(VIREMENT) });
    await screen.findByText('Aucun virement émis pour l’instant.');
    saisir('IBAN du bénéficiaire', 'FR76 3000 6000 0112 3456 7890 189');
    saisir('BIC du bénéficiaire', 'AGRIFRPPXXX');
    saisir('Montant (€)', '3000');
    saisir('Libellé du virement (référence)', 'SIP-COME-20261113-4HX8QA');
    saisir('Date du virement (vide : aujourd’hui)', '2026-01-15');
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer le virement' }));

    expect((await screen.findByRole('status')).textContent).toMatch(
      /Virement de 3\s?000,00\s?€ envoyé à la SCPI\./,
    );
    // Seulement la saisie : un 2e paramètre remplacerait l'adresse de la banque
    expect(emettre.mock.calls[0]).toEqual([
      {
        ibanBeneficiaire: 'FR76 3000 6000 0112 3456 7890 189',
        bicBeneficiaire: 'AGRIFRPPXXX',
        montant: '3000',
        libelle: 'SIP-COME-20261113-4HX8QA',
        dateExecution: '2026-01-15',
      },
    ]);
    expect(screen.getByLabelText('Montant (€)').value).toBe('');
    await waitFor(() => expect(lire).toHaveBeenCalledTimes(2));
  });

  it('virement refusé par la banque : message affiché', async () => {
    afficher({
      emettre: vi.fn().mockRejectedValue(new Error('IBAN du bénéficiaire invalide.')),
    });
    saisir('IBAN du bénéficiaire', 'FR00');
    saisir('BIC du bénéficiaire', 'AGRIFRPPXXX');
    saisir('Montant (€)', '3000');
    saisir('Libellé du virement (référence)', 'x');
    fireEvent.submit(screen.getByRole('form', { name: 'Nouveau virement' }));
    expect((await screen.findByRole('alert')).textContent).toBe('IBAN du bénéficiaire invalide.');
  });

  it('historique : virements émis, du plus récent au plus ancien', async () => {
    afficher({ lire: vi.fn().mockResolvedValue([VIREMENT]) });
    const virements = await screen.findByRole('region', { name: 'Virements émis' });
    const tableau = await within(virements).findByRole('table');
    const ligne = within(tableau).getAllByRole('row')[1];
    expect(ligne.textContent).toContain('FR7630006000011234567890189 · AGRIFRPPXXX');
    expect(ligne.textContent).toContain('SIP-COME-20261113-4HX8QA');
  });

  it('backend injoignable : message d’erreur', async () => {
    afficher({ lire: vi.fn().mockRejectedValue(new Error('La banque ne répond pas (502).')) });
    expect((await screen.findByRole('alert')).textContent).toContain(
      'banque-investisseur est lancé',
    );
  });

  it('ailleurs qu’en dev : outil indisponible, rien n’est lu', () => {
    const { lire, lireRecus } = afficher({ visible: false });
    expect(screen.getByText('Outil indisponible dans cet environnement')).toBeTruthy();
    expect(lire).not.toHaveBeenCalled();
    expect(lireRecus).not.toHaveBeenCalled();
  });
});

describe('Ma banque : prélèvements et revenus reçus (US-18)', () => {
  it('aucun mouvement : message clair', async () => {
    afficher();
    expect(await screen.findByText(/Aucun prélèvement ni revenu reçu pour l’instant/)).toBeTruthy();
  });

  it('débit, crédit et rejet : montant signé, statut, motif du rejet', async () => {
    afficher({ lireRecus: vi.fn().mockResolvedValue(MOUVEMENTS) });
    const panneau = await screen.findByRole('region', { name: 'Prélèvements et revenus reçus' });
    const [, revenus, rejet, preleve] = await within(panneau).findAllByRole('row');
    expect(revenus.textContent).toMatch(/15\/01\/2027.*Transitions Europe.*Revenus T4 2026/);
    expect(revenus.textContent).toMatch(/\+37,50\s?€/);
    expect(revenus.textContent).toContain('Reçu');
    expect(rejet.textContent).toMatch(/−200,00\s?€/);
    expect(rejet.textContent).toContain('Rejeté');
    expect(rejet.textContent).toContain('Provision insuffisante');
    expect(within(rejet).getByLabelText(/non prélevé/)).toBeTruthy();
    expect(preleve.textContent).toMatch(/05\/12\/2026.*Versement programmé V-2002/);
    expect(preleve.textContent).toContain('Prélevé');
  });

  it('rejet sans motif : « Motif non communiqué »', async () => {
    afficher({
      lireRecus: vi.fn().mockResolvedValue([{ ...MOUVEMENTS[1], motif: null }]),
    });
    expect(await screen.findByText('Motif non communiqué')).toBeTruthy();
  });

  it('backend injoignable : message d’erreur', async () => {
    afficher({ lireRecus: vi.fn().mockRejectedValue(new Error('La banque ne répond pas (502).')) });
    const panneau = await screen.findByRole('region', { name: 'Prélèvements et revenus reçus' });
    expect((await within(panneau).findByRole('alert')).textContent).toContain(
      'banque-investisseur est lancé',
    );
  });
});
