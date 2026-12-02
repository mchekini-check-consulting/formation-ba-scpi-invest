// Simulations enregistrées vues depuis l'écran Simuler (maquette A1) :
//   - nombre : simulations déjà enregistrées (bouton « Mes simulations (N) »), null si
//     inconnu ;
//   - ouverte : simulation rouverte depuis « Mes simulations » (/simulation?simulation=<id>)
//     ou déjà enregistrée depuis cet écran, { id, nom, note } ; null pour une nouvelle ;
//   - rouvrir : à l'ouverture, ses lignes remplacent la saisie (résultat recalculé), les
//     SCPI qui ne sont plus simulables sont retirées avec un message ;
//   - enregistrer : création ou mise à jour (choix de la fenêtre), puis message.
import { useEffect, useState } from 'react';
import { MISE_A_JOUR, messageRetirees, rouvrir, SIMULATION_INTROUVABLE } from './regles.js';

export const enregistree = (nom) => `Simulation « ${nom} » enregistrée`;
export const miseAJour = (nom) => `Simulation « ${nom} » mise à jour`;

const resume = ({ id, nom, note }) => ({ id, nom, note });

export function useSimulationEnregistree({ api, idOuverte, ouverteInitiale, scpis, setLignes }) {
  const [nombre, setNombre] = useState(null);
  const [ouverte, setOuverte] = useState(ouverteInitiale ?? null);
  const [message, setMessage] = useState(null); // { texte, lien }
  const [alerte, setAlerte] = useState('');

  useEffect(() => {
    let actif = true;
    api
      .lister()
      .then((liste) => actif && setNombre(liste.length))
      .catch(() => {});
    return () => {
      actif = false;
    };
  }, [api]);

  // Simulation demandée par l'adresse, rouverte une fois les SCPI connues
  useEffect(() => {
    if (!scpis || !idOuverte) return undefined;
    let actif = true;
    api
      .lire(idOuverte)
      .then((simulation) => {
        if (!actif) return;
        const { lignes, retirees } = rouvrir(simulation, scpis);
        if (lignes.length) setLignes(lignes);
        setOuverte(resume(simulation));
        if (retirees > 0) setMessage({ texte: messageRetirees(retirees), lien: false });
      })
      .catch(() => actif && setAlerte(SIMULATION_INTROUVABLE));
    return () => {
      actif = false;
    };
  }, [api, idOuverte, scpis, setLignes]);

  // saisie : { nom, note, lignes, montant, revenusNetsAn, duree }
  async function enregistrer(saisie, mode) {
    const majour = ouverte && mode === MISE_A_JOUR;
    const simulation = majour
      ? await api.mettreAJour(ouverte.id, saisie)
      : await api.enregistrer(saisie);
    setOuverte(resume(simulation));
    if (!majour) setNombre((n) => (n === null ? null : n + 1));
    setMessage({
      texte: majour ? miseAJour(simulation.nom) : enregistree(simulation.nom),
      lien: true,
    });
    return simulation;
  }

  return { nombre, ouverte, message, alerte, enregistrer };
}
