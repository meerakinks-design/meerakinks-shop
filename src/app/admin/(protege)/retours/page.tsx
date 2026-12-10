import type { Metadata } from 'next';
import Link from 'next/link';
import { FeedbackManager, type FeedbackItem } from '@/components/admin/FeedbackManager';
import { StarsText } from '@/components/admin/StarsText';
import { formatAbidjanDateTime } from '@/lib/analytics/classify';
import { FEEDBACK_ADMIN_PATH, FEEDBACK_MIN_RATINGS_TO_SHOW, FEEDBACK_STATUSES, FEEDBACK_STATUS_LABELS, type FeedbackStatus } from '@/lib/constants/feedback';
import { requireAdminPage } from '@/server/auth/guards';
import { feedbackStats, listFeedback } from '@/server/services/feedback.service';

export const metadata: Metadata = { title: 'Retours clients' };
export const dynamic = 'force-dynamic';

interface PageProps {
  searchParams: { statut?: string; basses?: string; page?: string };
}

function href(params: { statut?: string; basses?: boolean; page?: number }): string {
  const query = new URLSearchParams();
  if (params.statut) query.set('statut', params.statut);
  if (params.basses) query.set('basses', '1');
  if (params.page && params.page > 1) query.set('page', String(params.page));
  const text = query.toString();
  return text ? `${FEEDBACK_ADMIN_PATH}?${text}` : FEEDBACK_ADMIN_PATH;
}

export default async function FeedbackPage({ searchParams }: PageProps) {
  await requireAdminPage();
  const status = (FEEDBACK_STATUSES as readonly string[]).includes(searchParams.statut ?? '') ? (searchParams.statut as FeedbackStatus) : undefined;
  const lowOnly = searchParams.basses === '1';
  const page = Math.max(1, Number.parseInt(searchParams.page ?? '1', 10) || 1);
  const [{ items, total, pageSize }, stats] = await Promise.all([listFeedback({ status, lowOnly, page }), feedbackStats()]);
  const pages = Math.max(1, Math.ceil(total / pageSize));

  const rows: FeedbackItem[] = items.map((item) => ({
    id: item.id,
    siteRating: item.siteRating,
    serviceRating: item.serviceRating,
    topics: item.topics,
    message: item.message,
    wantsReply: item.wantsReply,
    contactEmail: item.contactEmail,
    contactPhone: item.contactPhone,
    contactPurged: item.contactPurgedAt !== null,
    publishConsent: item.publishConsent,
    firstName: item.firstName,
    isPublished: item.isPublished,
    verified: item.orderId !== null,
    status: item.status,
    receivedAt: formatAbidjanDateTime(item.createdAt),
  }));

  return (
    <main>
      <div className="page-head">
        <h1>Retours clients</h1>
      </div>

      <section className="card feedback-stats" aria-label="Résumé des notes">
        <p>
          <strong>{stats.total}</strong> avis · site{' '}
          {stats.siteAverage !== null ? (
            <>
              <strong>{stats.siteAverage.toString().replace('.', ',')}</strong> / 5
            </>
          ) : (
            '—'
          )}
          {stats.serviceAverage !== null && (
            <>
              {' '}
              · service <strong>{stats.serviceAverage.toString().replace('.', ',')}</strong> / 5 ({stats.serviceCount})
            </>
          )}
        </p>
        <ul className="plain-list feedback-distribution" aria-label="Répartition des notes du site">
          {[5, 4, 3, 2, 1].map((value) => (
            <li key={value}>
              <StarsText value={value} label="Note" /> <span>{stats.distribution[value] ?? 0}</span>
            </li>
          ))}
        </ul>
        <p className="help-text">
          Sur la page d’accueil, les étoiles et la moyenne s’affichent à partir de {FEEDBACK_MIN_RATINGS_TO_SHOW} avis ({stats.total >= FEEDBACK_MIN_RATINGS_TO_SHOW ? 'seuil atteint' : `encore ${FEEDBACK_MIN_RATINGS_TO_SHOW - stats.total} à recevoir`}). La moyenne compte tous les avis,
          même les moins bons ; seuls les messages que tu choisis d’afficher (avec l’accord de la cliente) sont cités.
        </p>
      </section>

      <nav className="filter-links" aria-label="Filtrer les retours">
        <Link aria-current={!status && !lowOnly ? 'page' : undefined} href={href({})}>
          Tous
        </Link>
        {FEEDBACK_STATUSES.map((value) => (
          <Link key={value} aria-current={status === value ? 'page' : undefined} href={href({ statut: value, basses: lowOnly })}>
            {FEEDBACK_STATUS_LABELS[value]}
          </Link>
        ))}
        <Link aria-current={lowOnly ? 'page' : undefined} href={href({ statut: status, basses: !lowOnly })}>
          Notes basses (≤ 2)
        </Link>
      </nav>

      <FeedbackManager items={rows} />

      {pages > 1 && (
        <nav className="pagination" aria-label="Pages">
          {page > 1 && <Link href={href({ statut: status, basses: lowOnly, page: page - 1 })}>← Précédent</Link>}
          <span className="help-text">
            Page {page} / {pages}
          </span>
          {page < pages && <Link href={href({ statut: status, basses: lowOnly, page: page + 1 })}>Suivant →</Link>}
        </nav>
      )}
    </main>
  );
}
