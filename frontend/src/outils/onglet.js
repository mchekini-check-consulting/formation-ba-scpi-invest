import { useEffect } from 'react';

// Outils de test (import du catalogue, la SCPI et la banque de l'investisseur simulées) :
// titre court « SCPI+ · … » et icône d'onglet propre, pour les distinguer d'un coup d'œil
// de l'application SCPI Invest. Titre et icône d'origine remis en quittant l'écran.
export function useOnglet(titre, icone) {
  useEffect(() => {
    const lien = document.querySelector('link[rel="icon"]');
    const avant = { titre: document.title, icone: lien?.getAttribute('href') };
    document.title = titre;
    lien?.setAttribute('href', icone);
    return () => {
      document.title = avant.titre;
      if (avant.icone) lien?.setAttribute('href', avant.icone);
    };
  }, [titre, icone]);
}
