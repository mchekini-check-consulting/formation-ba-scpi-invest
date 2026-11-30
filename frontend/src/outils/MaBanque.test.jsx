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

function afficher({
  lire = vi.fn().mockResolvedValue([]),
  emettre = vi.fn(),
  visible = true,
} = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <MaBanque lire={lire} emettre={emettre} visible={visible} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { lire, emettre };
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
    const tableau = await screen.findByRole('table');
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
    const { lire } = afficher({ visible: false });
    expect(screen.getByText('Outil indisponible dans cet environnement')).toBeTruthy();
    expect(lire).not.toHaveBeenCalled();
  });
});
