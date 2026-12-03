import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { HeaderSearch } from '@/components/shop/HeaderSearch';
import { cleanAdminQuery, parseAdminQuery } from '@/lib/admin-search';
import { displayTotal, formatDisplayTotal } from '@/lib/shop/order-admin';

vi.mock('@/server/db', () => ({ prisma: {} }));
const { buildSearchOrderWhere, buildSearchProductWhere } = await import('@/server/services/admin-search.service');

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

describe('recherche du back-office : lecture du texte', () => {
  it('nettoie et borne le texte', () => {
    expect(cleanAdminQuery('  CMD-2026   ')).toBe('CMD-2026');
    expect(cleanAdminQuery('a'.repeat(200))).toHaveLength(80);
    expect(cleanAdminQuery(undefined)).toBe('');
  });

  it('reconnaît un montant (avec ou sans espaces, point, unité) et un bout de numéro', () => {
    expect(parseAdminQuery('12 500')).toMatchObject({ amount: 12500, digits: '12500' });
    expect(parseAdminQuery('12500 FCFA').amount).toBe(12500);
    expect(parseAdminQuery('12.500 F').amount).toBe(12500);
    expect(parseAdminQuery('CMD-2026-0042')).toMatchObject({ amount: null, digits: '20260042' });
    expect(parseAdminQuery('Awa')).toMatchObject({ amount: null, digits: null });
    expect(parseAdminQuery('0700')).toMatchObject({ amount: 700, digits: '0700' });
  });

  it('commandes : référence, client, produit, et montants quand le texte en est un', () => {
    const text = JSON.stringify(buildSearchOrderWhere(parseAdminQuery('Awa')));
    expect(text).toContain('reference');
    expect(text).toContain('productNameSnapshot');
    expect(text).not.toContain('"total"');
    const amount = JSON.stringify(buildSearchOrderWhere(parseAdminQuery('12500')));
    for (const field of ['"total":12500', '"subtotal":12500', '"upfrontAmount":12500', '"lineTotal":12500', '"amount":12500', '"phone"']) expect(amount).toContain(field);
  });

  it('produits : nom, adresse et prix (normal ou promo)', () => {
    expect(JSON.stringify(buildSearchProductWhere(parseAdminQuery('mousse')))).not.toContain('price');
    const priced = JSON.stringify(buildSearchProductWhere(parseAdminQuery('8000')));
    expect(priced).toContain('"price":8000');
    expect(priced).toContain('"salePrice":8000');
  });
});

describe('montant affiché quand le total n’est pas enregistré', () => {
  it('total connu : tel quel ; sinon sous-total + frais de la zone, marqué « estimé »', () => {
    expect(displayTotal({ total: 9000, subtotal: 8000, deliveryFee: 1000, zoneType: 'ABIDJAN' })).toEqual({ amount: 9000, estimated: false });
    expect(displayTotal({ total: null, subtotal: 8000, deliveryFee: null, zoneType: 'ABIDJAN' })).toEqual({ amount: 9000, estimated: true });
    expect(displayTotal({ total: null, subtotal: 8000, deliveryFee: null, zoneType: 'INTERIOR' }).amount).toBe(10500);
    expect(displayTotal({ total: null, subtotal: 8000, deliveryFee: 2000, zoneType: 'INTERIOR' }).amount).toBe(10000);
    expect(formatDisplayTotal({ amount: 9000, estimated: true })).toContain('(estimé)');
  });
});

describe('en-tête du back-office : plus de bouton « Boutique », une loupe gooey', () => {
  it('la loupe admin cherche partout', () => {
    const html = renderToStaticMarkup(<HeaderSearch variant="admin" />);
    expect(html).toContain('id="admin-search-q"');
    expect(html).toContain('aria-label="Rechercher dans le back-office"');
    expect(html).toContain('id="goo-search"');
    expect(html).toContain('data-open="false"');
  });

  it('la coque : loupe à droite, aucun lien « Boutique » dans l’en-tête', () => {
    const shell = read('src/components/admin/AdminShell.tsx');
    expect(shell).toContain('<HeaderSearch variant="admin" />');
    expect(shell).not.toContain('admin-header-shop');
    expect(shell).not.toContain('PUBLIC_ROUTES');
    const css = read('src/styles/admin.css');
    expect(css).not.toContain('admin-header-shop');
    expect(css).toContain('.admin-root .admin-header { background: transparent; pointer-events: none; }');
    expect(read('src/app/admin/(protege)/layout.tsx')).toContain("import '@/styles/gooey.css'");
    expect(read('src/components/shop/HeaderSearch.tsx')).toContain("closest('.header-inner, .admin-header-inner')");
  });
});
