import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import RevenusScpi, { libelleScpi } from './RevenusScpi.jsx';

afterEach(cleanup);

const REVENUS = {
  scpis: [
    { code: 'COME', nom: null, placements: ['BS-2026-001020'] },
    { code: 'TREU', nom: 'Transitions Europe', placements: ['BS-2026-001015', 'V-2002'] },
  ],
  envoyes: [
    {
      idMessage: 'r-1',
      referencePaiement: 'PRL-TREU-20261205-4HX8QA',
      codeScpi: 'TREU',
      periodeDebut: '2026-10',
      periodeFin: '2026-12',
      montant: 2.5,
      envoyeLe: '2027-01-15T09:00:00.000Z',
    },
    {
      idMessage: 'r-2',
      referencePaiement: 'SIP-COME-20261113-4HX8QA',
      codeScpi: 'COME',
      periodeDebut: '2026-12',
      periodeFin: '2026-12',
      montant: 30,
      envoyeLe: '2027-01-15T09:00:00.000Z',
    },
  ],
};
const LIGNES = [
  {
    referencePaiement: 'SIP-TREU-20260601-4HX8QA',
    origine: 'BS-2026-001015',
    codeScpi: 'TREU',
    type: 'USUFRUIT',
    nombreParts: 5,
    dateJouissance: '2026-09-01',
    dureeDemembrement: 5,
    moisEnJouissance: 3,
    montant: 12.5,
    statut: 'a_verser',
  },
  {
    referencePaiement: 'SIP-TREU-20260601-5JK9RB',
    origine: 'BS-2026-001016',
    codeScpi: 'TREU',
    type: 'NUE_PROPRIETE',
    nombreParts: 5,
    dateJouissance: '2026-09-01',
    dureeDemembrement: 5,
    moisEnJouissance: 0,
    montant: 0,
    statut: 'nue_propriete',
  },
];

function afficher(verser = vi.fn(), revenus = REVENUS) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RevenusScpi revenus={revenus} verser={verser} />
    </QueryClientProvider>,
  );
  return verser;
}

const saisir = (champ, valeur) =>
  fireEvent.change(screen.getByLabelText(champ), { target: { value: valeur } });
const remplir = () => {
  fireEvent.click(screen.getByRole('button', { name: /SCPI et ses dossiers/ }));
  fireEvent.click(screen.getByRole('option', { name: /Transitions Europe/ }));
  saisir('Du mois', '2026-10');
  saisir('Au mois', '2026-12');
  saisir('Montant par part pour la période (€)', '2,5');
  saisir('Date du versement (vide : aujourd’hui)', '2026-04-10');
};

