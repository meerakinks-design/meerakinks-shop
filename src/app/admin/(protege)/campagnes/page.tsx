import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState } from '@/components/admin/EmptyState';
import { NEWSLETTER_ADMIN } from '@/content/newsletter';
import { formatPromoDay } from '@/content/promotions';
import { ADMIN_CAMPAIGNS_PATH } from '@/lib/constants/newsletter';
import { requireAdminPage } from '@/server/auth/guards';
import { listCampaigns } from '@/server/services/newsletter-campaign.service';

export const metadata: Metadata = { title: NEWSLETTER_ADMIN.campaigns.title };
export const dynamic = 'force-dynamic';

const BADGE = { QUEUED: 'badge-warn', SENDING: 'badge-warn', DONE: 'badge-ok', CANCELLED: 'badge-muted' } as const;

export default async function CampaignsPage() {
  await requireAdminPage();
  const t = NEWSLETTER_ADMIN.campaigns;
  const campaigns = await listCampaigns();

  return (
    <main>
      <div className="page-head">
        <h1>{t.title}</h1>
      </div>
      <p className="help-text">{t.intro}</p>
      {campaigns.length === 0 ? (
        <EmptyState title={t.empty} />
      ) : (
        <ul className="plain-list">
          {campaigns.map((campaign) => (
            <li key={campaign.id} className="card">
              <div className="promo-row">
                <div className="promo-row-head">
                  <strong>{campaign.subject}</strong>
                  <span className={`badge ${BADGE[campaign.status]}`}>{t.statuses[campaign.status]}</span>
                </div>
                <p className="help-text">
                  {t.progress(campaign.counts.sent + campaign.counts.failed + campaign.counts.skipped, campaign.totalRecipients)} · créée le {formatPromoDay(new Date(campaign.createdAt))}
                  {campaign.promotion ? ` · ${t.promotion} : ${campaign.promotion.name}` : ''}
                </p>
                <div className="promo-row-actions">
                  <Link className="btn btn-quiet btn-small" href={`${ADMIN_CAMPAIGNS_PATH}/${campaign.id}`}>
                    Voir
                  </Link>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
