// Correction US-11 (SCPI-259), décisions de la BA : en nue-propriété ou en usufruit,
// l'investisseur choisit la durée du démembrement parmi celles du catalogue de la SCPI, et le
// prix de la part dépend de cette durée (même règle que la simulation, US-08) :
//   - le catalogue donne, pour chaque durée, la part de la nue-propriété en % du prix de la
//     part (colonne « decote » de scpi_decote_demembrement : 87 sur 3 ans, 52 sur 20 ans) ;
//   - nue-propriété : prix × cette part (plus la durée est longue, moins la part coûte) ;
//   - usufruit : prix × (100 − cette part) (plus la durée est longue, plus elle coûte, mais
//     toujours moins que le prix de la part en pleine propriété).
// Une SCPI sans démembrement autorisé, ou sans durée au catalogue, ne propose que la pleine
// propriété. Prix arrondis au centime.

// Ligne du catalogue : durée en années, part de la nue-propriété en %
export type DecoteCatalogue = { duree: number; partNuePropriete: number };

// Durée proposée à l'investisseur, avec le prix d'une part pour chaque type démembré
export type DureeDemembrement = {
  duree: number;
  prixNuePropriete: number;
  prixUsufruit: number;
};

const auCentime = (montant: number) => Math.round(montant * 100) / 100;

// Durées proposées, de la plus courte à la plus longue ; vide si la SCPI ne propose pas le
// démembrement ou si son prix de part est inconnu
export function dureesDemembrement(
  autorise: boolean | null,
  decotes: DecoteCatalogue[],
  prixPart: number | null,
): DureeDemembrement[] {
  if (autorise !== true || prixPart === null || prixPart <= 0) return [];
  return [...decotes]
    .sort((a, b) => a.duree - b.duree)
    .map(({ duree, partNuePropriete }) => ({
      duree,
      prixNuePropriete: auCentime((prixPart * partNuePropriete) / 100),
      prixUsufruit: auCentime((prixPart * (100 - partNuePropriete)) / 100),
    }));
}