describe('versement des revenus par la SCPI (US-18)', () => {
  it('aucun placement : message, pas de formulaire', () => {
    afficher(vi.fn(), { scpis: [], envoyes: [] });
    expect(screen.getByText(/Aucun placement chez la SCPI pour l’instant/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Verser' })).toBeNull();
  });

  it('liste déroulante : nom de la SCPI et ses dossiers (code seul si nom inconnu)', () => {
    afficher();
    const liste = screen.getByRole('button', { name: /SCPI et ses dossiers/ });
    expect(liste.textContent).toBe('COME — BS-2026-001020');
    fireEvent.click(liste);
    const options = screen.getAllByRole('option').map((o) => o.textContent);
    expect(options).toEqual([
      'COME — BS-2026-001020',
      'Transitions Europe (TREU) — BS-2026-001015, V-2002',
    ]);
    expect(libelleScpi({ code: 'UPEK', nom: 'Upéka', placements: ['BS-2026-000006'] })).toBe(
      'Upéka (UPEK) — BS-2026-000006',
    );
  });

  it('revenus déjà versés : période sur un ou plusieurs mois', () => {
    afficher();
    const lignes = within(screen.getByRole('table', { name: 'Revenus déjà versés' })).getAllByRole(
      'row',
    );
    expect(lignes[1].textContent).toContain('10/2026 – 12/2026');
    expect(lignes[2].textContent).toContain('COME12/2026SIP');
  });

  it('boutons inactifs tant que la saisie est incomplète ou le mois mal écrit (sauf doublon)', () => {
    afficher();
    expect(screen.getByRole('button', { name: 'Aperçu' }).disabled).toBe(true);
    saisir('Du mois', '2026-1');
    saisir('Au mois', '2026-12');
    saisir('Montant par part pour la période (€)', '1');
    expect(screen.getByRole('button', { name: 'Aperçu' }).disabled).toBe(true);
    expect(screen.getByLabelText('Du mois').getAttribute('aria-invalid')).toBe('true');
    saisir('Du mois', '2026-10');
    expect(screen.getByRole('button', { name: 'Aperçu' }).disabled).toBe(false);
    saisir('Du mois', '');
    expect(screen.getByRole('button', { name: 'Versement invalide' }).disabled).toBe(true);
    expect(
      screen.getByRole('button', { name: 'Renvoyer le dernier versement (doublon)' }).disabled,
    ).toBe(false);
  });

  it('aperçu : demande envoyée (montant décimal), calcul par placement affiché', async () => {
    const verser = afficher(vi.fn().mockResolvedValue({ lignes: LIGNES, envoyes: [] }));
    remplir();
    fireEvent.click(screen.getByRole('button', { name: 'Aperçu' }));
    expect((await screen.findByRole('status')).textContent).toBe(
      'Aperçu calculé : rien n’a été envoyé',
    );
    expect(verser).toHaveBeenCalledWith({
      codeScpi: 'TREU',
      periodeDebut: '2026-10',
      periodeFin: '2026-12',
      montantParPart: 2.5,
      dateVersement: '2026-04-10',
      variante: 'apercu',
    });
    const lignes = within(screen.getByRole('table', { name: 'Calcul par placement' })).getAllByRole(
      'row',
    );
    expect(lignes[1].textContent).toContain('Usufruit (5 ans)');
    expect(lignes[1].textContent).toContain('à verser');
    expect(lignes[2].textContent).toContain('nue-propriété : pas de revenus');
  });

  it('verser : nombre de versements annoncé ; SCPI par défaut = la première', async () => {
    const verser = afficher(
      vi.fn().mockResolvedValue({ lignes: [], envoyes: [{ idMessage: 'a' }, { idMessage: 'b' }] }),
    );
    saisir('Du mois', '2026-12');
    saisir('Au mois', '2026-12');
    saisir('Montant par part pour la période (€)', '1');
    fireEvent.click(screen.getByRole('button', { name: 'Verser' }));
    expect((await screen.findByRole('status')).textContent).toBe(
      '2 versements envoyés à SCPI Invest et à la banque',
    );
    expect(verser).toHaveBeenCalledWith(
      expect.objectContaining({ codeScpi: 'COME', variante: 'verser' }),
    );
  });

  it.each([
    [
      'Renvoyer le dernier versement (doublon)',
      'SCPI Invest doit l’ignorer',
      { variante: 'doublon' },
    ],
    [
      'Versement invalide',
      'SCPI Invest doit le rejeter',
      expect.objectContaining({ variante: 'invalide' }),
    ],
  ])('%s', async (bouton, texte, attendu) => {
    const verser = afficher(
      vi.fn().mockResolvedValue({ lignes: [], envoyes: [{ idMessage: 'a' }] }),
    );
    remplir();
    fireEvent.click(screen.getByRole('button', { name: bouton }));
    expect((await screen.findByRole('status')).textContent).toContain(texte);
    expect(verser).toHaveBeenCalledWith(attendu);
  });

  it('un seul versement : singulier ; erreur du backend affichée', async () => {
    afficher(vi.fn().mockResolvedValueOnce({ lignes: [], envoyes: [{ idMessage: 'a' }] }));
    remplir();
    fireEvent.click(screen.getByRole('button', { name: 'Verser' }));
    expect((await screen.findByRole('status')).textContent).toBe(
      '1 versement envoyé à SCPI Invest et à la banque',
    );
    cleanup();
    afficher(vi.fn().mockRejectedValue(new Error('Aucun placement à payer sur cette période.')));
    remplir();
    fireEvent.click(screen.getByRole('button', { name: 'Verser' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Aucun placement à payer sur cette période.',
    );
  });
});
