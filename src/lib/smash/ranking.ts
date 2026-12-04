// Règle du classement : durée tenue (en secondes entières, comme à l'écran), puis score, puis date.
//  1. Le plus long temps tenu passe devant.
//  2. À durée égale, le meilleur score.
//  3. À durée et score égaux, celui qui l'a réalisé EN PREMIER (la date de la meilleure partie, la plus ancienne devant) : battre un
//     record demande de le dépasser, pas de l'égaler. 🟡 À confirmer : pour que le plus récent passe devant, inverser `RANK_DATE_ORDER`.
//  4. Dernier recours, l'identifiant : l'ordre est toujours total, deux joueurs n'ont jamais le même rang.
// `compareRank` (en mémoire), `aheadOfWhere` (rang d'un joueur) et le `orderBy` du service décrivent le MÊME ordre : un test les confronte
// sur une vraie base PostgreSQL (PGlite).
// Chaque joueur n'apparaît qu'UNE fois, avec sa meilleure partie.
//
// La durée est comptée en secondes ENTIÈRES (celles que le joueur voit) : sinon deux joueurs à « 47 s » seraient départagés par des
// millisecondes invisibles, et le plus faible score passerait parfois devant.

export const RANK_DATE_ORDER = 'asc' as const;

/** Ce qui sert à classer un joueur : sa meilleure partie. */
export interface RankKey {
  id: string;
  bestSeconds: number;
  bestScore: number;
  bestAt: Date;
}

/** Négatif si `a` est classé devant `b`. */
export function compareRank(a: RankKey, b: RankKey): number {
  if (a.bestSeconds !== b.bestSeconds) return b.bestSeconds - a.bestSeconds;
  if (a.bestScore !== b.bestScore) return b.bestScore - a.bestScore;
  const byDate = a.bestAt.getTime() - b.bestAt.getTime();
  if (byDate !== 0) return RANK_DATE_ORDER === 'asc' ? byDate : -byDate;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Une partie est-elle un nouveau record ? Strictement meilleure en durée, ou à durée égale en score (une égalité ne remplace pas le record : la date reste la première). */
export function beatsRecord(next: { seconds: number; score: number }, record: { bestSeconds: number; bestScore: number }): boolean {
  return next.seconds > record.bestSeconds || (next.seconds === record.bestSeconds && next.score > record.bestScore);
}

/**
 * Condition (Prisma `where`) des joueurs classés DEVANT `me` : leur nombre + 1 est le rang de `me`.
 * Les joueurs masqués ou sans partie ne comptent pas.
 */
export function aheadOfWhere(me: RankKey) {
  const dateAhead = RANK_DATE_ORDER === 'asc' ? { lt: me.bestAt } : { gt: me.bestAt };
  return {
    hidden: false,
    bestAt: { not: null },
    OR: [
      { bestSeconds: { gt: me.bestSeconds } },
      { bestSeconds: me.bestSeconds, bestScore: { gt: me.bestScore } },
      { bestSeconds: me.bestSeconds, bestScore: me.bestScore, bestAt: dateAhead },
      { bestSeconds: me.bestSeconds, bestScore: me.bestScore, bestAt: me.bestAt, id: { lt: me.id } },
    ],
  };
}
