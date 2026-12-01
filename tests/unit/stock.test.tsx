import { readFileSync } from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { BRAND_CONTACTS } from '@/content/brand-contacts';
import { CATALOGUE } from '@/content/catalogue';
import { isBundle, isProduct } from '@/lib/shop/catalogue';
import {
  BUNDLE_SLUGS,
  INITIAL_CARE_STOCK,
  RESTOCK_ALERT_AT,
  STOCK_SIGNALS,
  STOCK_SIGNAL_LABELS,
  STOCK_SIGNAL_VALUES,
  affectedSlugs,
  bundleComponentSlugs,
  bundleStock,
  expandStockClaims,
  initialStockFor,
  needsRestock,
  signalFromStock,
  stockLevel,
  stockNotice,
} from '@/lib/shop/stock';
import { planStockRestoration } from '@/lib/shop/order-admin';

vi.mock('@/server/db', () => ({ prisma: {} }));
vi.mock('@/server/services/catalog-cache', () => ({ revalidateCatalog: vi.fn() }));

const { withBundleStock, loadComponents } = await import('@/server/services/stock.service');
const { SoldOutMark, StockNotice } = await import('@/components/shop/StockNotice');

const read = (file: string) => readFileSync(path.join(__dirname, '..', '..', file), 'utf8');
const CARE_SLUGS = CATALOGUE.filter(isProduct).map((entry) => entry.slug);

