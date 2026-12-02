import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import MandatsScpi from './MandatsScpi.jsx';

afterEach(cleanup);

// Mandat du scénario de la story : V-2002, 1 part à 200 € tous les 3 mois (TREU)
const MANDAT = {
  idVersement: 'V-2002',
  codeScpi: 'TREU',
  nombreParts: 1,
  prixPart: 200,
  montant: 200,
  intervalleMois: 3,
  datePremierPrelevement: '2026-12-05',
  delaiJouissance: 4,
};
const ETAT = {
  'V-2002': {
    prochaineEcheance: '2027-06-05',
    envoyes: [
      {
        idMessage: 'p-2',
        resultat: 'REJETE',
        datePrelevement: '2027-03-05',
        montant: 200,
        referencePrelevement: null,
        nombreParts: null,
        dateJouissance: null,
        libelleMotif: 'Provision insuffisante',
        envoyeLe: '2026-12-02T10:00:00.000Z',
      },
      {
        idMessage: 'p-1',
        resultat: 'EFFECTUE',
        datePrelevement: '2026-12-05',
        montant: 200,
        referencePrelevement: 'PRL-TREU-20261205-4HX8QA',
        nombreParts: 1,
        dateJouissance: '2027-05-01',
        libelleMotif: null,
        envoyeLe: '2026-12-02T09:00:00.000Z',
      },
    ],
  },
};

function afficher(mandats = [MANDAT], prelevements = ETAT, prelever = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MandatsScpi mandats={mandats} prelevements={prelevements} prelever={prelever} />
    </QueryClientProvider>,
  );
  return prelever;
}

describe('mandats de versement programmé de la SCPI (US-18)', () => {
  it('aucun mandat : message', () => {
    afficher([], {});
    expect(screen.getByText('Aucun mandat reçu pour l’instant.')).toBeTruthy();
  });

  it('mandat : montant, calendrier, prochaine échéance et prélèvements envoyés', () => {
    afficher();
    expect(screen.getByRole('heading', { name: 'Versement V-2002 — SCPI TREU' })).toBeTruthy();
    const texte = document.body.textContent;
    expect(texte).toMatch(/1 part × 200,00\s€ = 200,00\s€ tous les 3 mois/);
    expect(texte).toContain('premier prélèvement le 05/12/2026');
    expect(texte).toContain('délai de jouissance : 4 mois');
    expect(texte).toContain('Prochaine échéance : 05/06/2027');
    const lignes = within(
      screen.getByRole('table', { name: 'Prélèvements du versement V-2002' }),
    ).getAllByRole('row');
    expect(lignes[1].textContent).toContain('« Provision insuffisante »');
    expect(lignes[2].textContent).toContain(
      '1 part, jouissance au 01/05/2027 — PRL-TREU-20261205-4HX8QA',
    );
  });

  it('délai inconnu, plusieurs parts, mensuel, sans envoi : pas de tableau', () => {
    afficher([{ ...MANDAT, nombreParts: 2, intervalleMois: 1, delaiJouissance: null }], {});
    const texte = document.body.textContent;
    expect(texte).toContain('2 parts');
    expect(texte).toContain('tous les mois');
    expect(texte).toContain('délai de jouissance : non communiqué');
    expect(texte).toContain('Prochaine échéance : —');
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('Prélever : prélèvement effectué envoyé, résultat affiché', async () => {
    const prelever = afficher(undefined, undefined, vi.fn().mockResolvedValue({ idMessage: 'x' }));
    fireEvent.click(screen.getByRole('button', { name: 'Prélever' }));
    expect((await screen.findByRole('status')).textContent).toContain(
      'Prélèvement effectué envoyé',
    );
    expect(prelever).toHaveBeenCalledWith('V-2002', 'effectue', undefined, {
      datePrelevement: '',
      dateJouissance: '',
    });
  });

  it('Rejeter : motif saisi puis envoyé ; Annuler ferme la saisie', async () => {
    const prelever = afficher(undefined, undefined, vi.fn().mockResolvedValue({ idMessage: 'y' }));
    fireEvent.click(screen.getByRole('button', { name: 'Rejeter' }));
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByLabelText('Motif du rejet (facultatif)')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Rejeter' }));
    fireEvent.change(screen.getByLabelText('Motif du rejet (facultatif)'), {
      target: { value: 'Provision insuffisante' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer le rejet' }));
    expect((await screen.findByRole('status')).textContent).toContain(
      'Rejet du prélèvement envoyé',
    );
    expect(prelever).toHaveBeenCalledWith('V-2002', 'rejete', 'Provision insuffisante', {
      datePrelevement: '',
      dateJouissance: '',
    });
  });

  it.each([
    ['Renvoyer le dernier prélèvement (doublon)', 'doublon', 'SCPI Invest doit l’ignorer'],
    ['Prélèvement invalide', 'invalide', 'SCPI Invest doit le rejeter'],
  ])('%s : variante %s', async (bouton, variante, texte) => {
    const prelever = afficher(undefined, undefined, vi.fn().mockResolvedValue({ idMessage: 'z' }));
    fireEvent.click(screen.getByRole('button', { name: bouton }));
    expect((await screen.findByRole('status')).textContent).toContain(texte);
    expect(prelever).toHaveBeenCalledWith(
      'V-2002',
      variante,
      undefined,
      variante === 'doublon' ? {} : { datePrelevement: '', dateJouissance: '' },
    );
  });

  it('erreur du backend : message affiché', async () => {
    afficher(
      undefined,
      undefined,
      vi
        .fn()
        .mockRejectedValue(new Error('Mandat absent de la boîte de la SCPI : rien à prélever.')),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Prélever' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Mandat absent de la boîte de la SCPI : rien à prélever.',
    );
  });

  it('dates de test : date du prélèvement et jouissance transmises', async () => {
    const prelever = afficher(undefined, undefined, vi.fn().mockResolvedValue({ idMessage: 'x' }));
    fireEvent.change(screen.getByLabelText('Date du prélèvement'), {
      target: { value: '2026-01-05' },
    });
    fireEvent.change(screen.getByLabelText('Date de jouissance'), {
      target: { value: '2026-02-01' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Prélever' }));
    await screen.findByRole('status');
    expect(prelever).toHaveBeenCalledWith('V-2002', 'effectue', undefined, {
      datePrelevement: '2026-01-05',
      dateJouissance: '2026-02-01',
    });
  });
});
