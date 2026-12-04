import type { Metadata } from 'next';
import Link from 'next/link';
import { PromotionForm } from '@/components/admin/PromotionForm';
import { PROMO_ADMIN } from '@/content/promotions';
import { defaultPromotionEnd } from '@/lib/promotion-dates';
import { requireAdminPage } from '@/server/auth/guards';
import { countSubscribers } from '@/server/services/newsletter.service';
import { listPreviewProducts, listPromotableCategories } from '@/server/services/promotions.service';

export const metadata: Metadata = { title: PROMO_ADMIN.newTitle };
export const dynamic = 'force-dynamic';

export default async function NewPromotionPage() {
  await requireAdminPage();
  const [categories, products, subscribers] = await Promise.all([listPromotableCategories(), listPreviewProducts(), countSubscribers()]);

  return (
    <main>
      <Link className="back-link" href="/admin/promotions">
        ← {PROMO_ADMIN.title}
      </Link>
      <div className="page-head">
        <h1>{PROMO_ADMIN.newTitle}</h1>
      </div>
      <PromotionForm categories={categories} products={products} defaultEnd={defaultPromotionEnd(new Date()).toISOString()} activeSubscribers={subscribers.ACTIVE} />
    </main>
  );
}
