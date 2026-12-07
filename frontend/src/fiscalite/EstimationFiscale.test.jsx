import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import EstimationFiscale from './EstimationFiscale.jsx';

afterEach(cleanup);

const PERIODE = { debut: '2026-12-01', fin: '2027-11-30' };

// Scénario « SCPI en partie étrangère » de l'US-07 : 40 000 €, seul, 1 000 € sur une SCPI
// 20 % France
const AVEC_INFORMATIONS = {
  avecInformations: true,
  foyer: { parts: 1, tmi: 30, impotFoyer: 5103.99, tauxMoyen: 12.76 },
  avecScpi: { tmi: 30, tauxMoyen: 13.18, depassement: null },
  lignes: [{ scpiId: 2 }],
  revenus: 1000,
  impotRevenuFrance: 60,
  impotRevenuEtranger: 134.56,
  prelevementsSociaux: 34.4,
  impot: 228.96,
  net: 771.04,
  periode: PERIODE,
};

const SANS_INFORMATIONS = {
  avecInformations: false,
  foyer: null,
  avecScpi: null,
  lignes: [{ scpiId: 1 }],
  revenus: 1000,
  impot: 300,
  net: 700,
  periode: PERIODE,
};

// Espaces insécables ramenés à des espaces simples
const texte = (element) => element.textContent.replace(/\s/g, ' ');
const valeur = (libelle) => texte(screen.getByText(libelle).nextElementSibling);

function afficher(estimation, etat = 'pret') {
  render(<EstimationFiscale etat={etat} estimation={estimation} />);
  return screen.getByRole('region', { name: 'Estimation fiscale de mes revenus de SCPI' });
}

describe('bloc « Estimation fiscale de mes revenus de SCPI » (US-07)', () => {
  it('période des 12 prochains mois, sans revenu pendant le délai de jouissance', () => {
    const bloc = afficher(SANS_INFORMATIONS);
    expect(texte(bloc)).toContain('12 prochains mois (de décembre 2026 à novembre 2027)');
    expect(texte(bloc)).toContain('sans revenu pendant le délai de jouissance');
  });

  it('sans informations fiscales : bannière des 30 %, revenus, impôt et net, pas de TMI', () => {
    afficher(SANS_INFORMATIONS);
    expect(screen.getByRole('note').textContent).toContain('taux forfaitaire de 30 %');
    expect(valeur('Revenus annuels')).toBe('1 000,00 €');
    expect(valeur('Impôt estimé')).toBe('300,00 €');
    expect(valeur('Revenus nets d’impôt')).toBe('700,00 €');
    expect(screen.queryByText('TMI')).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('avec informations fiscales : détail France / étranger, parts, TMI et taux moyen dans le bandeau', () => {
    const bloc = afficher(AVEC_INFORMATIONS);
    expect(screen.queryByRole('note')).toBeNull();
    expect(valeur('Impôt estimé')).toBe('228,96 €');
    // Pas répétés ici (bandeau de l'écran), pas de changement de tranche
    expect(screen.queryByText('Parts de quotient familial')).toBeNull();
    expect(screen.queryByText('TMI')).toBeNull();
    expect(screen.queryByText('Taux moyen')).toBeNull();
    expect(texte(bloc)).not.toContain('font passer votre TMI');
    const detail = screen.getByRole('table', { name: 'Détail de l’impôt estimé' });
    const ligne = (nom) => texte(within(detail).getByRole('row', { name: new RegExp(nom) }));
    expect(ligne('Impôt sur le revenu de la part française')).toContain('60,00 €');
    expect(ligne('revenus étrangers')).toContain('134,56 €');
    expect(ligne('Prélèvements sociaux')).toContain('34,40 €');
  });

  it('changement de tranche : phrase avec le dépassement du plafond', () => {
    const bloc = afficher({
      ...AVEC_INFORMATIONS,
      foyer: { parts: 1, tmi: 11, impotFoyer: 1903, tauxMoyen: 6.58 },
      avecScpi: { tmi: 30, tauxMoyen: 7, depassement: { plafond: 29579, montant: 401 } },
    });
    expect(texte(bloc)).toContain(
      'Vos revenus de SCPI font passer votre TMI de 11 % à 30 % : 401 € au-dessus de 29 579 €.',
    );
  });

  it('changement de tranche sans dépassement connu : phrase seule', () => {
    const bloc = afficher({
      ...AVEC_INFORMATIONS,
      foyer: { parts: 1, tmi: 11, impotFoyer: 1903, tauxMoyen: 6.58 },
      avecScpi: { tmi: 30, tauxMoyen: 7, depassement: null },
    });
    expect(texte(bloc)).toContain('Vos revenus de SCPI font passer votre TMI de 11 % à 30 %.');
  });

  it('aucun revenu sur la période : message, pas de chiffres', () => {
    afficher({ ...SANS_INFORMATIONS, lignes: [] });
    expect(screen.getByText(/Aucun investissement actif/)).toBeTruthy();
    expect(screen.queryByText('Impôt estimé')).toBeNull();
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('chargement puis échec', () => {
    const { rerender } = render(<EstimationFiscale etat="chargement" estimation={null} />);
    expect(screen.getByRole('status').textContent).toBe('Calcul de l’estimation…');
    rerender(<EstimationFiscale etat="echec" estimation={null} />);
    expect(screen.getByRole('alert').textContent).toContain('n’a pas pu être calculée');
  });
});
