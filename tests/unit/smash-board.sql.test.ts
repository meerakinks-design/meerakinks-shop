import { readFileSync } from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mulberry32 } from '@/lib/smash/engine';
import { RANK_DATE_ORDER, aheadOfWhere, compareRank, type RankKey } from '@/lib/smash/ranking';

// La VRAIE migration (prisma/migrations/…_smash_leaderboard) est exécutée sur un Postgres en mémoire (PGlite) : le fichier SQL est donc
// vérifié ici (Prisma ne peut pas le valider hors connexion). Le tri du classement et le calcul du rang sont ensuite confrontés à
// `compareRank` sur des centaines de joueurs, égalités comprises.
let db: PGlite;

const MIGRATION = readFileSync(path.resolve(__dirname, '../../prisma/migrations/20261203000000_smash_leaderboard/migration.sql'), 'utf8');

interface Row extends RankKey {
  hidden: boolean;
}

/** Traduit en SQL la condition Prisma de `aheadOfWhere` (seuls les opérateurs qu'elle emploie : gt, lt, not, égalité). */
function toSql(condition: unknown, params: unknown[]): string {
  const bind = (value: unknown) => {
    params.push(value);
    return `$${params.length}`;
  };
  if (typeof condition !== 'object' || condition === null || condition instanceof Date) throw new Error('condition inattendue');
  const parts: string[] = [];
  for (const [key, value] of Object.entries(condition)) {
    if (key === 'OR') {
      parts.push(`(${(value as unknown[]).map((entry) => `(${toSql(entry, params)})`).join(' OR ')})`);
    } else if (value !== null && typeof value === 'object' && !(value instanceof Date)) {
      for (const [operator, operand] of Object.entries(value)) {
        if (operator === 'not' && operand === null) parts.push(`"${key}" IS NOT NULL`);
        else if (operator === 'gt') parts.push(`"${key}" > ${bind(operand)}`);
        else if (operator === 'lt') parts.push(`"${key}" < ${bind(operand)}`);
        else throw new Error(`opérateur ${operator} non traduit`);
      }
    } else {
      parts.push(`"${key}" = ${bind(value)}`);
    }
  }
  return parts.join(' AND ');
}

async function insert(id: string, row: Row | { bestSeconds: number; bestScore: number; bestAt: Date | null; hidden: boolean }) {
  await db.query(
    `INSERT INTO "GamePlayer" ("id","pseudo","pseudoKey","tokenHash","hidden","bestSeconds","bestScore","bestAt") VALUES ($1,$1,$1,$1,$2,$3,$4,$5)`,
    [id, row.hidden, row.bestSeconds, row.bestScore, row.bestAt],
  );
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(MIGRATION);
});

afterAll(async () => {
  await db.close();
});

describe('migration du classement (SQL réel)', () => {
  it('crée les deux tables, le type et les index prévus', async () => {
    const tables = await db.query<{ table_name: string }>(`SELECT table_name FROM information_schema.tables WHERE table_schema='public' ORDER BY 1`);
    expect(tables.rows.map((row) => row.table_name)).toEqual(['GamePlayer', 'GameSession']);
    const indexes = await db.query<{ indexname: string }>(`SELECT indexname FROM pg_indexes WHERE schemaname='public' ORDER BY 1`);
    expect(indexes.rows.map((row) => row.indexname)).toEqual(
      expect.arrayContaining([
        'GamePlayer_pseudoKey_key',
        'GamePlayer_tokenHash_key',
        'GamePlayer_hidden_bestSeconds_bestScore_bestAt_idx',
        'GamePlayer_lastSeenAt_idx',
        'GameSession_playerId_startedAt_idx',
        'GameSession_status_startedAt_idx',
      ]),
    );
    const statuses = await db.query<{ enumlabel: string }>(`SELECT enumlabel FROM pg_enum e JOIN pg_type t ON t.oid=e.enumtypid WHERE t.typname='GameSessionStatus' ORDER BY e.enumsortorder`);
    expect(statuses.rows.map((row) => row.enumlabel)).toEqual(['STARTED', 'VALID', 'REJECTED']);
  });

  it('refuse deux joueurs au même pseudo (clé canonique) et deux fois le même secret', async () => {
    await db.query(`INSERT INTO "GamePlayer" ("id","pseudo","pseudoKey","tokenHash") VALUES ('u1','Meëra','meera','h1')`);
    await expect(db.query(`INSERT INTO "GamePlayer" ("id","pseudo","pseudoKey","tokenHash") VALUES ('u2','MEE_RA','meera','h2')`)).rejects.toThrow(/pseudoKey/);
    await expect(db.query(`INSERT INTO "GamePlayer" ("id","pseudo","pseudoKey","tokenHash") VALUES ('u3','Autre','autre','h1')`)).rejects.toThrow(/tokenHash/);
  });

  it('supprimer un joueur supprime ses parties (droit à l’effacement) et pas celles des autres', async () => {
    await db.query(`INSERT INTO "GamePlayer" ("id","pseudo","pseudoKey","tokenHash") VALUES ('c1','Cascade','cascade','hc1'),('c2','Reste','reste','hc2')`);
    await db.query(`INSERT INTO "GameSession" ("id","playerId") VALUES ('s1','c1'),('s2','c1'),('s3','c2')`);
    await db.query(`DELETE FROM "GamePlayer" WHERE "id"='c1'`);
    const left = await db.query<{ id: string }>(`SELECT "id" FROM "GameSession" WHERE "id" IN ('s1','s2','s3') ORDER BY 1`);
    expect(left.rows.map((row) => row.id)).toEqual(['s3']);
  });

  it('une partie commence « STARTED », sans résultat', async () => {
    const created = await db.query<{ status: string; durationMs: number | null; score: number | null }>(`SELECT "status","durationMs","score" FROM "GameSession" WHERE "id"='s3'`);
    expect(created.rows[0]).toEqual({ status: 'STARTED', durationMs: null, score: null });
  });
});

