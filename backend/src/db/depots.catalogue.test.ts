import { type SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it, vi } from 'vitest';
import { AUCUN_FILTRE } from '../catalogue/filtres.js';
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

describe('dépôt du Catalogue : nombre de résultats de la recherche (AN-14)', () => {
  it('même condition que la liste, sans limite', async () => {
    const { depot, requetes } = preparer([{ total: 27 }]);
    expect(await depot.compterRecherche(2025, 'Upéka', AUCUN_FILTRE)).toBe(27);
    expect(requetes[0]).toMatch(/^ select count\(\*\)::int as total from scpi_catalog c/);
    expect(requetes[0]).toContain('like $');
    expect(requetes[0]).not.toContain('limit');
  });
});
