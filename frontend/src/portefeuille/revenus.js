// US-23 « Suivre mes revenus mois par mois » (SCPI-270), modèle C choisi par le BA (Q13) :
// revenus versés (barres empilées par fréquence de versement) et revenus acquis (trait), et
// leurs cumuls, sur les mêmes mois.
//   Règle 2 : du premier mois ayant produit un revenu au dernier mois terminé ; la période
//     d'affichage des revenus (filtre US-24) peut raccourcir la fenêtre (défaut : depuis le début).
//   Règle 3 : revenu acquis d'un mois = somme des revenus mensuels (C6) des investissements qui
//     en produisent ce mois-là : actif, pas en nue-propriété, jouissance au plus tard le 1er du
//     mois. Le revenu mensuel d'un dossier (montant × dernier taux ÷ 12) est donc le même chaque
//     mois depuis sa jouissance : on le reprend de US-20 (revenuMensuel, > 0 s'il produit).
//   Règle 5 : revenu versé d'un mois = pour une SCPI mensuelle, son acquis du mois ; sinon, le
//     dernier mois de chaque période (trimestre : mars, juin, sept., déc.), la somme de ses
//     acquis sur la période, 0 € les autres mois. Fréquences hors story (décision du BA) : même
//     règle en fin de période (bimestrielle : fév., avr. ; semestrielle : juin, déc. ;
//     annuelle : déc.) ; fréquence inconnue : trimestrielle.

export const AUCUN_REVENU = 'Aucun revenu perçu pour l’instant.';

// Nombre de mois de chaque période de versement, dans l'ordre d'affichage (légende, barres)
export const FREQUENCES = [
  { id: 'Mensuelle', mois: 1, libelle: 'Mensuelle' },
  { id: 'Bimestrielle', mois: 2, libelle: 'Bimestrielle' },
  { id: 'Trimestrielle', mois: 3, libelle: 'Trimestrielle' },
  { id: 'Semestrielle', mois: 6, libelle: 'Semestrielle' },
  { id: 'Annuelle', mois: 12, libelle: 'Annuelle' },
];
const PAR_DEFAUT = 'Trimestrielle';

const frequenceDe = (code) => FREQUENCES.find((f) => f.id === code) ?? frequenceDe(PAR_DEFAUT);

// Mois repérés par un nombre : année × 12 + (mois - 1)
const versMois = (jour) => {
  const [annee, mois] = jour.split('-').map(Number);
  return annee * 12 + mois - 1;
};
const versCode = (m) => `${Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, '0')}`;
const arrondi = (valeur) => Math.round(valeur * 100) / 100;

// Premier mois où le dossier produit : celui de la jouissance si elle tombe le 1er, sinon le
// suivant (jouissance au plus tard le 1er du mois)
function premierMoisProduit(jouissanceLe) {
  const m = versMois(jouissanceLe);
  return jouissanceLe.endsWith('-01') ? m : m + 1;
}

// Premier mois affiché selon la période choisie (filtre US-24), dernier mois terminé inclus
function debutPeriode(periode, premier, dernier) {
  if (periode === '3_mois') return Math.max(premier, dernier - 2);
  if (periode === '12_mois') return Math.max(premier, dernier - 11);
  if (periode === 'annee_civile') return Math.max(premier, dernier - (dernier % 12));
  return premier;
}

// Revenus mois par mois des SCPI (déjà filtrées par US-24). aujourdHui : « 2026-11-17 »
// (heure de Paris). partNette : part du brut qui reste après impôt sur le revenu et
// prélèvements sociaux (ex. 0,528), null si inconnue. Renvoie les mois affichés et les
// fréquences présentes (légende).
export function revenusParMois(scpis, aujourdHui, periode = 'depuis_debut', partNette = null) {
  const dernier = versMois(aujourdHui) - 1;
  const sources = scpis.flatMap((scpi) =>
    scpi.dossiers
      .filter((d) => d.revenuMensuel > 0 && d.jouissanceLe)
      .map((d) => ({
        debut: premierMoisProduit(d.jouissanceLe),
        revenu: d.revenuMensuel,
        frequence: frequenceDe(scpi.frequence),
      })),
  );
  const produits = sources.filter((s) => s.debut <= dernier);
  if (produits.length === 0) return { mois: [], frequences: [] };

  const premier = Math.min(...produits.map((s) => s.debut));
  const debut = debutPeriode(periode, premier, dernier);
  const acquisDe = (s, m) => (m >= s.debut ? s.revenu : 0);
  const verseDe = (s, m) => {
    const k = s.frequence.mois;
    if ((m + 1) % k !== 0) return 0;
    let total = 0;
    for (let i = m - k + 1; i <= m; i += 1) total += acquisDe(s, i);
    return total;
  };

  const frequences = FREQUENCES.filter((f) => produits.some((s) => s.frequence === f));
  let cumulVerse = 0;
  let cumulAcquis = 0;
  const mois = [];
  for (let m = debut; m <= dernier; m += 1) {
    const ligne = { mois: versCode(m) };
    let verse = 0;
    for (const f of frequences) {
      const montant = arrondi(
        produits.filter((s) => s.frequence === f).reduce((t, s) => t + verseDe(s, m), 0),
      );
      ligne[f.id] = montant;
      verse += montant;
    }
    const acquis = produits.reduce((t, s) => t + acquisDe(s, m), 0);
    cumulVerse += verse;
    cumulAcquis += acquis;
    mois.push({
      ...ligne,
      verse: arrondi(verse),
      acquis: arrondi(acquis),
      cumulVerse: arrondi(cumulVerse),
      cumulAcquis: arrondi(cumulAcquis),
      ...net(partNette, { verse, acquis, cumulVerse, cumulAcquis }),
    });
  }
  return { mois, frequences };
}

// Revenus nets (après fiscalité) : chaque montant brut × part nette
function net(partNette, brut) {
  if (partNette === null) return {};
  return Object.fromEntries(
    Object.entries(brut).map(([cle, v]) => [`${cle}Net`, arrondi(v * partNette)]),
  );
}

// « nov. 25 » : libellé court d'un mois sous les barres
const MOIS_COURT = new Intl.DateTimeFormat('fr-FR', { month: 'short', year: '2-digit' });
const MOIS_LONG = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' });
const dateDe = (code) => new Date(`${code}-15T12:00:00Z`);
export const moisCourt = (code) => MOIS_COURT.format(dateDe(code));
export const moisLong = (code) => MOIS_LONG.format(dateDe(code));

// Lignes de l'estimation fiscale (net) : revenu annuel de chaque SCPI qui produit des revenus
// (revenu du mois × 12), sans les SCPI retirées du catalogue (gerant null), inconnues de
// l'estimation ; leur brut prend alors la même part nette que les autres.
export function lignesEstimation(scpis) {
  return scpis
    .filter((scpi) => scpi.gerant !== null)
    .map((scpi) => ({
      scpiId: scpi.scpiId,
      revenuAnnuel: arrondi(scpi.dossiers.reduce((t, d) => t + (d.revenuMensuel ?? 0), 0) * 12),
    }))
    .filter((ligne) => ligne.revenuAnnuel > 0);
}
