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

  it('l’international (simple minimum, selon le poids) s’écrit « environ … », l’intérieur du pays (tarif fixe) reste un montant exact', () => {
    expect(DELIVERY_FEE_IS_MINIMUM.INTERNATIONAL).toBe(true);
    expect(DELIVERY_FEE_IS_MINIMUM.INTERIOR).toBe(false);
    expect(source).toContain('DELIVERY_FEE_IS_MINIMUM[zone] ? <>{DELIVERY_FEE_APPROX} <Price amount={deliveryFeeFor(zone)} /></> : <Price amount={deliveryFeeFor(zone)} />');
  });

  it('Abidjan garde sa fourchette « de X à Y » (une fourchette dit déjà que le prix n’est pas fixé : pas de « environ » en plus)', () => {
    const range = deliveryFeeRange('ABIDJAN');
    expect(range).toEqual({ min: 1000, max: 2500 });
    expect(source).toContain('feeRange ? <>de <Price amount={feeRange.min} /> à <Price amount={feeRange.max} /></>');
  });
});

describe('chiffres clés sur téléphone : tout est centré', () => {
  const css = read('src/styles/stage.css');
  const mobile = css.slice(css.indexOf('@media (max-width: 899.98px)'));
  const mobileBlock = mobile.slice(0, mobile.indexOf('\n}\n') + 3);

  it('sous 900 px (une seule colonne), chaque chiffre, l’anneau, le globe, le tarif et leur légende sont centrés', () => {
    expect(css).toContain('@media (max-width: 899.98px)');
    expect(mobileBlock).toMatch(/\.trust-body \{ justify-items: center; text-align: center; \}/);
    expect(mobileBlock).toMatch(/\.trust \.trust-label \{ margin-inline: auto; \}/);
  });

  it('le centrage ne touche pas l’ordinateur : la colonne de droite y reste alignée à gauche (≥ 900 px)', () => {
    // La règle de base reste à gauche ; le centrage n'est que dans la requête « moins de 900 px ».
    const base = css.slice(css.indexOf('.trust-body {'));
    expect(base.slice(0, base.indexOf('}'))).toContain('justify-items: start');
    expect(css.indexOf('@media (max-width: 899.98px)')).toBeGreaterThan(css.indexOf('.trust-body {'));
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
