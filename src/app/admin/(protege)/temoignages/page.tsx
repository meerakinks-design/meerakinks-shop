import type { Metadata } from 'next';
import { TestimonialsManager } from '@/components/admin/TestimonialsManager';
import { requireAdminPage } from '@/server/auth/guards';
import { listTestimonials } from '@/server/services/testimonials.service';

export const metadata: Metadata = { title: 'Témoignages' };
export const dynamic = 'force-dynamic';

export default async function TestimonialsPage() {
  await requireAdminPage();
  const items = await listTestimonials();

  return (
    <main>
      <div className="page-head">
        <h1>Témoignages</h1>
      </div>
      <TestimonialsManager items={items.map((item) => ({ id: item.id, url: item.imageUrl, alt: item.alt, isPublished: item.isPublished }))} />
    </main>
  );
}
