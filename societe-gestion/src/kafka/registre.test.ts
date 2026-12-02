import { describe, expect, it } from 'vitest';
import { depotPrelevementsMemoire, depotVirementsMemoire } from '../db/depot-memoire.js';
import { creerRegistre } from './registre.js';

describe('registre des placements de la SCPI (US-18, revenus)', () => {
  it('dossiers payés (avec leur détail) et prélèvements effectués ; le reste ignoré', async () => {
    const virements = depotVirementsMemoire();
    const virement = {
      iban: null,
      bic: null,
      montant: 3000,
      libelle: 'x',
      dateVirement: '2026-11-24',
      motifAnomalie: null,
    };
    await virements.enregistrer({
      ...virement,
      idMessage: 'v-1',
      statut: 'rapproche',
      idDossier: 'BS-2026-001015',
      referenceVirement: 'SIP-COME-20261113-4HX8QA',
      dateJouissance: '2027-05-01',
    });
    // Dossier absent de la boîte : ignoré
    await virements.enregistrer({
      ...virement,
      idMessage: 'v-2',
      statut: 'rapproche',
      idDossier: 'BS-2026-009999',
      referenceVirement: 'SIP-COME-20261113-5JK9RB',
      dateJouissance: '2027-05-01',
    });
    // Anomalie : pas un placement
    await virements.enregistrer({
      ...virement,
      idMessage: 'v-3',
      statut: 'anomalie',
      motifAnomalie: 'x',
      idDossier: null,
      referenceVirement: null,
      dateJouissance: null,
    });
    const prelevements = depotPrelevementsMemoire();
    await prelevements.enregistrer(
      {
        idMessage: 'p-1',
        idVersement: 'V-2002',
        resultat: 'EFFECTUE',
        datePrelevement: '2026-12-05',
        montant: 200,
        referencePrelevement: 'PRL-TREU-20261205-4HX8QA',
        nombreParts: 1,
        prixPart: 200,
        dateJouissance: '2027-05-01',
      },
      'TREU',
    );
    await prelevements.enregistrer(
      {
        idMessage: 'p-2',
        idVersement: 'V-2002',
        resultat: 'REJETE',
        datePrelevement: '2027-03-05',
        montant: 200,
      },
      'TREU',
    );

    const registre = creerRegistre(
      virements,
      prelevements,
      (idDossier) =>
        idDossier === 'BS-2026-001015'
          ? {
              codeScpi: 'COME',
              nomScpi: 'Comète',
              nombreParts: 12,
              type: 'USUFRUIT',
              dureeDemembrement: 5,
            }
          : null,
      (idVersement) => (idVersement === 'V-2002' ? { nomScpi: 'Transitions Europe' } : null),
    );
    expect(await registre()).toEqual([
      {
        referencePaiement: 'SIP-COME-20261113-4HX8QA',
        origine: 'BS-2026-001015',
        codeScpi: 'COME',
        nomScpi: 'Comète',
        type: 'USUFRUIT',
        nombreParts: 12,
        dateJouissance: '2027-05-01',
        dureeDemembrement: 5,
      },
      {
        referencePaiement: 'PRL-TREU-20261205-4HX8QA',
        origine: 'V-2002',
        codeScpi: 'TREU',
        nomScpi: 'Transitions Europe',
        type: 'PLEINE_PROPRIETE',
        nombreParts: 1,
        dateJouissance: '2027-05-01',
        dureeDemembrement: null,
      },
    ]);
  });
});
