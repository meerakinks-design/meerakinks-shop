import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(path.resolve(__dirname, '../..', file), 'utf8');

describe('loader : toujours affiché, d’abord, avant la page', () => {
  const loader = read('src/components/shop/IntroLoader.tsx');
  const layout = read('src/app/(boutique)/layout.tsx');
  const css = read('src/styles/ui.css');

  it('il se joue à chaque ouverture, sur toutes les pages : plus de « une fois par session » ni de « accueil seulement »', () => {
    expect(loader).not.toContain('sessionStorage');
    expect(loader).not.toContain('INTRO_SEEN_KEY');
    expect(loader).not.toContain("pathname !== '/'");
    expect(read('src/lib/shop/motion.ts')).not.toContain('INTRO_SEEN_KEY');
  });

  it('il est actif dès le rendu du serveur (même rendu serveur et navigateur : pas de décalage d’hydratation)', () => {
    expect(loader).toContain('useState(true)');
    expect(loader).toContain("useState<Phase>('boot')");
  });

  it('dans le layout, il est le tout premier élément et sort avant l’attente des données (layout synchrone + Suspense)', () => {
    expect(layout).toMatch(/export default function ShopLayout\(/); // pas async : rien ne retarde le premier morceau de HTML
    expect(layout).toContain('<Suspense fallback={null}>');
    expect(layout.indexOf('<IntroLoader')).toBeGreaterThan(-1);
    expect(layout.indexOf('<IntroLoader')).toBeLessThan(layout.indexOf('<Suspense fallback={null}>'));
    expect(layout).toMatch(/async function ShopShell\(/);
    // un seul loader dans le fichier
    expect(layout.match(/<IntroLoader/g)).toHaveLength(1);
  });

  it('avant le JavaScript : écran marron seul (ni flacons ni logo) ; filet de sécurité de 15 s ; version calme pour « moins d’animations »', () => {
    expect(css).toContain('.intro-loader:not(.is-playing) .intro-items { visibility: hidden; }');
    expect(css).toContain('.intro-loader { animation: intro-failsafe 0.01s linear 15s forwards; }');
    expect(css).toContain('@keyframes intro-failsafe');
    expect(css).toContain('.intro-loader.is-calm .intro-revealer');
    expect(loader).toContain('prefersReducedMotion()');
    expect(loader).toContain("setPhase('calm')");
  });

  it('il fige la page derrière tant qu’il joue (classe is-intro de <html>, lue par le défilement doux) et la libère à la fin', () => {
    expect(loader).toContain("html.classList.add('is-intro')");
    expect(loader).toContain("html.classList.remove('is-intro')");
  });
});
