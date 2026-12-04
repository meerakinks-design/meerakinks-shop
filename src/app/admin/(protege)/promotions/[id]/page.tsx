import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PromotionDetail } from '@/components/admin/PromotionDetail';
import { PROMO_ADMIN } from '@/content/promotions';
import { requireAdminPage } from '@/server/auth/guards';
import { getPromotion } from '@/server/services/promotions.service';

export const metadata: Metadata = { title: PROMO_ADMIN.title };
export const dynamic = 'force-dynamic';

export default async function PromotionPage({ params }: { params: { id: string } }) {
  await requireAdminPage();
  const promotion = await getPromotion(params.id);
  if (!promotion) notFound();

  return (
    <main>
      <Link className="back-link" href="/admin/promotions">
        ← {PROMO_ADMIN.title}
      </Link>
      <div className="page-head">
        <h1>{promotion.name}</h1>
      </div>
      <PromotionDetail promotion={promotion} />
    </main>
  );
}
