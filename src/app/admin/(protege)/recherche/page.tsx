import type { Metadata } from 'next';
import Link from 'next/link';
import { DeliveryBadge, NextMove, PaymentBadge } from '@/components/admin/OrderBadges';
import { EmptyState } from '@/components/admin/EmptyState';
import { formatDay } from '@/lib/admin-format';
import { cleanAdminQuery } from '@/lib/admin-search';
import { ADMIN_CUSTOMERS_PATH, ADMIN_ORDERS_PATH, adminCustomerPath, adminOrderPath } from '@/lib/constants/admin-orders';
import { formatFcfa } from '@/lib/money';
import { formatDisplayTotal } from '@/lib/shop/order-admin';
import { formatPhoneDisplay } from '@/lib/shop/phone';
import { requireAdminPage } from '@/server/auth/guards';
import { searchAdmin } from '@/server/services/admin-search.service';

export const metadata: Metadata = { title: 'Recherche' };
export const dynamic = 'force-dynamic';

const PRODUCT_STATUS = { DRAFT: 'Brouillon', PUBLISHED: 'Publié', ARCHIVED: 'Archivé' } as const;

/** Recherche partout : commandes (CMD-…, client, adresse, produit, montant), clients (nom, téléphone, e-mail) et produits (nom, prix, couleur). */
export default async function AdminSearchPage({ searchParams }: { searchParams: { q?: string | string[] } }) {
  await requireAdminPage();
  const q = cleanAdminQuery(searchParams.q);
  const result = await searchAdmin(q);
  const { orders, customers, products } = result;
  const none = orders.total + customers.total + products.total === 0;

  return (
    <main>
      <div className="page-head">
        <h1>Recherche</h1>
        {q && <span className="help-text">« {q} »</span>}
      </div>

      <form action="/admin/recherche" method="get" role="search" className="search-form" style={{ marginBottom: 'var(--space-4)' }}>
        <label className="visually-hidden" htmlFor="admin-recherche-q">
          Rechercher dans le back-office
        </label>
        <input id="admin-recherche-q" name="q" type="search" defaultValue={q} placeholder="CMD-…, nom, téléphone, e-mail, ville, produit, montant" maxLength={80} />
        <button className="btn btn-quiet" type="submit">
          Chercher
        </button>
      </form>

      {!q && <EmptyState title="Que cherches-tu ?" description="Une référence (CMD-…), un nom, un numéro, une adresse e-mail, une ville ou un quartier, un produit ou un montant (12 500)." />}
      {q && none && <EmptyState title="Aucun résultat" description="Essaie une autre orthographe, quelques chiffres du numéro, ou un montant sans l’unité." />}

      {orders.total > 0 && (
        <section className="card" aria-labelledby="search-orders">
          <h2 id="search-orders">
            Commandes <span className="help-text">({orders.total})</span>
          </h2>
          <ul className="order-list">
            {orders.rows.map((order) => (
              <li key={order.id}>
                <Link href={adminOrderPath(order.id)} className="order-row">
                  <span className="order-row-head">
                    <strong>{order.customerName}</strong>
                    <span className="help-text">
                      {order.reference} · {formatDay(order.createdAt)}
                    </span>
                  </span>
                  <span className="order-row-meta">
                    <span className="badge-row">
                      <NextMove deliveryStatus={order.deliveryStatus} paymentStatus={order.paymentStatus} />
                      <DeliveryBadge status={order.deliveryStatus} />
                      <PaymentBadge status={order.paymentStatus} />
                    </span>
                    <span className="money">{formatDisplayTotal({ amount: order.displayAmount, estimated: order.totalEstimated })}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {orders.total > orders.rows.length && (
            <p className="help-text">
              + {orders.total - orders.rows.length} autres : <Link href={`${ADMIN_ORDERS_PATH}?q=${encodeURIComponent(q)}`}>ouvrir la liste des commandes</Link>.
            </p>
          )}
        </section>
      )}

      {customers.total > 0 && (
        <section className="card" aria-labelledby="search-customers">
          <h2 id="search-customers">
            Clients <span className="help-text">({customers.total})</span>
          </h2>
          <ul className="order-list">
            {customers.rows.map((customer) => (
              <li key={customer.id}>
                <Link href={adminCustomerPath(customer.id)} className="order-row">
                  <span className="order-row-head">
                    <strong>{customer.fullName}</strong>
                    <span className="help-text">{[formatPhoneDisplay(customer.phone), customer.email].filter(Boolean).join(' · ')}</span>
                  </span>
                  <span className="order-row-meta">
                    <span className="help-text">
                      {customer.orderCount} commande{customer.orderCount > 1 ? 's' : ''}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {customers.total > customers.rows.length && (
            <p className="help-text">
              + {customers.total - customers.rows.length} autres : <Link href={`${ADMIN_CUSTOMERS_PATH}?q=${encodeURIComponent(q)}`}>ouvrir la liste des clients</Link>.
            </p>
          )}
        </section>
      )}

      {products.total > 0 && (
        <section className="card" aria-labelledby="search-products">
          <h2 id="search-products">
            Produits <span className="help-text">({products.total})</span>
          </h2>
          <ul className="order-list">
            {products.rows.map((product) => (
              <li key={product.id}>
                <Link href={`/admin/produits/${product.id}`} className="order-row">
                  <span className="order-row-head">
                    <strong>{product.name}</strong>
                    <span className="help-text">{PRODUCT_STATUS[product.status]}</span>
                  </span>
                  <span className="order-row-meta">
                    <span className="money">{formatFcfa(product.salePrice ?? product.price)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {products.total > products.rows.length && <p className="help-text">+ {products.total - products.rows.length} autres : précise la recherche.</p>}
        </section>
      )}
    </main>
  );
}
