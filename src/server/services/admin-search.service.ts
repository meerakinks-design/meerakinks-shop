import type { Prisma } from '@prisma/client';
import { parseAdminQuery, type AdminSearchQuery } from '@/lib/admin-search';
import { prisma } from '@/server/db';
import { ROW_SELECT, buildCustomerListWhere, toRow, type AdminOrderRow } from './orders-admin.service';

/** Nombre maximal de lignes montrées par groupe (le total exact est donné à côté : on affine la recherche au-delà). */
export const ADMIN_SEARCH_LIMIT = 12;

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

/** Commandes : référence (CMD-…), client (nom, e-mail, téléphone), produit commandé, ou montant (total, sous-total, livraison, acompte, ligne, paiement). */
export function buildSearchOrderWhere(query: AdminSearchQuery): Prisma.OrderWhereInput {
  const { text, digits, amount } = query;
  const or: Prisma.OrderWhereInput[] = [
    { reference: { contains: text, mode: 'insensitive' } },
    { customer: { is: buildCustomerListWhere(text) } },
    { items: { some: { productNameSnapshot: { contains: text, mode: 'insensitive' } } } },
  ];
  if (digits) or.push({ customer: { is: { phone: { contains: digits } } } });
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

/** Produits : nom, adresse (slug), ou prix (normal ou promotionnel). */
export function buildSearchProductWhere(query: AdminSearchQuery): Prisma.ProductWhereInput {
  const or: Prisma.ProductWhereInput[] = [{ name: { contains: query.text, mode: 'insensitive' } }, { slug: { contains: query.text, mode: 'insensitive' } }];
  if (query.amount !== null) or.push({ price: query.amount }, { salePrice: query.amount });
  return { OR: or };
}

export async function searchAdmin(raw: unknown): Promise<AdminSearchResult> {
  const query = parseAdminQuery(raw);
  if (!query.text) {
    return { query, orders: { rows: [], total: 0 }, customers: { rows: [], total: 0 }, products: { rows: [], total: 0 } };
  }
  const orderWhere = buildSearchOrderWhere(query);
  const customerWhere: Prisma.CustomerWhereInput = buildCustomerListWhere(query.text);
  const productWhere = buildSearchProductWhere(query);
  const [orders, orderTotal, customers, customerTotal, products, productTotal] = await Promise.all([
    prisma.order.findMany({ where: orderWhere, select: ROW_SELECT, orderBy: { createdAt: 'desc' }, take: ADMIN_SEARCH_LIMIT }),
    prisma.order.count({ where: orderWhere }),
    prisma.customer.findMany({
      where: customerWhere,
      select: { id: true, fullName: true, phone: true, email: true, anonymizedAt: true, _count: { select: { orders: true } } },
      orderBy: { createdAt: 'desc' },
      take: ADMIN_SEARCH_LIMIT,
    }),
    prisma.customer.count({ where: customerWhere }),
    prisma.product.findMany({
      where: productWhere,
      select: { id: true, name: true, slug: true, price: true, salePrice: true, status: true },
      orderBy: { updatedAt: 'desc' },
      take: ADMIN_SEARCH_LIMIT,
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
