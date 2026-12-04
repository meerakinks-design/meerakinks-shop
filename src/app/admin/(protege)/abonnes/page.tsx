import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState } from '@/components/admin/EmptyState';
import { Pagination } from '@/components/admin/Pagination';
import { SubscribersList } from '@/components/admin/SubscribersList';
import { NEWSLETTER_ADMIN } from '@/content/newsletter';
import { ADMIN_SUBSCRIBERS_PATH, NEWSLETTER_STATUSES } from '@/lib/constants/newsletter';
import { subscribersQuerySchema, type SubscribersQuery } from '@/lib/validation/newsletter.schema';
import { requireAdminPage } from '@/server/auth/guards';
import { listSubscribers } from '@/server/services/newsletter.service';

export const metadata: Metadata = { title: NEWSLETTER_ADMIN.subscribers.title };
export const dynamic = 'force-dynamic';

const first = (value: string | string[] | undefined): string | undefined => (typeof value === 'string' ? value : undefined);

export default async function SubscribersPage({ searchParams }: { searchParams: { status?: string | string[]; search?: string | string[]; page?: string | string[] } }) {
  const admin = await requireAdminPage();
  const t = NEWSLETTER_ADMIN.subscribers;
  const parsed = subscribersQuerySchema.safeParse({ status: first(searchParams.status), search: first(searchParams.search), page: first(searchParams.page) });
  const query: SubscribersQuery = parsed.success ? parsed.data : { page: 1 };
  const result = await listSubscribers(query);
  const pageCount = Math.max(1, Math.ceil(result.total / result.pageSize));
  const { search, status } = query;

  return (
    <main>
      <div className="page-head">
        <h1>{t.title}</h1>
        {admin.role === 'OWNER' && (
          <a className="btn btn-quiet" href="/api/v1/admin/newsletter/subscribers/export" download>
            {t.exportCsv}
          </a>
        )}
      </div>
      <p className="help-text">{t.intro}</p>

      <ul className="promo-row-actions" aria-label="Filtrer par statut">
        <li>
          <Link className={`btn btn-small${status ? ' btn-quiet' : ''}`} href={ADMIN_SUBSCRIBERS_PATH}>
            {t.all}
          </Link>
        </li>
        {NEWSLETTER_STATUSES.map((value) => (
          <li key={value}>
            <Link className={`btn btn-small${status === value ? '' : ' btn-quiet'}`} href={`${ADMIN_SUBSCRIBERS_PATH}?status=${value}`}>
              {result.counts[value]} {t.counters[value]}
            </Link>
          </li>
        ))}
      </ul>

      <div className="toolbar">
        <span />
        <form action={ADMIN_SUBSCRIBERS_PATH} method="get" role="search" className="search-form">
          <label className="visually-hidden" htmlFor="search">
            {t.searchLabel}
          </label>
          <input id="search" name="search" type="search" defaultValue={search ?? ''} placeholder="exemple@mail.com" maxLength={120} />
          {status && <input type="hidden" name="status" value={status} />}
          <button className="btn btn-quiet" type="submit">
            {t.search}
          </button>
        </form>
      </div>

      {result.items.length === 0 ? <EmptyState title={t.empty} description="" /> : <SubscribersList items={result.items} />}
      <Pagination basePath={ADMIN_SUBSCRIBERS_PATH} params={{ status, search }} page={result.page} pageCount={pageCount} />
    </main>
  );
}
