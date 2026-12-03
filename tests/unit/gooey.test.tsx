import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FichePrice } from '@/components/shop/FichePrice';
import { HeaderSearch } from '@/components/shop/HeaderSearch';
import { SHOP_SEARCH_EVENT, cleanShopQuery, parseShopParams, shopSearchHref } from '@/lib/shop/search';
import { SPRING_FRICTION, SPRING_STIFFNESS, isSpringSettled, stepSpring } from '@/lib/shop/spring';

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

describe('ressort du gooey (repris de rabbit-shop)', () => {
  it('même mécanique : la vitesse tire vers la cible puis le frottement l’amortit', () => {
    const next = stepSpring({ value: 0, velocity: 0 }, 1);
    expect(next.velocity).toBeCloseTo(SPRING_STIFFNESS * SPRING_FRICTION, 10);
    expect(next.value).toBeCloseTo(next.velocity, 10);
  });

  it('arrive sur la cible avec un petit rebond, puis s’arrête', () => {
    let state = { value: 0, velocity: 0 };
    let peak = 0;
    let frames = 0;
    while (!isSpringSettled(state, 1) && frames < 600) {
      state = stepSpring(state, 1);
      peak = Math.max(peak, state.value);
      frames += 1;
    }
    expect(frames).toBeLessThan(600);
    expect(peak).toBeGreaterThan(1);
    expect(peak).toBeLessThan(1.3);
  });
});

describe('recherche de l’en-tête', () => {
  it('une loupe (barre fermée, champ caché) à la place du bouton Boutique', () => {
    const html = renderToStaticMarkup(<HeaderSearch />);
    expect(html).toContain('class="hs"');
    expect(html).toContain('data-open="false"');
    expect(html).toContain('aria-label="Rechercher un produit"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('id="goo-search"');
    expect(html).toContain('type="search"');
    expect(html).toContain('role="search"');
    expect(html).toContain('tabindex="-1"');
  });

  it('le texte est nettoyé et borné ; hors landing on y retourne avec la recherche', () => {
    expect(cleanShopQuery('  mousse   kinky  ')).toBe('mousse kinky');
    expect(cleanShopQuery('a'.repeat(200))).toHaveLength(80);
    expect(shopSearchHref('mousse kinky')).toBe('/?q=mousse%20kinky#boutique');
    expect(shopSearchHref('   ')).toBe('/#boutique');
    expect(parseShopParams({ q: 'mousse' }).query).toBe('mousse');
    expect(SHOP_SEARCH_EVENT).toBe('meera:shop-search');
  });

  it('le catalogue écoute la loupe', () => {
    const catalog = read('src/components/shop/ShopCatalog.tsx');
    expect(catalog).toContain('SHOP_SEARCH_EVENT');
    expect(catalog).toContain("window.addEventListener(SHOP_SEARCH_EVENT");
  });
});

describe('fiche produit : le prix est sur les boutons', () => {
  it('sous le titre : une offre garde son ancien prix barré et « Économie » ; le prix réel est sur les boutons', () => {
    expect(renderToStaticMarkup(<FichePrice price={8000} salePrice={null} savingOnly />)).toBe('');
    const offer = renderToStaticMarkup(<FichePrice price={10500} salePrice={10000} savingOnly />);
    expect(offer).toContain('<s ');
    expect(offer).toContain('fiche-saving');
    expect(offer).not.toContain('fiche-price-now');
    expect(read('src/components/shop/ProductFiche.tsx')).toContain('<FichePrice price={product.price} salePrice={product.salePrice} savingOnly />');
  });

  it('le sélecteur de quantité sort du bouton (gooey) au lieu d’être affiché en permanence', () => {
    const purchase = read('src/components/shop/ProductPurchase.tsx');
    expect(purchase).toContain('useSpringVar');
    expect(purchase).toContain('GooFilter');
    expect(purchase).toContain('revealed');
    expect(purchase).not.toContain('purchase-row-label">{PRODUCT_TEXT.quantity');
    const css = read('src/styles/gooey.css');
    expect(css).toContain('.buy-goo-step { flex: none; width: max(0px, calc(var(--p) * var(--step-w)));');
    expect(css).toContain("filter: url(#goo-buy)");
    expect(css).toContain("filter: url(#goo-search)");
    expect(read('src/app/(boutique)/layout.tsx')).toContain("import '@/styles/gooey.css'");
  });

  it('le prix est aussi dans le bouton de la barre collée', () => {
    expect(read('src/components/shop/ProductPurchase.tsx')).toContain('sticky-buy-price');
  });
});
