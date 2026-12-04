import type { Metadata } from 'next';
import Link from 'next/link';
import { PromotionsList } from '@/components/admin/PromotionsList';
import { PROMO_ADMIN } from '@/content/promotions';
import { requireAdminPage } from '@/server/auth/guards';
import { listPromotions } from '@/server/services/promotions.service';

export const metadata: Metadata = { title: PROMO_ADMIN.title };
export const dynamic = 'force-dynamic';

export default async function PromotionsPage() {
  await requireAdminPage();
  const promotions = await listPromotions();

  return (
    <main>
      <div className="page-head">
        <h1>{PROMO_ADMIN.title}</h1>
        {promotions.length > 0 && (
          <Link className="btn" href="/admin/promotions/nouveau">
            {PROMO_ADMIN.newButton}
          </Link>
        )}
      </div>
      <PromotionsList promotions={promotions} />
    </main>
  );
}
