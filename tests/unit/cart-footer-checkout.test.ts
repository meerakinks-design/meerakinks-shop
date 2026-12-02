import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const read = (file: string) => readFileSync(path.join(process.cwd(), file), 'utf8');
const rule = (css: string, selector: string) => css.split('\n').find((line) => line.startsWith(`${selector} {`)) ?? '';

describe('commande en ligne : ouverte par défaut', () => {
  const KEY = 'NEXT_PUBLIC_CHECKOUT_ENABLED';
  const original = process.env[KEY];
  afterEach(() => {
    if (original === undefined) delete process.env[KEY];
    else process.env[KEY] = original;
    vi.resetModules();
  });

  async function checkoutEnabled(value: string | undefined): Promise<boolean> {
    vi.resetModules();
    if (value === undefined) delete process.env[KEY];
    else process.env[KEY] = value;
    return (await import('@/lib/constants/features')).CHECKOUT_ENABLED;
  }

  it('variable absente ou vide : le bouton « Passer commande » est actif (c’était la cause du bouton grisé)', async () => {
    expect(await checkoutEnabled(undefined)).toBe(true);
    expect(await checkoutEnabled('')).toBe(true);
    expect(await checkoutEnabled('1')).toBe(true);
  });

  it('seule la valeur 0 ferme la commande', async () => {
    expect(await checkoutEnabled('0')).toBe(false);
  });
});

describe('panier : tout en teinte claire, bouton orange', () => {
  const css = read('src/styles/shop.css');

  it('la barre du bouton n’a plus de fond marron et le texte d’aide reste lisible sur fond clair', () => {
    const bar = rule(css, '.cart-checkout-bar');
    expect(bar).toContain('background: transparent');
    expect(bar).not.toMatch(/brown/);
    expect(rule(css, '.cart-soon')).not.toContain('--color-beige');
  });

  it('« Passer commande » est un bouton orange (comme les autres boutons principaux)', () => {
    const button = rule(css, '.cart-checkout');
    expect(button).toContain('background: var(--color-primary)');
    expect(button).not.toContain('background: var(--color-bg)');
  });
});

describe('pied de page : logo sans plaque claire', () => {
  it('le logo est posé directement sur le fond marron : ni fond, ni ombre autour de lui', () => {
    const css = read('src/styles/ui.css');
    expect(rule(css, '.footer-logo')).not.toMatch(/background|transform|box-shadow|padding|border-radius/);
    expect(rule(css, '.footer-mark')).not.toMatch(/background|box-shadow|border-radius/);
  });

  it('c’est le logo beige (fichier public/brand), lisible sur le marron, sans couleur de texte à gérer', () => {
    expect(read('src/lib/constants/brand.ts')).toContain('logo-meera-kinks-beige.png');
    expect(rule(read('src/styles/ui.css'), '.footer-mark img')).not.toMatch(/background|box-shadow|border-radius|filter/);
  });
});
