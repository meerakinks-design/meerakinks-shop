import { searchTokens } from '@/lib/search-text';
import { prisma } from '@/server/db';
import { logError } from '@/server/logger';
import { buildCustomerFoldedQuery, buildOrderFoldedQuery } from '@/server/services/accent-search.sql';
import { NO_FOLDED, type FoldedIds } from '@/server/services/search-where';

/**
 * Clients et commandes qui correspondent au texte SANS tenir compte des accents (« kone » → « Koné », « abobote » → « Abobo-Té »).
 * Le résultat s'ajoute aux conditions habituelles de la recherche : il ne les remplace jamais. Jamais bloquant : si la requête échoue
 * (base indisponible, version de PostgreSQL inattendue), la recherche continue sans cette aide et l'erreur est écrite dans le journal.
 * Un texte sans lettre (« 12500 », « 0700 ») n'a pas d'accent à replier : aucune requête.
 */
export async function resolveFoldedIds(text: string): Promise<FoldedIds> {
  const tokens = searchTokens(text);
  if (!tokens.some((token) => /\p{L}/u.test(token))) return NO_FOLDED;
  try {
    const [customers, orders] = await Promise.all([
      prisma.$queryRaw<{ id: string }[]>(buildCustomerFoldedQuery(tokens)),
      prisma.$queryRaw<{ id: string }[]>(buildOrderFoldedQuery(tokens)),
    ]);
    return { customerIds: customers.map((row) => row.id), orderIds: orders.map((row) => row.id) };
  } catch (error) {
    logError('search.accent_fold_failed', {}, error);
    return NO_FOLDED;
  }
}
