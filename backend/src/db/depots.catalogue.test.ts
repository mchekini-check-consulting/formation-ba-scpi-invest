import { type SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it, vi } from 'vitest';
import { AUCUN_FILTRE } from '../catalogue/filtres.js';
import { TRI_PAR_DEFAUT } from '../catalogue/tri.js';
import { depotCatalogue } from './depots.js';
import type { Db } from './index.js';

// Requêtes du dépôt du Catalogue lues sans base : la requête envoyée est capturée puis
// rendue en texte SQL (les tests sur PostgreSQL sont dans test/catalogue.e2e-test.ts)
function preparer(lignes: Record<string, unknown>[] = []) {
  const requetes: string[] = [];
  const dialecte = new PgDialect();
  const execute = vi.fn(async (requete: SQL) => {
    requetes.push(dialecte.sqlToQuery(requete).sql.replace(/\s+/g, ' '));
    return { rows: lignes };
  });
  return { depot: depotCatalogue({ execute } as unknown as Db), requetes };
}

const ordre = (requete: string) =>
  requete.slice(requete.indexOf(' order by ', requete.indexOf(') x')));

describe('dépôt du Catalogue : tri (AN-13)', () => {
  it.each(['nom', 'gerant', 'pays', 'secteur'] as const)(
    'tri par %s : majuscules et accents ignorés, égalité -> nom sans accents',
    async (critere) => {
      const { depot, requetes } = preparer();
      await depot.lister(2025, 12, 0, AUCUN_FILTRE, { critere, sens: 'asc' });
      const tri = ordre(requetes[0]);
      // colonne triée passée par translate() puis lower(), avant le sens
      expect(tri).toMatch(
        /^ order by lower\(.*translate\(x\.[a-z"A-Z]+, \$\d+, \$\d+\).*\) asc nulls last/,
      );
      // égalité : nom sans accents ni majuscules, puis nom et id (ordre stable)
      expect(tri).toMatch(
        /nulls last, lower\(.*translate\(x\.nom, \$\d+, \$\d+\).*\), x\.nom, x\.id /,
      );
    },
  );

  it('tri numérique (taux) : colonne telle quelle, égalité -> nom sans accents', async () => {
    const { depot, requetes } = preparer();
    await depot.lister(2025, 12, 0, AUCUN_FILTRE, { critere: 'taux', sens: 'desc' });
    const tri = ordre(requetes[0]);
    expect(tri).toMatch(/^ order by x\."tauxDistribution" desc nulls last, lower\(/);
  });
});

describe('dépôt du Catalogue : recherche tolérante aux erreurs de saisie', () => {
  it('candidats : nom et société de gestion des SCPI filtrées, sans limite', async () => {
    const candidats = [{ id: 1, nom: 'Upéka', gerant: 'Corum' }];
    const { depot, requetes } = preparer(candidats);
    expect(await depot.candidatsRecherche(2025, AUCUN_FILTRE)).toEqual(candidats);
    expect(requetes[0]).toMatch(
      /^ select c\.id, c\.nom, nullif\(trim\(c\.gerant\), ''\) as gerant from scpi_catalog c/,
    );
    expect(requetes[0]).toContain('where true');
    expect(requetes[0]).not.toContain('limit');
  });

  it('cartes : exactes avant approchantes, puis le tri choisi, limitées', async () => {
    const { depot, requetes } = preparer([{ id: 2 }]);
    expect(await depot.cartesRecherche(2025, [2, 5], [7], 20, TRI_PAR_DEFAUT)).toEqual([{ id: 2 }]);
    expect(requetes[0]).toMatch(/where c\.id in \(\$\d+, \$\d+, \$\d+\)/);
    expect(ordre(requetes[0])).toMatch(
      /^ order by case when x\.id in \(\$\d+, \$\d+\) then 0 else 1 end, x\."tauxDistribution" desc nulls last/,
    );
    expect(requetes[0]).toMatch(/limit \$\d+ offset \$\d+$/);
  });

  it('cartes : seulement des approchantes -> aucune exacte en tête', async () => {
    const { depot, requetes } = preparer();
    await depot.cartesRecherche(2025, [], [7], 20, TRI_PAR_DEFAUT);
    expect(ordre(requetes[0])).toMatch(/^ order by case when false then 0 else 1 end, /);
  });

  it('cartes : aucune SCPI trouvée -> pas de requête', async () => {
    const { depot, requetes } = preparer();
    expect(await depot.cartesRecherche(2025, [], [], 20, TRI_PAR_DEFAUT)).toEqual([]);
    expect(requetes).toEqual([]);
  });
});