describe('classement : le SQL donne exactement l’ordre de compareRank', () => {
  it('trie et calcule le rang de 300 joueurs (beaucoup d’égalités), masqués et sans partie exclus', async () => {
    await db.exec(`DELETE FROM "GamePlayer"`);
    const random = mulberry32(2026);
    const rows: Row[] = [];
    for (let index = 0; index < 300; index += 1) {
      // Peu de valeurs possibles : on force des égalités de durée, de score et de date.
      const row: Row = {
        id: `p${String(index).padStart(3, '0')}`,
        bestSeconds: 4 + Math.floor(random() * 6) * 5,
        bestScore: 100 + Math.floor(random() * 4) * 50,
        bestAt: new Date(Date.UTC(2026, 11, 1 + Math.floor(random() * 3), 8, Math.floor(random() * 2) * 30)),
        hidden: random() < 0.08,
      };
      rows.push(row);
      await insert(row.id, row);
    }
    await insert('never', { bestSeconds: 0, bestScore: 0, bestAt: null, hidden: false }); // inscrit, n'a jamais joué

    const expected = rows.filter((row) => !row.hidden).sort(compareRank);

    // 1. L'ordre du service (orderBy Prisma inliné : durée ↓, score ↓, date selon RANK_DATE_ORDER, id ↑)
    const ordered = await db.query<{ id: string }>(
      `SELECT "id" FROM "GamePlayer" WHERE "hidden" = false AND "bestAt" IS NOT NULL ORDER BY "bestSeconds" DESC, "bestScore" DESC, "bestAt" ${RANK_DATE_ORDER.toUpperCase()}, "id" ASC`,
    );
    expect(ordered.rows.map((row) => row.id)).toEqual(expected.map((row) => row.id));

    // 2. Le rang de chacun = nombre de joueurs classés devant + 1, par la VRAIE condition `aheadOfWhere`
    for (const [index, row] of expected.entries()) {
      const params: unknown[] = [];
      const condition = toSql(aheadOfWhere(row), params);
      const ahead = await db.query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM "GamePlayer" WHERE ${condition}`, params);
      expect(ahead.rows[0]!.n + 1, `rang de ${row.id}`).toBe(index + 1);
    }
  });

  it('un joueur masqué disparaît du classement sans changer le rang des autres joueurs devant lui', async () => {
    await db.exec(`DELETE FROM "GamePlayer"`);
    const base = new Date('2026-12-01T10:00:00Z');
    await insert('a', { bestSeconds: 90, bestScore: 500, bestAt: base, hidden: false });
    await insert('b', { bestSeconds: 80, bestScore: 500, bestAt: base, hidden: true });
    await insert('c', { bestSeconds: 70, bestScore: 500, bestAt: base, hidden: false });
    const params: unknown[] = [];
    const ahead = await db.query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM "GamePlayer" WHERE ${toSql(aheadOfWhere({ id: 'c', bestSeconds: 70, bestScore: 500, bestAt: base }), params)}`, params);
    expect(ahead.rows[0]!.n + 1).toBe(2); // « b » est masqué : « c » est deuxième, pas troisième
  });
});

describe('record : mise à jour conditionnelle en une requête (deux parties simultanées ne s’écrasent pas)', () => {
  // Même condition que `submitScore` : seule une partie STRICTEMENT meilleure (durée, puis score) remplace le record.
  const improve = (id: string, seconds: number, score: number) =>
    db.query(
      `UPDATE "GamePlayer" SET "bestSeconds"=$2, "bestScore"=$3, "bestAt"=NOW() WHERE "id"=$1 AND ("bestSeconds" < $2 OR ("bestSeconds" = $2 AND "bestScore" < $3))`,
      [id, seconds, score],
    );

  it('ne baisse jamais un record, même si la plus mauvaise partie arrive en dernier', async () => {
    await db.exec(`DELETE FROM "GamePlayer"`);
    await insert('r', { bestSeconds: 0, bestScore: 0, bestAt: null, hidden: false });
    expect((await improve('r', 60, 300)).affectedRows).toBe(1);
    expect((await improve('r', 45, 900)).affectedRows).toBe(0); // plus courte : refusée malgré un meilleur score
    expect((await improve('r', 60, 300)).affectedRows).toBe(0); // égalité : le record garde sa date
    expect((await improve('r', 60, 310)).affectedRows).toBe(1); // même durée, meilleur score
    expect((await improve('r', 61, 10)).affectedRows).toBe(1); // plus longue
    const final = await db.query<{ bestSeconds: number; bestScore: number }>(`SELECT "bestSeconds","bestScore" FROM "GamePlayer" WHERE "id"='r'`);
    expect(final.rows[0]).toEqual({ bestSeconds: 61, bestScore: 10 });
  });

  it('une partie « STARTED » ne peut être comptée qu’une fois', async () => {
    await db.exec(`DELETE FROM "GamePlayer"`);
    await insert('g', { bestSeconds: 0, bestScore: 0, bestAt: null, hidden: false });
    await db.query(`INSERT INTO "GameSession" ("id","playerId") VALUES ('once','g')`);
    const claim = () => db.query(`UPDATE "GameSession" SET "status"='VALID' WHERE "id"='once' AND "playerId"='g' AND "status"='STARTED'`);
    expect((await claim()).affectedRows).toBe(1);
    expect((await claim()).affectedRows).toBe(0);
  });
});
