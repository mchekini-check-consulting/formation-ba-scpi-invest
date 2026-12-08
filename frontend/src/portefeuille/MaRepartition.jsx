// Bloc « Ma répartition » du portefeuille (US-22, SCPI-269), entre « Mes investissements » et
// « Mes revenus » (choix du BA). Maquette H validée par le BA :
//   - chiffres clés : investi (actif), premier pays, premier secteur, part hors de France ;
//   - répartition géographique sur la carte des pays de la fiche SCPI (demande BA : même
//     code, CarteSimulation, bulle au survol), répartition sectorielle en camembert, puis
//     leur légende.
// Chaque légende : couleur, nom, pourcentage, montant, de la part la plus forte à la plus
// faible.
// Calcul : repartition.js. Les filtres US-24 s'appliquent (SCPI et dossiers retenus, choix du
// BA). Les valeurs sont aussi dans les listes, lues par les lecteurs d'écran.
import { useId, useMemo } from 'react';
import { chargerMonde as chargerMondeParDefaut } from '../fiche/carte.js';
import { formaterPart } from '../fiche/donnees.js';
import CarteSimulation from '../simulation/CarteSimulation.jsx';
import { Disque } from '../simulation/Graphiques.jsx';
import { formaterEuros, NON_COMMUNIQUE } from '../utils/format.js';
import { AUCUNE_DONNEE, chiffresCles, repartitionPortefeuille } from './repartition.js';
import '../fiche/fiche.css';
import '../simulation/simulation.css';
import './repartition.css';

const partDe = (premiere) =>
  premiere ? `${premiere.nom} · ${formaterPart(premiere.part)}` : NON_COMMUNIQUE;

function ChiffresCles({ chiffres }) {
  const { investi, premierPays, premierSecteur, horsFrance } = chiffres;
  const valeurs = [
    ['Investi (actif)', formaterEuros(investi)],
    ['Premier pays', partDe(premierPays)],
    ['Premier secteur', partDe(premierSecteur)],
    [
      'Hors de France',
      horsFrance
        ? `${formaterPart(horsFrance.part)} · ${formaterEuros(horsFrance.montant)}`
        : NON_COMMUNIQUE,
    ],
  ];
  return (
    <ul className="repartition__chiffres" aria-label="Chiffres clés de la répartition">
      {valeurs.map(([libelle, valeur]) => (
        <li key={libelle}>
          <span>{libelle}</span>
          <strong>{valeur}</strong>
        </li>
      ))}
    </ul>
  );
}

// Point de couleur devant chaque nom (choix du BA) : couleur de sa part du camembert
function Liste({ parts, etiquette }) {
  return (
    <ul className="repartition__liste" aria-label={etiquette}>
      {parts.map((p) => (
        <li key={p.nom}>
          <span className="fiche__point" style={{ background: p.couleur }} aria-hidden="true" />
          <span className="repartition__nom">{p.nom}</span>
          <strong>{formaterPart(p.part)}</strong>
          <span className="repartition__montant">{formaterEuros(p.montant)}</span>
        </li>
      ))}
    </ul>
  );
}

function CarteRepartition({ id, titre, repartition, children }) {
  const { parts, sansRepartition } = repartition;
  return (
    <section className="repartition__carte" aria-labelledby={id}>
      <h3 id={id}>{titre}</h3>
      {parts.length === 0 ? (
        <p className="compte__texte" role="status">
          {AUCUNE_DONNEE}
        </p>
      ) : (
        children
      )}
      {sansRepartition.length > 0 && (
        <p className="repartition__note">
          Répartition non communiquée, non prise en compte : {sansRepartition.join(', ')}
        </p>
      )}
    </section>
  );
}

export default function MaRepartition({ scpis, chargerMonde = chargerMondeParDefaut }) {
  const id = `repartition-${useId().replace(/[^a-zA-Z0-9-]/g, '')}`;
  // Recalculées seulement quand les SCPI affichées changent (la carte se redessine)
  const pays = useMemo(() => repartitionPortefeuille(scpis, 'pays'), [scpis]);
  const secteurs = useMemo(() => repartitionPortefeuille(scpis, 'secteurs'), [scpis]);
  const chiffres = chiffresCles(scpis, pays, secteurs);
  return (
    <section className="repartition" aria-labelledby={`${id}-titre`}>
      <h2 id={`${id}-titre`} className="portefeuille__titre-bloc">
        Ma répartition
      </h2>
      {chiffres.investi > 0 && <ChiffresCles chiffres={chiffres} />}
      <div className="repartition__graphes">
        <CarteRepartition id={`${id}-pays`} titre="Répartition géographique" repartition={pays}>
          <div className="fiche__zone-carte fiche__zone-carte--pays">
            <CarteSimulation pays={pays.parts} charger={chargerMonde} />
          </div>
          <Liste parts={pays.parts} etiquette="Répartition géographique" />
        </CarteRepartition>
        <CarteRepartition
          id={`${id}-secteurs`}
          titre="Répartition sectorielle"
          repartition={secteurs}
        >
          <Disque parts={secteurs.parts} />
          <Liste parts={secteurs.parts} etiquette="Répartition sectorielle" />
        </CarteRepartition>
      </div>
    </section>
  );
}
