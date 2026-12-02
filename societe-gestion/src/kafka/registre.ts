import type { DetailDossier, MandatRecu } from './boite.js';
import type { DepotPrelevements } from './prelevements.js';
import type { Placement } from './revenus.js';
import type { DepotVirements } from './virements.js';

// US-18 : registre des placements de la SCPI simulée, pour verser les revenus :
//   - dossiers ponctuels payés : virement rapproché (US-15 : référence SIP-…, date de
//     jouissance), avec le détail du dossier reçu dans la boîte (parts, type, durée) ;
//     un dossier absent de la boîte (topic effacé) est ignoré ;
//   - prélèvements effectués des versements programmés (US-18 : référence PRL-…), toujours
//     en pleine propriété ; nom de la SCPI repris du mandat reçu.
export function creerRegistre(
  virements: Pick<DepotVirements, 'rapproches'>,
  prelevements: Pick<DepotPrelevements, 'effectues'>,
  detail: (idDossier: string) => DetailDossier | null,
  // Nom de la SCPI d'un versement programmé : repris du mandat reçu, s'il est dans la boîte
  mandat: (idVersement: string) => Pick<MandatRecu, 'nomScpi'> | null = () => null,
) {
  return async (): Promise<Placement[]> => {
    const ponctuels = (await virements.rapproches()).flatMap((v): Placement[] => {
      const d = detail(v.idDossier);
      return d
        ? [
            {
              referencePaiement: v.referenceVirement,
              origine: v.idDossier,
              codeScpi: d.codeScpi,
              nomScpi: d.nomScpi,
              type: d.type,
              nombreParts: d.nombreParts,
              dateJouissance: v.dateJouissance,
              dureeDemembrement: d.dureeDemembrement,
            },
          ]
        : [];
    });
    const programmes = (await prelevements.effectues()).map((p): Placement => ({
      referencePaiement: p.referencePrelevement,
      origine: p.idVersement,
      codeScpi: p.codeScpi,
      nomScpi: mandat(p.idVersement)?.nomScpi ?? null,
      type: 'PLEINE_PROPRIETE',
      nombreParts: p.nombreParts,
      dateJouissance: p.dateJouissance,
      dureeDemembrement: null,
    }));
    return [...ponctuels, ...programmes];
  };
}
