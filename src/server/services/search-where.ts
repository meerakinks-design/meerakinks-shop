import type { Prisma } from '@prisma/client';
import { rawTokens } from '@/lib/search-text';

// Conditions de recherche du back-office, partagées par la loupe (/admin/recherche et résultats sous la barre), la liste des commandes
// et la liste des clients : une même recherche trouve la même chose partout. Fonctions pures (aucune base ici), testables sans connexion.
//
// Un texte peut être un seul mot (« Awa », « 0700 », « CMD-7K3M ») ou plusieurs (« awa koné », « cocody angré »). Pour plusieurs mots,
// CHAQUE mot doit se retrouver quelque part dans la commande ou chez le client : l'ordre ne compte pas.

/** Identifiants trouvés sans tenir compte des accents (voir accent-search.ts) : « kone » trouve « Koné ». */
export interface FoldedIds {
  customerIds: readonly string[];
  orderIds: readonly string[];
}

export const NO_FOLDED: FoldedIds = { customerIds: [], orderIds: [] };

const contains = (value: string) => ({ contains: value, mode: 'insensitive' as const });
const digitsOf = (text: string): string => text.replace(/\D/g, '');

/** Un numéro est cherché à partir de 3 chiffres (« 0700 », « 07 00 00 » → 070000, « +225… »). */
const MIN_PHONE_DIGITS = 3;
/** Les champs longs (adresse, notes, références de paiement) ne sont cherchés qu'à partir de 3 lettres : deux lettres ramèneraient presque tout. */
const MIN_LONG_FIELD = 3;

/** « cmd 7k3m », « CMD7K3M », « cmd-7k3m » → « CMD-7K3M » : la référence se retrouve même sans le tiret. */
export function referenceNeedle(text: string): string | null {
  const match = /^cmd[\s._:#-]*([a-z0-9][a-z0-9\s-]*)$/i.exec(text.trim());
  const rest = match?.[1]?.replace(/[\s-]+/g, '');
  return rest ? `CMD-${rest.toUpperCase()}` : null;
}

/** Client : nom, e-mail, téléphone (chiffres). */
export function customerConditions(text: string): Prisma.CustomerWhereInput[] {
  const digits = digitsOf(text);
  return [{ fullName: contains(text) }, { email: contains(text) }, ...(digits.length >= MIN_PHONE_DIGITS ? [{ phone: { contains: digits } }] : [])];
}

/** Client : tous les mots (chacun dans le nom, l'e-mail ou le numéro) + les identifiants trouvés sans accent. */
export function customerSearchWhere(text: string, folded: FoldedIds = NO_FOLDED): Prisma.CustomerWhereInput {
  if (!text) return {};
  const words = rawTokens(text);
  return {
    OR: [
      ...customerConditions(text),
      ...(words.length > 1 ? [{ AND: words.map((word) => ({ OR: customerConditions(word) })) }] : []),
      ...(folded.customerIds.length > 0 ? [{ id: { in: [...folded.customerIds] } }] : []),
    ],
  };
}

/** Commande, pour UN morceau de texte : référence, reçu, client (nom, e-mail, téléphone), livraison (ville, adresse, pays), notes, produits commandés, références de paiement. */
export function orderConditions(text: string): Prisma.OrderWhereInput[] {
  const reference = referenceNeedle(text);
  const long = text.length >= MIN_LONG_FIELD;
  return [
    { reference: contains(text) },
    ...(reference ? [{ reference: contains(reference) }] : []),
    { customer: { is: { OR: customerConditions(text) } } },
    { items: { some: { OR: [{ productNameSnapshot: contains(text) }, { variantLabelSnapshot: contains(text) }] } } },
    ...(text.length >= 2 ? [{ shippingCity: contains(text) }, { shippingAddress: contains(text) }, { shippingCountry: contains(text) }] : []),
    ...(long
      ? [
          { customerNote: contains(text) },
          { internalNote: contains(text) },
          { receipt: { is: { number: contains(text) } } },
          { payments: { some: { OR: [{ providerRef: contains(text) }, { note: contains(text) }] } } },
        ]
      : []),
  ];
}

/** Commande : le texte entier, ou tous les mots (chacun quelque part), plus les identifiants trouvés sans accent. */
export function orderTextConditions(text: string, folded: FoldedIds = NO_FOLDED): Prisma.OrderWhereInput[] {
  const words = rawTokens(text);
  return [
    ...orderConditions(text),
    ...(words.length > 1 ? [{ AND: words.map((word) => ({ OR: orderConditions(word) })) }] : []),
    ...(folded.orderIds.length > 0 ? [{ id: { in: [...folded.orderIds] } }] : []),
    ...(folded.customerIds.length > 0 ? [{ customerId: { in: [...folded.customerIds] } }] : []),
  ];
}

/** Produit (back-office) : nom, identifiant, référence interne (SKU), catégorie, option (SKU, libellé), et la description à partir de 3 lettres (« jaune » → gamme jaune). */
export function productConditions(text: string): Prisma.ProductWhereInput[] {
  return [
    { name: contains(text) },
    { slug: contains(text) },
    { sku: contains(text) },
    { category: { is: { name: contains(text) } } },
    { variants: { some: { OR: [{ label: contains(text) }, { sku: contains(text) }] } } },
    ...(text.length >= MIN_LONG_FIELD ? [{ description: contains(text) }] : []),
  ];
}

export function productTextConditions(text: string): Prisma.ProductWhereInput[] {
  const words = rawTokens(text);
  return [...productConditions(text), ...(words.length > 1 ? [{ AND: words.map((word) => ({ OR: productConditions(word) })) }] : [])];
}
