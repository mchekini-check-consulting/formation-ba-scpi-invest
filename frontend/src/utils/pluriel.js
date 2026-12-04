// AN-47 : accord en nombre des libellés qui contiennent un nombre, commun à tous les
// écrans. En français, 0 et 1 restent au singulier : « 0 part », « 1 part », « 2 parts ».

// Mot seul accordé : accord(2, 'part') -> « parts », accord(1, 'correspond',
// 'correspondent') -> « correspond » ; pluriel irrégulier en troisième argument.
export function accord(nombre, singulier, pluriel = `${singulier}s`) {
  return Math.abs(Number(nombre)) < 2 ? singulier : pluriel;
}

// Nombre suivi du mot accordé : pluriel(1, 'part') -> « 1 part », pluriel(3, 'actif')
// -> « 3 actifs ».
export function pluriel(nombre, singulier, motPluriel) {
  return `${nombre} ${accord(nombre, singulier, motPluriel)}`;
}
