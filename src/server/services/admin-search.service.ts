import type { Prisma } from '@prisma/client';
import { parseAdminQuery, type AdminLiveGroup, type AdminLiveHit, type AdminLiveResult, type AdminSearchQuery } from '@/lib/admin-search';
import { formatDay } from '@/lib/admin-format';
import { ADMIN_CUSTOMERS_PATH, ADMIN_ORDERS_PATH, adminCustomerPath, adminOrderPath } from '@/lib/constants/admin-orders';
import { DELIVERY_STATUS_LABELS, PAYMENT_STATUS_LABELS } from '@/lib/constants/order-status';
import { formatFcfa } from '@/lib/money';
import { formatDisplayTotal } from '@/lib/shop/order-admin';
import { formatPhoneDisplay } from '@/lib/shop/phone';
import { prisma } from '@/server/db';
import { resolveFoldedIds } from './accent-search';
import { ROW_SELECT, toRow, type AdminOrderRow } from './orders-admin.service';
import { NO_FOLDED, customerSearchWhere, orderTextConditions, productTextConditions, type FoldedIds } from './search-where';

/** Nombre maximal de lignes montrées par groupe sur la page de recherche (le total exact est donné à côté : on affine la recherche au-delà). */
export const ADMIN_SEARCH_LIMIT = 12;
/** Nombre de lignes par groupe dans la liste qui s'ouvre sous la loupe : courte, le reste est sur la page de recherche. */
export const ADMIN_LIVE_LIMIT = 5;

export interface AdminSearchCustomer {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  anonymizedAt: Date | null;
  orderCount: number;
}

export interface AdminSearchProduct {
  id: string;
  name: string;
  slug: string;
  price: number;
  salePrice: number | null;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
}

export interface AdminSearchResult {
  query: AdminSearchQuery;
  orders: { rows: AdminOrderRow[]; total: number };
  customers: { rows: AdminSearchCustomer[]; total: number };
  products: { rows: AdminSearchProduct[]; total: number };
}

/**
 * Commandes : référence (CMD-…, avec ou sans tiret), reçu, client (nom, e-mail, téléphone), livraison (pays, ville, adresse), notes,
 * produit commandé, références de paiement, ou montant (total, sous-total, livraison, acompte, ligne, paiement).
 * Plusieurs mots : chacun doit se retrouver quelque part. `folded` : les identifiants trouvés sans tenir compte des accents.
 */
export function buildSearchOrderWhere(query: AdminSearchQuery, folded: FoldedIds = NO_FOLDED): Prisma.OrderWhereInput {
  const { text, amount } = query;
  const or = orderTextConditions(text, folded);
  if (amount !== null) {
    or.push(
      { total: amount },
      { subtotal: amount },
      { deliveryFee: amount },
      { upfrontAmount: amount },
      { items: { some: { OR: [{ unitPriceSnapshot: amount }, { lineTotal: amount }] } } },
      { payments: { some: { amount } } },
    );
  }
  return { OR: or };
}

/** Produits : nom, adresse (slug), référence interne, catégorie, option, description (« jaune » → gamme jaune), ou prix (normal ou promotionnel). */
export function buildSearchProductWhere(query: AdminSearchQuery): Prisma.ProductWhereInput {
  const or = productTextConditions(query.text);
  if (query.amount !== null) or.push({ price: query.amount }, { salePrice: query.amount });
  return { OR: or };
}

export async function searchAdmin(raw: unknown, options: { limit?: number } = {}): Promise<AdminSearchResult> {
  const limit = options.limit ?? ADMIN_SEARCH_LIMIT;
  const query = parseAdminQuery(raw);
  if (!query.text) {
    return { query, orders: { rows: [], total: 0 }, customers: { rows: [], total: 0 }, products: { rows: [], total: 0 } };
  }
  const folded = await resolveFoldedIds(query.text);
  const orderWhere = buildSearchOrderWhere(query, folded);
  const customerWhere: Prisma.CustomerWhereInput = customerSearchWhere(query.text, folded);
  const productWhere = buildSearchProductWhere(query);
  const [orders, orderTotal, customers, customerTotal, products, productTotal] = await Promise.all([
    prisma.order.findMany({ where: orderWhere, select: ROW_SELECT, orderBy: { createdAt: 'desc' }, take: limit }),
    prisma.order.count({ where: orderWhere }),
    prisma.customer.findMany({
      where: customerWhere,
      select: { id: true, fullName: true, phone: true, email: true, anonymizedAt: true, _count: { select: { orders: true } } },
      orderBy: { createdAt: 'desc' },
      take: limit,
    }),
    prisma.customer.count({ where: customerWhere }),
    prisma.product.findMany({
      where: productWhere,
      select: { id: true, name: true, slug: true, price: true, salePrice: true, status: true },
      orderBy: { updatedAt: 'desc' },
      take: limit,
    }),
    prisma.product.count({ where: productWhere }),
  ]);
  return {
    query,
    orders: { rows: orders.map(toRow), total: orderTotal },
    customers: { rows: customers.map(({ _count, ...customer }) => ({ ...customer, orderCount: _count.orders })), total: customerTotal },
    products: { rows: products, total: productTotal },
  };
}

const PRODUCT_STATUS = { DRAFT: 'Brouillon', PUBLISHED: 'Publié', ARCHIVED: 'Archivé' } as const;

/** Résultat de la loupe du back-office : les lignes toutes prêtes (texte, lien), pour que la liste sous la barre reste légère côté navigateur. */
export function toLiveResult(result: AdminSearchResult): AdminLiveResult {
  const { query, orders, customers, products } = result;
  const orderHits: AdminLiveHit[] = orders.rows.map((order) => ({
    id: order.id,
    href: adminOrderPath(order.id),
    title: order.customerName,
    subtitle: `${order.reference} · ${formatDay(order.createdAt)}`,
    meta: formatDisplayTotal({ amount: order.displayAmount, estimated: order.totalEstimated }),
    badge: `${DELIVERY_STATUS_LABELS[order.deliveryStatus]} · ${PAYMENT_STATUS_LABELS[order.paymentStatus]}`,
  }));
  const customerHits: AdminLiveHit[] = customers.rows.map((customer) => ({
    id: customer.id,
    href: adminCustomerPath(customer.id),
    title: customer.fullName,
    subtitle: [formatPhoneDisplay(customer.phone), customer.email].filter(Boolean).join(' · '),
    meta: `${customer.orderCount} commande${customer.orderCount > 1 ? 's' : ''}`,
    badge: null,
  }));
  const productHits: AdminLiveHit[] = products.rows.map((product) => ({
    id: product.id,
    href: `/admin/produits/${product.id}`,
    title: product.name,
    subtitle: PRODUCT_STATUS[product.status],
    meta: formatFcfa(product.salePrice ?? product.price),
    badge: null,
  }));
  const encoded = encodeURIComponent(query.text);
  const groups: AdminLiveGroup[] = [
    { key: 'orders', title: 'Commandes', total: orders.total, hits: orderHits, moreHref: `${ADMIN_ORDERS_PATH}?q=${encoded}` },
    { key: 'customers', title: 'Clients', total: customers.total, hits: customerHits, moreHref: `${ADMIN_CUSTOMERS_PATH}?q=${encoded}` },
    { key: 'products', title: 'Produits', total: products.total, hits: productHits, moreHref: null },
  ];
  return { query: query.text, allHref: `/admin/recherche?q=${encoded}`, groups: groups.filter((group) => group.total > 0) };
}
