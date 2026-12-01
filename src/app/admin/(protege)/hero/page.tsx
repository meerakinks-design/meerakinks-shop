import type { Metadata } from 'next';
import { HeroManager, type HeroMediaItem } from '@/components/admin/HeroManager';
import { toHeroDay } from '@/lib/shop/hero-media';
import { requireAdminPage } from '@/server/auth/guards';
import { listHeroMedia } from '@/server/services/hero-media.service';

export const metadata: Metadata = { title: 'Héro (accueil)' };
export const dynamic = 'force-dynamic';

export default async function HeroPage() {
  await requireAdminPage();
  const rows = await listHeroMedia();
  const items: HeroMediaItem[] = rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    url: row.url,
    alt: row.alt,
    label: row.label,
    isActive: row.isActive,
    startsOn: toHeroDay(row.startsOn),
    endsOn: toHeroDay(row.endsOn),
    startsOnIso: row.startsOn?.toISOString() ?? null,
    endsOnIso: row.endsOn?.toISOString() ?? null,
  }));
  return (
    <main>
      <div className="page-head">
        <h1>Héro (accueil)</h1>
      </div>
      <HeroManager items={items} />
    </main>
  );
}
