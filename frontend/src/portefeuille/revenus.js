// US-23 « Suivre mes revenus mois par mois » (SCPI-270), modèle C choisi par le BA (Q13) :
// revenus versés et revenus acquis, et leurs cumuls, sur les mêmes mois.
//   Règle 3 : revenu acquis d'un mois (estimé) = somme des revenus mensuels (C6) des
//     investissements qui en produisent ce mois-là : actif, pas en nue-propriété, jouissance au
//     plus tard le 1er du mois. Le revenu mensuel d'un dossier (montant × dernier taux ÷ 12)
//     est donc le même chaque mois depuis sa jouissance : on le reprend de US-20
//     (revenuMensuel, > 0 s'il produit). Compté jusqu'au dernier mois terminé.
//   Règle 5 (décision du référent, 09/12/2026, remplace le calcul par fréquence de versement) :
//     revenu versé d'un mois = somme des revenus réellement reçus (US-18, table revenu_recu)
//     dont la date de versement tombe ce mois-là. L'acquis reste une estimation.
//   Règle 2 : du premier mois ayant produit ou reçu un revenu au dernier mois terminé, ou au
//     mois du dernier versement reçu s'il est plus tard (un versement daté du mois en cours est
//     affiché : sans filtre, le total versé est égal au « Total reçu » du bloc « Revenus
//     reçus ») ; la période d'affichage des revenus (filtre US-24) peut raccourcir la fenêtre
//     (défaut : depuis le début).

export const AUCUN_REVENU = 'Aucun revenu perçu pour l’instant.';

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

// Premier mois affiché selon la période choisie (filtre US-24), dernier mois affiché inclus
function debutPeriode(periode, premier, dernier) {
  if (periode === '3_mois') return Math.max(premier, dernier - 2);
  if (periode === '12_mois') return Math.max(premier, dernier - 11);
  if (periode === 'annee_civile') return Math.max(premier, dernier - (dernier % 12));
  return premier;
}

// Revenus reçus (US-18) des dossiers affichés : les filtres US-24 retiennent des dossiers,
// retrouvés ici par leur numéro. revenus : null tant qu'ils ne sont pas connus (chargement,
// erreur) ; le versé n'est alors pas affiché.
export function versementsRetenus(revenus, scpis) {
  if (!revenus) return null;
  const numeros = new Set(scpis.flatMap((scpi) => scpi.dossiers.map((d) => d.numero)));
  return revenus.filter((r) => numeros.has(r.numeroDossier));
}

// Revenus mois par mois des SCPI (déjà filtrées par US-24). versements : revenus reçus des
// dossiers retenus ([{ verseLe: « 2026-12-05 », montant }], voir versementsRetenus), null
// s'ils ne sont pas connus : versé et cumul versé valent alors null. aujourdHui :
// « 2026-11-17 » (heure de Paris). partNette : part du brut qui reste après impôt sur le
// revenu et prélèvements sociaux (ex. 0,528), null si inconnue. Renvoie les mois affichés.
export function revenusParMois(
  scpis,
  versements,
  aujourdHui,
  periode = 'depuis_debut',
  partNette = null,
) {
  const termine = versMois(aujourdHui) - 1;
  const produits = scpis
    .flatMap((scpi) =>
      scpi.dossiers
        .filter((d) => d.revenuMensuel > 0 && d.jouissanceLe)
        .map((d) => ({ debut: premierMoisProduit(d.jouissanceLe), revenu: d.revenuMensuel })),
    )
    .filter((s) => s.debut <= termine);
  const recus = (versements ?? []).map((v) => ({ mois: versMois(v.verseLe), montant: v.montant }));
  if (produits.length === 0 && recus.length === 0) return { mois: [] };

  const premier = Math.min(...produits.map((s) => s.debut), ...recus.map((v) => v.mois));
  const dernier = Math.max(termine, ...recus.map((v) => v.mois));
  const debut = debutPeriode(periode, premier, dernier);
  const verseConnu = versements !== null;

  let cumulVerse = 0;
  let cumulAcquis = 0;
  const mois = [];
  for (let m = debut; m <= dernier; m += 1) {
    const verse = recus.filter((v) => v.mois === m).reduce((t, v) => t + v.montant, 0);
    // Acquis : mois terminés seulement (le mois en cours n'est pas encore acquis)
    const acquis =
      m <= termine ? produits.reduce((t, s) => t + (m >= s.debut ? s.revenu : 0), 0) : 0;
    cumulVerse += verse;
    cumulAcquis += acquis;
    mois.push({
      mois: versCode(m),
      acquis: arrondi(acquis),
      cumulAcquis: arrondi(cumulAcquis),
      ...net(partNette, { acquis, cumulAcquis }),
      ...(verseConnu
        ? {
            verse: arrondi(verse),
            cumulVerse: arrondi(cumulVerse),
            ...net(partNette, { verse, cumulVerse }),
          }
        : { verse: null, cumulVerse: null }),
    });
  }
  return { mois };
}

// Revenus nets (après fiscalité, estimés) : chaque montant brut × part nette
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
