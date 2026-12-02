// Fenêtre « Enregistrer la simulation » de l'écran Simuler (maquette A2) : nom proposé
// (modifiable), note facultative, rappel du montant, des revenus nets par an et de la
// durée, Annuler / Enregistrer. Simulation rouverte depuis « Mes simulations » (décision
// BA) : choix entre la mettre à jour et l'enregistrer comme nouvelle simulation.
import { useState } from 'react';
import { formaterEuros, formaterMontantCalcule } from '../utils/format.js';
import Fenetre from './Fenetre.jsx';
import { libelleAns, MISE_A_JOUR, NOM_MAX, NOTE_MAX, NOUVELLE } from './regles.js';

function Rappel({ resultat }) {
  const morceaux = [
    formaterEuros(resultat.montant),
    resultat.revenusNetsAn === null
      ? 'revenus nets en cours de calcul'
      : `${formaterMontantCalcule(resultat.revenusNetsAn)} nets / an`,
    libelleAns(resultat.duree),
  ];
  return <p className="fenetre-simulation__rappel">{morceaux.join(' · ')}</p>;
}

function ChoixEnregistrement({ ouverte, mode, choisir }) {
  const choix = [
    { code: MISE_A_JOUR, libelle: `Mettre à jour « ${ouverte.nom} »` },
    { code: NOUVELLE, libelle: 'Enregistrer comme nouvelle simulation' },
  ];
  return (
    <fieldset className="fenetre-simulation__choix">
      <legend className="sr-only">Enregistrement</legend>
      {choix.map((c) => (
        <label key={c.code}>
          <input
            type="radio"
            name="mode-enregistrement"
            checked={mode === c.code}
            onChange={() => choisir(c.code)}
          />
          <span>{c.libelle}</span>
        </label>
      ))}
    </fieldset>
  );
}

// valider({ nom, note }, mode) : promesse ; en cas de refus, son message s'affiche
export default function EnregistrerSimulation({
  nomPropose,
  ouverte,
  resultat,
  valider,
  fermer,
  retour,
}) {
  const [nom, setNom] = useState(ouverte?.nom ?? nomPropose);
  const [note, setNote] = useState(ouverte?.note ?? '');
  const [mode, setMode] = useState(ouverte ? MISE_A_JOUR : NOUVELLE);
  const [etat, setEtat] = useState({ envoi: false, erreur: '' });

  async function soumettre(evenement) {
    evenement.preventDefault();
    setEtat({ envoi: true, erreur: '' });
    try {
      await valider({ nom: nom.trim(), note: note.trim() || null }, mode);
    } catch (err) {
      setEtat({ envoi: false, erreur: err.message });
    }
  }

  return (
    <Fenetre titre="Enregistrer la simulation" fermer={fermer} retour={retour}>
      <form className="fenetre-simulation__formulaire" onSubmit={soumettre}>
        {ouverte && <ChoixEnregistrement ouverte={ouverte} mode={mode} choisir={setMode} />}
        <div className="champ">
          <label htmlFor="nom-simulation">Nom de la simulation</label>
          <input
            id="nom-simulation"
            type="text"
            value={nom}
            maxLength={NOM_MAX}
            aria-describedby="nom-simulation-aide"
            onChange={(e) => setNom(e.target.value)}
          />
          <p id="nom-simulation-aide" className="fenetre-simulation__aide">
            Proposé automatiquement à partir des SCPI et de la durée. Modifiable.
          </p>
        </div>
        <div className="champ">
          <label htmlFor="note-simulation">Note (facultatif)</label>
          <textarea
            id="note-simulation"
            value={note}
            maxLength={NOTE_MAX}
            rows={2}
            placeholder="Ex. à comparer avec une autre SCPI"
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
        <Rappel resultat={resultat} />
        {etat.erreur && (
          <p className="compte__alerte" role="alert">
            {etat.erreur}
          </p>
        )}
        <div className="confirmation__actions">
          <button type="button" className="confirmation__bouton" onClick={fermer}>
            Annuler
          </button>
          <button
            type="submit"
            className="confirmation__bouton confirmation__bouton--principal"
            disabled={etat.envoi || nom.trim() === ''}
          >
            Enregistrer
          </button>
        </div>
      </form>
    </Fenetre>
  );
}
