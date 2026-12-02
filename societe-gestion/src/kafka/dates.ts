import { ErreurEnvoi } from './accuses.js';

// US-18, outils de test (option 1 validée par le BA le 02/12/2026) : le testeur peut imposer
// les dates que la SCPI fixe (réception, jouissance, prélèvement, versement des revenus),
// passées ou futures, pour tester des investissements anciens ou à venir. Champ vide ou
// absent : la date calculée normalement par la SCPI.

// Date AAAA-MM-JJ qui existe, années 2000 à 2099 ; undefined si rien n'est saisi ;
// ErreurEnvoi 400 si la saisie est invalide
export function dateSaisie(valeur: unknown, champ: string): string | undefined {
  if (valeur === undefined || valeur === null || valeur === '') return undefined;
  if (typeof valeur === 'string' && /^20\d{2}-\d{2}-\d{2}$/.test(valeur)) {
    const date = new Date(`${valeur}T00:00:00Z`);
    if (!Number.isNaN(date.getTime()) && date.toISOString().startsWith(valeur)) return valeur;
  }
  throw new ErreurEnvoi(400, `${champ} : date AAAA-MM-JJ attendue (années 2000 à 2099).`);
}
