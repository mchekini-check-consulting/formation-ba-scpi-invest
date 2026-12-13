// Ville avec suggestions (KYC et Mon profil, pays = France) : dès que le code postal a
// 5 chiffres, l'écran propose la ou les communes de ce code postal (service public des
// communes, via le backend : route /adresses/communes). Une seule commune : la ville se
// remplit seule si elle est vide ou ne correspond pas au code postal.
// Même modèle « combobox » que l'adresse (ChampAdresse.jsx) : flèches, Entrée, Échap.
// Hors France, ou si le service ne répond pas : saisie libre.
// Rectificatifs KYC : quand le service répond qu'aucune commune n'a ce code postal,
// `signalerInconnu(code)` le signale au formulaire (code postal refusé au « Suivant ») ;
// autre réponse, panne ou nouvelle saisie : `signalerInconnu(undefined)`.
import { useEffect, useId, useRef, useState } from 'react';
import { attributsCombobox } from './combobox.js';
import ListeSuggestions from './ListeSuggestions.jsx';

const CODE_POSTAL = /^\d{5}$/;

// Communes du code postal ; une réponse arrivée après un autre code postal est ignorée,
// une panne donne une liste vide (marquée `panne` : elle ne dit pas que le code est inconnu)
function useCommunes(codePostal, actif, chercher) {
  const [trouvees, setTrouvees] = useState({ pour: null, liste: [], panne: false });
  const code = (codePostal ?? '').trim();
  const aChercher = actif && CODE_POSTAL.test(code);
  useEffect(() => {
    if (!aChercher) return undefined;
    let courante = true;
    chercher(code)
      .then(
        (liste) => ({ liste, panne: false }),
        () => ({ liste: [], panne: true }),
      )
      .then(({ liste, panne }) => courante && setTrouvees({ pour: code, liste, panne }));
    return () => {
      courante = false;
    };
  }, [code, aChercher, chercher]);
  const recue = aChercher && trouvees.pour === code;
  return {
    communes: recue ? trouvees.liste : [],
    inconnu: recue && !trouvees.panne && trouvees.liste.length === 0 ? code : undefined,
  };
}

export default function ChampVille({
  id,
  valeur,
  changer,
  codePostal,
  actif,
  chercher,
  invalide,
  decritPar,
  autoComplete,
  signalerInconnu = () => {},
}) {
  const idListe = `${useId()}-liste`;
  const { communes, inconnu } = useCommunes(codePostal, actif, chercher);

  // Signalé seulement quand il change (la fonction reçue change à chaque affichage) ;
  // rien à l'ouverture tant qu'aucun code postal inconnu n'a été trouvé
  const signaler = useRef(signalerInconnu);
  useEffect(() => {
    signaler.current = signalerInconnu;
  });
  const dernier = useRef(undefined);
  useEffect(() => {
    if (dernier.current === inconnu) return;
    dernier.current = inconnu;
    signaler.current(inconnu);
  }, [inconnu]);
  const [position, setPosition] = useState(0);
  const [ferme, setFerme] = useState(true);
  const remplie = useRef(null);

  // Une seule commune pour ce code postal : ville remplie si elle ne correspond pas
  // (une fois par liste reçue, pour laisser l'utilisateur corriger ensuite)
  useEffect(() => {
    if (communes.length !== 1 || remplie.current === communes) return;
    remplie.current = communes;
    if ((valeur ?? '').trim() !== communes[0]) changer(communes[0]);
  }, [communes, valeur, changer]);

  const ouvert = !ferme && communes.length > 1;
  const telle = (commune) => commune;

  function retenir(commune) {
    changer(commune);
    setFerme(true);
  }

  const actions = {
    ArrowDown: () => setPosition((i) => Math.min(i + 1, communes.length - 1)),
    ArrowUp: () => setPosition((i) => Math.max(i - 1, 0)),
    Enter: () => retenir(communes[position]),
    Escape: () => setFerme(true),
  };

  function touche(event) {
    if (!ouvert && event.key === 'ArrowDown' && communes.length > 1) {
      event.preventDefault();
      setPosition(0);
      setFerme(false);
      return;
    }
    const action = ouvert && actions[event.key];
    if (!action) return;
    event.preventDefault(); // Entrée : ne pas envoyer le formulaire
    action();
  }

  return (
    <div className="choix-pays">
      <input
        id={id}
        {...attributsCombobox({ idListe, ouvert, position, invalide, decritPar })}
        autoComplete={communes.length > 1 ? 'off' : autoComplete}
        value={valeur ?? ''}
        onChange={(e) => {
          changer(e.target.value);
          setFerme(false);
        }}
        onFocus={() => {
          setPosition(0);
          setFerme(false);
        }}
        onKeyDown={touche}
        onBlur={() => setFerme(true)}
      />
      {ouvert && (
        <ListeSuggestions
          idListe={idListe}
          libelle="Communes"
          elements={communes}
          position={position}
          cle={telle}
          texte={telle}
          choisir={retenir}
          survoler={setPosition}
        />
      )}
    </div>
  );
}
