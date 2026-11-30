import type { Prisma } from '@prisma/client';
import { affectedSlugs, bundleComponentSlugs, bundleStock } from '@/lib/shop/stock';
import { prisma } from '@/server/db';
import { revalidateCatalog } from '@/server/services/catalog-cache';

// Lectures de stock pour les OFFRES (duos, gamme complète) : elles n'ont pas de stock à elles, leur disponibilité est celle du soin le
// plus bas qu'elles réunissent. Fonctionne avec `prisma` comme avec une transaction (`tx`).
type StockDb = Pick<Prisma.TransactionClient, 'product'>;

export interface ComponentRow {
  id: string;
  slug: string;
  name: string;
  stock: number | null;
}

/** Les soins (par identifiant du catalogue) lus en base : id et stock. Un soin absent de la base n'apparaît pas. */
export async function loadComponents(db: StockDb, slugs: Iterable<string>): Promise<Map<string, ComponentRow>> {
  const wanted = [...new Set(slugs)];
  if (wanted.length === 0) return new Map();
  const rows = await db.product.findMany({ where: { slug: { in: wanted } }, select: { id: true, slug: true, name: true, stock: true } });
  return new Map(rows.map((row) => [row.slug, row]));
}

/** Les mêmes lignes, avec le stock d'une offre remplacé par celui calculé à partir de ses soins. Une seule lecture en plus, et seulement s'il y a une offre. */
export async function withBundleStock<T extends { slug: string; stock: number | null }>(db: StockDb, rows: T[]): Promise<T[]> {
  const needed = new Set<string>();
  for (const row of rows) for (const slug of bundleComponentSlugs(row.slug) ?? []) needed.add(slug);
  if (needed.size === 0) return rows;
  const components = await loadComponents(db, needed);
  return rows.map((row) => {
    const slugs = bundleComponentSlugs(row.slug);
    if (!slugs) return row;
    return { ...row, stock: bundleStock(slugs.map((slug) => components.get(slug)?.stock ?? null)) };
  });
}

/**
 * Rafraîchit les pages publiques concernées quand un stock change (commande, annulation, modification dans l'admin) : les produits touchés,
 * les soins des offres commandées et les offres qui contiennent un soin touché. Ne lève jamais : un échec ici ne doit pas faire échouer une
 * commande (la page se rafraîchit alors à l'heure, `revalidate = 3600`).
 */
export function refreshStockPages(slugs: readonly string[]): void {
  try {
    revalidateCatalog({ products: affectedSlugs(slugs) });
  } catch {
    /* hors requête Next (tests, scripts) : rien à rafraîchir */
  }
}

/** Idem à partir d'identifiants de produits (une commande ou une annulation ne connaît que ceux-là). */
export async function refreshStockPagesById(productIds: readonly string[]): Promise<void> {
  try {
    if (productIds.length === 0) return;
    const rows = await prisma.product.findMany({ where: { id: { in: [...new Set(productIds)] } }, select: { slug: true } });
    refreshStockPages(rows.map((row) => row.slug));
  } catch {
    /* le rafraîchissement est un confort : jamais bloquant */
  }
}
