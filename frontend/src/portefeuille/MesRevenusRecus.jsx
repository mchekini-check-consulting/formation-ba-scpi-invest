// Bloc « Revenus reçus » du portefeuille (US-18, SCPI-266), sous « Mes versements
// programmés » : les revenus réellement versés par les SCPI (date, SCPI, période, dossier,
// parts, montant), du plus récent au plus ancien, avec leur total. Le « versé » des blocs
// « Mes indicateurs » (US-19) et « Mes revenus » (US-23) vient de ces mêmes revenus (décision
// du référent, 09/12/2026) ; leur acquis reste estimé. Les filtres (US-24) ne s'appliquent
// pas à ce tableau. Caché sans revenu (Portefeuille.jsx).
import { formaterDate } from '../investir/demande.js';
import { formaterMontantCalcule } from '../utils/format.js';
import { libelleParts, libellePeriode } from './revenus-recus.js';
import './revenus-recus.css';

export default function MesRevenusRecus({ revenus, total }) {
  return (
    <section className="portefeuille__bloc" aria-labelledby="revenus-recus">
      <div className="revenus-recus__entete">
        <h2 id="revenus-recus" className="portefeuille__titre-bloc">
          Revenus reçus
        </h2>
        <p className="revenus-recus__total">
          <span>Total reçu</span>
          <strong>{formaterMontantCalcule(total)}</strong>
        </p>
      </div>
      <div className="revenus-recus__cadre">
        <table className="revenus-recus__table">
          <thead>
            <tr>
              <th scope="col">Versé le</th>
              <th scope="col">SCPI</th>
              <th scope="col">Période</th>
              <th scope="col">Dossier</th>
              <th scope="col">Parts</th>
              <th scope="col" className="revenus-recus__montant">
                Montant
              </th>
            </tr>
          </thead>
          <tbody>
            {revenus.map((r) => (
              <tr key={r.id}>
                <td>{formaterDate(r.verseLe)}</td>
                <td>{r.scpiNom}</td>
                <td>{libellePeriode(r)}</td>
                <td>{r.numeroDossier}</td>
                <td>{libelleParts(r.nombreParts)}</td>
                <td className="revenus-recus__montant">{formaterMontantCalcule(r.montant)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
