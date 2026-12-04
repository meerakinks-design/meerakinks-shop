import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CampaignPump } from '@/components/admin/CampaignPump';
import { NEWSLETTER_ADMIN } from '@/content/newsletter';
import { ADMIN_CAMPAIGNS_PATH } from '@/lib/constants/newsletter';
import { getEmailConfig } from '@/server/integrations/resend';
import { requireAdminPage } from '@/server/auth/guards';
import { getCampaign, newsletterQuotaLeft } from '@/server/services/newsletter-campaign.service';
import { getSiteUrl } from '@/server/services/newsletter.service';

export const metadata: Metadata = { title: NEWSLETTER_ADMIN.campaigns.title };
export const dynamic = 'force-dynamic';

export default async function CampaignPage({ params }: { params: { id: string } }) {
  await requireAdminPage();
  const t = NEWSLETTER_ADMIN.campaigns;
  const [campaign, quota] = await Promise.all([getCampaign(params.id), newsletterQuotaLeft()]);
  if (!campaign) notFound();
  const configured = Boolean(getEmailConfig() && getSiteUrl());

  return (
    <main>
      <Link className="back-link" href={ADMIN_CAMPAIGNS_PATH}>
        ← {t.title}
      </Link>
      <div className="page-head">
        <h1>{campaign.subject}</h1>
      </div>
      {campaign.promotion && (
        <p className="help-text">
          {t.promotion} : <Link href={`/admin/promotions/${campaign.promotion.id}`}>{campaign.promotion.name}</Link>
        </p>
      )}
      {/* `key` : un changement d'état venu du serveur remet la jauge à zéro avec les bons chiffres. */}
      <CampaignPump key={`${campaign.status}-${campaign.counts.sent}-${campaign.counts.pending}`} campaign={campaign} cap={quota.cap} left={quota.left} configured={configured} />
      {campaign.errors.length > 0 && (
        <section className="card" aria-labelledby="campaign-errors">
          <h2 id="campaign-errors">{t.errors}</h2>
          <ul className="plain-list">
            {campaign.errors.map((message) => (
              <li key={message} className="help-text">
                {message}
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
