import { readFileSync } from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DELIVERY_FEE_APPROX, DELIVERY_FEE_IS_MINIMUM, DELIVERY_FEE_MIN, deliveryFeeRange } from '@/content/livraison';

vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode } & Record<string, unknown>) => (
    <a href={href} {...(rest as object)}>
      {children}
    </a>
  ),
}));

const { Trust } = await import('@/components/shop/LandingSections');
const read = (file: string) => readFileSync(path.join(process.cwd(), file), 'utf8');
const plain = (html: string) => html.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();

// 7 déc. 2026 : chiffres clés centrés sur téléphone (50+, anneau 99 %, globe, tarif) et « environ » devant le tarif de livraison estimé.
describe('chiffres clés : « environ » devant le tarif de livraison', () => {
  const html = renderToStaticMarkup(<Trust />);
  const text = plain(html).replace(/[  ]/g, ' ');

  it('le mot vient d’une seule constante, « environ »', () => {
    expect(DELIVERY_FEE_APPROX).toBe('environ');
  });

  it('le tarif s’affiche « environ 1 000 FCFA » (le montant vient toujours de la table des frais)', () => {
    expect(DELIVERY_FEE_MIN).toBe(1000);
    expect(text).toMatch(/environ 1 000 FCFA/);
    expect(html).toMatch(/<p class="trust-figure trust-figure-price"><span class="trust-approx">environ <\/span><span aria-hidden="true">/);
  });

  it('le lecteur d’écran lit « environ » puis le tarif final (rien n’est masqué), et seul ce tarif porte « environ »', () => {
    expect(html.match(/trust-approx/g)).toHaveLength(1);
    expect(html).not.toMatch(/<span class="trust-approx"[^>]*aria-hidden/);
    expect(text).toContain('50+');
    expect(text).not.toMatch(/environ 50|environ 99/);
  });

  it('le tarif défile toujours de 0 jusqu’à la valeur finale, « environ » compris dans la même ligne', () => {
    const source = read('src/components/shop/TrustStats.tsx');
    expect(source).toContain('approx: string');
    expect(source.indexOf('trust-approx')).toBeLessThan(source.indexOf('format(countAt(amount, t))'));
    expect(read('src/components/shop/LandingSections.tsx')).toContain('approx: DELIVERY_FEE_APPROX');
  });

  it('« environ » reste petit, sur la même ligne que le montant', () => {
    const css = read('src/styles/stage.css');
    const start = css.indexOf('.trust .trust-approx {');
    expect(start).toBeGreaterThan(-1);
    const block = css.slice(start, css.indexOf('}', start));
    expect(block).toMatch(/font-size:\s*0\.3em/);
    expect(css).toMatch(/\.trust \.trust-figure\.trust-figure-price \{[^}]*white-space: nowrap/);
  });
});

describe('panier : frais de livraison estimés', () => {
  const source = read('src/components/shop/CartModal.tsx');

  it('l’intérieur du pays (tarif fixe) reste un montant exact ; un tarif réduit à un simple minimum s’écrirait « environ … »', () => {
    expect(DELIVERY_FEE_IS_MINIMUM.INTERNATIONAL).toBe(true);
    expect(DELIVERY_FEE_IS_MINIMUM.INTERIOR).toBe(false);
    expect(source).toContain('DELIVERY_FEE_IS_MINIMUM[zone] ? <>{DELIVERY_FEE_APPROX} <Price amount={deliveryFeeFor(zone)} /></> : <Price amount={deliveryFeeFor(zone)} />');
  });

  it('Abidjan garde sa fourchette « de X à Y » (une fourchette dit déjà que le prix n’est pas fixé : pas de « environ » en plus)', () => {
    const range = deliveryFeeRange('ABIDJAN');
    expect(range).toEqual({ min: 1000, max: 2500 });
    expect(source).toContain('<>de <Price amount={feeRange.min} /> à <Price amount={feeRange.max} /></>');
  });

  it('l’international annonce la fourchette INDICATIVE du poids du colis (« de X à Y », « à partir de » au-delà de 1 kg), jamais un montant', () => {
    expect(source).toContain("zone === 'INTERNATIONAL' ? internationalFeeBounds(quoteIsCurrent ? quote?.parcelWeightGrams : null)");
    expect(source).toContain('feeRange.max === null ? <>{DELIVERY_FEE_FROM} <Price amount={feeRange.min} /></>');
  });
});

// 8 déc. 2026 : le centrage vaut aussi sur ordinateur (chaque bloc est centré dans la colonne de droite).
describe('chiffres clés : tout est centré dans sa colonne, sur téléphone comme sur ordinateur', () => {
  const css = read('src/styles/stage.css');
  const body = css.slice(css.indexOf('.trust-body {'), css.indexOf('}', css.indexOf('.trust-body {')));

  it('la règle de base centre chaque chiffre, l’anneau, le globe et le tarif (justify-items et text-align)', () => {
    expect(body).toContain('justify-items: center');
    expect(body).toContain('text-align: center');
    expect(body).toContain('width: 100%');
  });

  it('la légende est centrée à toutes les largeurs, plus seulement sous 900 px', () => {
    expect(css).toMatch(/\.trust \.trust-label \{ margin-inline: auto; \}/);
    expect(css).not.toMatch(/@media \(max-width: 899\.98px\) \{[^}]*\.trust-body \{ justify-items: center/);
  });

  it('les quatre blocs utilisent bien .trust-body (compteur, anneau, globe, tarif) : le centrage les couvre tous', () => {
    const source = read('src/components/shop/TrustStats.tsx');
    expect(source.match(/className="trust-body"/g)).toHaveLength(4);
  });

  it('le titre et le texte d’introduction restent alignés à gauche', () => {
    expect(css).toMatch(/\.trust \.trust-title \{[^}]*text-align: left/);
    expect(css).toMatch(/\.trust \.trust-text \{[^}]*text-align: left/);
  });
});