describe('niveaux de stock affichés au client', () => {
  it('rouge sous 5, vert à partir de 5, épuisé à 0, rien si non suivi', () => {
    expect(stockLevel(null)).toBe('untracked');
    expect(stockLevel(0)).toBe('out');
    expect(stockLevel(1)).toBe('low');
    expect(stockLevel(4)).toBe('low');
    expect(stockLevel(5)).toBe('high');
    expect(stockLevel(30)).toBe('high');
  });

  it('les mots, sans aucune quantité', () => {
    expect(stockNotice(null)).toBeNull();
    expect(stockNotice(0)).toEqual({ level: 'out', label: 'Produit épuisé' });
    expect(stockNotice(1)).toEqual({ level: 'low', label: 'Presque épuisé' });
    expect(stockNotice(4)).toEqual({ level: 'low', label: 'Presque épuisé' });
    expect(stockNotice(8)).toEqual({ level: 'high', label: 'Disponible' });
    expect(stockNotice(30)).toEqual({ level: 'high', label: 'Disponible' });
  });

  it('la pastille rend le mot et le niveau (couleur), jamais le nombre ; rien si le stock n’est pas suivi', () => {
    const html = renderToStaticMarkup(<StockNotice stock={12} />);
    expect(html).toContain('data-level="high"');
    expect(html).toContain('Disponible');
    expect(html).not.toMatch(/12|disponibles|stock-count/);
    expect(renderToStaticMarkup(<StockNotice stock={null} />)).toBe('');
    expect(renderToStaticMarkup(<StockNotice stock={0} />)).toContain('Produit épuisé');
    expect(renderToStaticMarkup(<StockNotice stock={3} />)).not.toMatch(/\b3\b/);
    expect(renderToStaticMarkup(<SoldOutMark />)).toContain('Produit épuisé');
  });

  it('le CSS : rouge, vert, filigrane rouge, photo en noir et blanc, plus de compteur', () => {
    const css = read('src/styles/shop.css');
    expect(css).toMatch(/\.stock-notice\[data-level='low'\]/);
    expect(css).toMatch(/\.stock-notice\[data-level='high'\][^}]*#2e7d32/);
    expect(css).not.toContain('stock-count');
    expect(css).toMatch(/\.is-sold-out img[^{]*\{ filter: grayscale\(1\)/);
    expect(css).toMatch(/\.sold-out-mark \{[^}]*rgb\(198 40 40/);
    expect(read('src/styles/showcase.css')).toContain('.showcase-add-btn.is-disabled');
  });
});

describe('signalement du stock par la vendeuse (admin)', () => {
  it('trois états : disponible (30), presque épuisé (4, sous 5), épuisé (0)', () => {
    expect(STOCK_SIGNALS).toEqual(['AVAILABLE', 'LOW', 'OUT']);
    expect(STOCK_SIGNAL_VALUES).toEqual({ AVAILABLE: 30, LOW: 4, OUT: 0 });
    expect(STOCK_SIGNAL_LABELS).toEqual({ AVAILABLE: 'Disponible', LOW: 'Presque épuisé', OUT: 'Épuisé' });
  });

  it('chaque signalement donne le niveau que le client voit, et on retrouve l’état depuis le stock', () => {
    expect(stockLevel(STOCK_SIGNAL_VALUES.AVAILABLE)).toBe('high');
    expect(stockLevel(STOCK_SIGNAL_VALUES.LOW)).toBe('low');
    expect(stockLevel(STOCK_SIGNAL_VALUES.OUT)).toBe('out');
    expect(signalFromStock(null)).toBeNull();
    expect(signalFromStock(0)).toBe('OUT');
    expect(signalFromStock(3)).toBe('LOW');
    expect(signalFromStock(5)).toBe('AVAILABLE');
    for (const signal of STOCK_SIGNALS) expect(signalFromStock(STOCK_SIGNAL_VALUES[signal])).toBe(signal);
  });

  it('la route, le service et l’écran existent : trois boutons par soin, rien sur les offres', () => {
    const route = read('src/app/api/v1/admin/products/[id]/stock/route.ts');
    expect(route).toContain('requireAdminApi');
    expect(route).toContain('assertSameOrigin');
    expect(route).toContain('setProductStockSignal');
    const service = read('src/server/services/products.service.ts');
    expect(service).toContain('BUNDLE_SLUGS.includes(product.slug)');
    expect(service).toContain('refreshStockPages');
    const page = read('src/app/admin/(protege)/produits/page.tsx');
    expect(page).toContain('<StockSignal');
    expect(page).toContain('suit celui de ses soins');
    const widget = read('src/components/admin/StockSignal.tsx');
    expect(widget).toContain('aria-pressed');
    expect(widget).toContain('role={message.kind');
  });
});

describe('alerte de la vendeuse', () => {
  it('à recharger à 2 ou moins (épuisé compris), jamais si le stock n’est pas suivi', () => {
    expect(RESTOCK_ALERT_AT).toBe(2);
    expect(needsRestock(null)).toBe(false);
    expect(needsRestock(3)).toBe(false);
    expect(needsRestock(2)).toBe(true);
    expect(needsRestock(0)).toBe(true);
  });
});

describe('stock de départ', () => {
  it('30 par soin vendu à l’unité, rien (calculé) pour les duos et la gamme complète', () => {
    expect(INITIAL_CARE_STOCK).toBe(30);
    expect(CARE_SLUGS).toHaveLength(6);
    for (const slug of CARE_SLUGS) expect(initialStockFor(slug)).toBe(30);
    for (const slug of BUNDLE_SLUGS) expect(initialStockFor(slug)).toBeNull();
    expect(initialStockFor('produit-ajoute-a-la-main')).toBeNull();
  });

  it('la migration met 30 sur les six soins (sans écraser un stock déjà saisi) et le Facebook de la marque', () => {
    const sql = read('prisma/migrations/20261130000000_facebook_and_care_stock/migration.sql');
    for (const slug of CARE_SLUGS) expect(sql).toContain(`'${slug}'`);
    for (const slug of BUNDLE_SLUGS) expect(sql).not.toContain(`'${slug}'`);
    expect(sql).toContain('"stock" = 30');
    expect(sql).toContain('"stock" IS NULL');
    expect(sql).toContain(BRAND_CONTACTS.facebookUrl);
  });

  it('le lien Facebook de la marque est celui de la cliente, dans le seed', () => {
    expect(BRAND_CONTACTS.facebookUrl).toBe('https://www.facebook.com/profile.php?id=61573797842925');
    expect(read('prisma/seed.ts')).toContain('BRAND_CONTACTS.facebookUrl');
  });
});

describe('duos et gamme complète : le stock vient des soins', () => {
  it('un duo réunit deux soins, la gamme complète les six', () => {
    expect(bundleComponentSlugs('duo-jaune')).toEqual(['mousse-kinky', 'elixir-wunter']);
    expect(bundleComponentSlugs('gamme-kinks-complete')).toHaveLength(6);
    expect(bundleComponentSlugs('slik')).toBeNull();
    expect(bundleComponentSlugs('inconnu')).toBeNull();
  });

  it('disponibilité = soin le plus bas ; un soin non suivi ne limite rien ; tous non suivis = non suivi', () => {
    expect(bundleStock([3, 7])).toBe(3);
    expect(bundleStock([null, 7])).toBe(7);
    expect(bundleStock([0, 12])).toBe(0);
    expect(bundleStock([null, null])).toBeNull();
  });

  it('une commande de duo consomme un exemplaire de chaque soin ; la même expansion sert à remettre le stock à l’annulation', () => {
    const idBySlug = new Map([
      ['mousse-kinky', 'p_mousse'],
      ['elixir-wunter', 'p_elixir'],
    ]);
    const lines = expandStockClaims(
      [
        { productId: 'p_duo', variantId: null, slug: 'duo-jaune', quantity: 2 },
        { productId: 'p_mousse', variantId: null, slug: 'mousse-kinky', quantity: 1 },
        { productId: 'p_x', variantId: 'v_x', slug: null, quantity: 3 },
      ],
      idBySlug,
    );
    expect(planStockRestoration(lines)).toEqual([
      { target: 'product', id: 'p_elixir', quantity: 2 },
      { target: 'product', id: 'p_mousse', quantity: 3 },
      { target: 'variant', id: 'v_x', quantity: 3 },
    ]);
  });

  it('la gamme complète retire un exemplaire des six soins', () => {
    const idBySlug = new Map(CARE_SLUGS.map((slug) => [slug, `id_${slug}`]));
    const steps = planStockRestoration(expandStockClaims([{ productId: 'p_gamme', variantId: null, slug: 'gamme-kinks-complete', quantity: 1 }], idBySlug));
    expect(steps).toHaveLength(6);
    expect(steps.every((step) => step.quantity === 1)).toBe(true);
  });

  it('pages à rafraîchir : le soin et tous les duos / la gamme qui le contiennent', () => {
    expect(new Set(affectedSlugs(['mousse-kinky']))).toEqual(new Set(['mousse-kinky', 'duo-jaune', 'gamme-kinks-complete']));
    expect(new Set(affectedSlugs(['duo-orange']))).toEqual(new Set(['duo-orange', 'slik', 'brume', 'gamme-kinks-complete']));
    expect(affectedSlugs(['produit-libre'])).toEqual(['produit-libre']);
    expect(CATALOGUE.filter(isBundle).length).toBe(BUNDLE_SLUGS.length);
  });

  it('withBundleStock remplace le stock d’une offre par celui de ses soins et laisse les autres lignes telles quelles', async () => {
    const findMany = vi.fn(async () => [
      { id: 'p1', slug: 'mousse-kinky', name: 'Mousse', stock: 4 },
      { id: 'p2', slug: 'elixir-wunter', name: 'Élixir', stock: 9 },
    ]);
    const db = { product: { findMany } } as never;
    const rows = await withBundleStock(db, [
      { slug: 'duo-jaune', stock: null },
      { slug: 'slik', stock: 12 },
    ]);
    expect(rows).toEqual([
      { slug: 'duo-jaune', stock: 4 },
      { slug: 'slik', stock: 12 },
    ]);
    expect(findMany).toHaveBeenCalledTimes(1);

    // Aucune offre : aucune lecture de plus.
    findMany.mockClear();
    await withBundleStock(db, [{ slug: 'slik', stock: 3 }]);
    expect(findMany).not.toHaveBeenCalled();
    expect((await loadComponents(db, [])).size).toBe(0);
  });
});

describe('admin : prise en charge et alerte', () => {
  it('le bouton de confirmation dit « commande prise en charge »', () => {
    expect(read('src/lib/shop/order-admin.ts')).toContain("CONFIRMED: 'Confirmer : commande prise en charge'");
  });
  it('le tableau de bord affiche « Stock à recharger » ; la liste des produits porte « À recharger »', () => {
    expect(read('src/app/admin/(protege)/page.tsx')).toContain('Stock à recharger');
    expect(read('src/app/admin/(protege)/produits/page.tsx')).toContain('À recharger');
  });
});
