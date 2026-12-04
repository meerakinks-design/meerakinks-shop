import { Prisma } from '@prisma/client';

// Séparé de accent-search.ts : ce fichier n'importe pas le client de base de données, ce qui permet de tester la requête SQL réelle sans connexion.
//
// Pourquoi : « contains … insensitive » de Prisma ignore les majuscules mais PAS les accents. Taper « kone » ne trouve donc pas « Koné »,
// ni « abidjan cocody » « Cocody, Abidjan » écrit avec des accents. Ces deux requêtes comparent des textes sans accents (fonction
// `translate`, présente dans tout PostgreSQL : aucune extension à installer, aucune migration) et rendent seulement des identifiants,
// que la recherche ajoute à ses conditions habituelles.

const GROUPS: ReadonlyArray<readonly [letters: string, plain: string]> = [
  ['àáâãäåāăą', 'a'],
  ['çćč', 'c'],
  ['ďđ', 'd'],
  ['èéêëēěę', 'e'],
  ['ìíîïīı', 'i'],
  ['ñńň', 'n'],
  ['òóôõöøō', 'o'],
  ['ŕř', 'r'],
  ['śšş', 's'],
  ['ťţ', 't'],
  ['ùúûüūůű', 'u'],
  ['ýÿ', 'y'],
  ['źżž', 'z'],
];

const pairs = GROUPS.flatMap(([letters, plain]) => [...letters].flatMap((letter) => [[letter, plain] as const, [letter.toUpperCase(), plain] as const]));

/** Les lettres accentuées (minuscules et majuscules : `lower` de la base ne les connaît pas toujours) et leur équivalent sans accent, même longueur. */
export const ACCENTED_LETTERS = pairs.map(([letter]) => letter).join('');
export const PLAIN_LETTERS = pairs.map(([, plain]) => plain).join('');

/** « kone » → « %kone% » ; les caractères spéciaux de LIKE (% _ \) sont neutralisés. */
export const likePattern = (token: string): string => `%${token.replace(/[\\%_]/g, '\\$&')}%`;

const folded = (column: Prisma.Sql): Prisma.Sql => Prisma.sql`lower(translate(${column}, ${ACCENTED_LETTERS}, ${PLAIN_LETTERS}))`;

const allTokens = (column: Prisma.Sql, tokens: readonly string[]): Prisma.Sql =>
  Prisma.join(
    tokens.map((token) => Prisma.sql`${folded(column)} LIKE ${likePattern(token)}`),
    ' AND ',
  );

/** Clients dont le nom contient TOUS les mots (sans tenir compte des accents ni des majuscules). */
export function buildCustomerFoldedQuery(tokens: readonly string[], limit = 200): Prisma.Sql {
  return Prisma.sql`SELECT "id" FROM "Customer" WHERE ${allTokens(Prisma.sql`"fullName"`, tokens)} LIMIT ${limit}`;
}

/** Commandes dont la livraison (pays, ville, adresse) ou la note du client contient TOUS les mots. */
export function buildOrderFoldedQuery(tokens: readonly string[], limit = 200): Prisma.Sql {
  const text = Prisma.sql`concat_ws(' ', "shippingCountry", "shippingCity", "shippingAddress", "customerNote")`;
  return Prisma.sql`SELECT "id" FROM "Order" WHERE ${allTokens(text, tokens)} LIMIT ${limit}`;
}
