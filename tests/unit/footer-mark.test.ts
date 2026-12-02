import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ARRIVAL_SCALE, MIN_OPACITY, TRAVEL_SHARE, markPose, poseOpacity, poseTransform, smoothStep, travelProgress, type MarkGeometry } from '@/lib/shop/footer-mark';

const read = (file: string) => readFileSync(path.join(__dirname, '..', '..', file), 'utf8');

// Logo de 1000 × 120 px à l'état naturel ; il part en haut à gauche (petit) et arrive centré dans un emplacement de 900 × 110 px, 1600 px plus bas.
const geometry: MarkGeometry = {
  startScale: 0.25,
  finalScale: 0.9,
  width: 1000,
  height: 120,
  from: { x: 24, y: 80 },
  to: { x: 100, y: 1680, width: 900, height: 110 },
};

describe('trajet du logo du pied de page', () => {
  it('l’avancement suit le défilement : 0 avant, 1 à la fin, proportionnel entre les deux', () => {
    expect(travelProgress(0, 1000, 3000)).toBe(0);
    expect(travelProgress(2000, 1000, 3000)).toBe(0.5);
    expect(travelProgress(5000, 1000, 3000)).toBe(1);
    expect(travelProgress(100, 500, 500)).toBe(0); // page trop courte : pas de trajet à faire avant la fin
    expect(travelProgress(600, 500, 500)).toBe(1);
  });

  it('au début, le logo est à sa place d’origine et petit ; en haut de la page rien ne bouge', () => {
    expect(markPose(0, geometry)).toEqual({ x: 24, y: 80, scale: 0.25, opacity: 1 });
    expect(markPose(-3, geometry)).toEqual(markPose(0, geometry));
  });

  it('il descend et grandit sans jamais reculer pendant le déplacement', () => {
    let previous = markPose(0, geometry);
    for (let p = 0.05; p <= TRAVEL_SHARE; p += 0.05) {
      const pose = markPose(p, geometry);
      expect(pose.y).toBeGreaterThanOrEqual(previous.y);
      expect(pose.scale).toBeGreaterThanOrEqual(previous.scale);
      previous = pose;
    }
  });

  it('il arrive sous les textes et le mini-jeu à 90 % de sa taille, centré dans son emplacement', () => {
    const pose = markPose(TRAVEL_SHARE, geometry);
    expect(pose.scale).toBeCloseTo(geometry.finalScale * ARRIVAL_SCALE, 5);
    expect(pose.x + (geometry.width * pose.scale) / 2).toBeCloseTo(geometry.to.x + geometry.to.width / 2, 3);
    expect(pose.y + (geometry.height * pose.scale) / 2).toBeCloseTo(geometry.to.y + geometry.to.height / 2, 3);
  });

  it('puis il grossit un peu à la fin du défilement, toujours centré', () => {
    const end = markPose(1, geometry);
    expect(end.scale).toBeCloseTo(geometry.finalScale, 5);
    expect(end.scale).toBeGreaterThan(markPose(TRAVEL_SHARE, geometry).scale);
    expect(end.x + (geometry.width * end.scale) / 2).toBeCloseTo(geometry.to.x + geometry.to.width / 2, 3);
    expect(end.x).toBeGreaterThanOrEqual(geometry.to.x); // reste dans son emplacement : jamais coupé par le pied de page
    expect(end.x + geometry.width * end.scale).toBeLessThanOrEqual(geometry.to.x + geometry.to.width);
  });

  it('en remontant, il reprend exactement sa place (la pose ne dépend que de l’avancement)', () => {
    for (const p of [0.2, 0.5, 0.9]) expect(markPose(p, geometry)).toEqual(markPose(p, geometry));
    expect(markPose(0, geometry)).toEqual({ x: 24, y: 80, scale: 0.25, opacity: 1 });
  });

  it('le lissage rattrape la cible en douceur puis s’arrête sur elle', () => {
    let value = 0;
    let steps = 0;
    while (value !== 1 && steps < 500) {
      const next = smoothStep(value, 1);
      expect(next).toBeGreaterThan(value);
      expect(next).toBeLessThanOrEqual(1);
      value = next;
      steps += 1;
    }
    expect(value).toBe(1);
    expect(steps).toBeGreaterThan(10);
  });

  it('la transformation CSS', () => {
    expect(poseTransform({ x: 10.123, y: 20, scale: 0.5, opacity: 1 })).toBe('translate3d(10.12px, 20.00px, 0) scale(0.5000)');
    expect(poseOpacity({ x: 0, y: 0, scale: 1, opacity: 0.30004 })).toBe('0.300');
  });
});

describe('pied de page : logo qui défile', () => {
  it('le composant respecte « moins d’animations » et ne bloque ni le défilement ni les clics', () => {
    const source = read('src/components/shop/FooterMark.tsx');
    expect(source).toContain('prefers-reduced-motion: reduce');
    expect(source).toContain("{ passive: true }");
    expect(source).not.toMatch(/preventDefault|overflow\s*=/);
    expect(read('src/styles/ui.css')).toMatch(/\.footer-mark \{[^}]*pointer-events: none/);
  });

  it('le logo s’estompe à mi-descente (il passe derrière les textes) et redevient plein à l’arrivée', () => {
    expect(markPose(0, geometry).opacity).toBe(1);
    const middle = markPose(TRAVEL_SHARE / 2, geometry).opacity;
    expect(middle).toBeCloseTo(MIN_OPACITY, 5);
    expect(middle).toBeLessThan(1);
    expect(markPose(TRAVEL_SHARE, geometry).opacity).toBe(1);
    expect(markPose(1, geometry).opacity).toBe(1);
    for (const p of [0.1, 0.3, 0.5, 0.7]) expect(markPose(p, geometry).opacity).toBeGreaterThanOrEqual(MIN_OPACITY);
  });

  it('le logo est l’image du logo beige de public/brand, rendue à l’arrivée, avec un repli sur le fichier du site', () => {
    const source = read('src/components/shop/FooterMark.tsx');
    expect(source).toContain('BRAND_LOGO_BEIGE_SRC');
    expect(source).toContain('<img');
    expect(read('src/components/shop/Footer.tsx')).toContain('<FooterMark src={cld(BRAND_LOGO_BEIGE_SRC');
    expect(read('src/lib/constants/brand.ts')).toContain("'/brand/logo-meera-kinks-beige.png'");
    expect(() => readFileSync(path.join(__dirname, '..', '..', 'public/brand/logo-meera-kinks-beige.png'))).not.toThrow();
    expect(() => readFileSync(path.join(__dirname, '..', '..', 'public/brand/akatech-studio-logo.webp'))).not.toThrow();
  });

  it('il part du pied de page et reste visible : ses coordonnées se comptent depuis son bloc contenant, qui n’est plus .footer-bottom', () => {
    const css = read('src/styles/ui.css');
    // Non-régression : avec `position: relative` sur .footer-bottom, le logo se décalait de la hauteur du haut du pied de page, sortait du cadre (overflow: hidden) et devenait invisible.
    expect(css).not.toMatch(/\.footer-bottom \{[^}]*position:/);
    expect(read('src/components/shop/FooterMark.tsx')).toContain('mark.offsetParent');
    expect(css).toMatch(/\.site-footer\[data-travel='on'\] \.footer-mark \{[^}]*position: absolute[^}]*z-index: 0/);
  });

  it('il voyage à l’arrière-plan : le haut du pied de page et le jeu (z-index 1) passent devant, le crédit aussi', () => {
    const css = read('src/styles/ui.css');
    expect(css).toMatch(/\.footer-top, \.footer-game \{ position: relative; z-index: 1; \}/);
    expect(css).toMatch(/\.footer-credit-row \{ position: relative;/);
  });

  it('il suit Lenis : lissage propre seulement quand Lenis ne lisse pas déjà le défilement', () => {
    const source = read('src/components/shop/FooterMark.tsx');
    expect(source).toContain('getSmoothScroller()');
  });
});

describe('défilement doux (Lenis)', () => {
  const source = read('src/components/shop/SmoothScroll.tsx');

  it('Lenis est une dépendance du projet et il est monté dans la vitrine', () => {
    expect(JSON.parse(read('package.json')).dependencies.lenis).toMatch(/^\^?1\./);
    expect(read('src/app/(boutique)/layout.tsx')).toContain('<SmoothScroll />');
  });

  it('il respecte « moins d’animations », laisse tranquilles les modals et l’écran d’introduction', () => {
    expect(source).toContain('prefers-reduced-motion: reduce');
    expect(source).toContain("node.tagName === 'DIALOG'");
    expect(source).toContain('allowNestedScroll: true');
    expect(source).toContain('is-intro');
    expect(source).toContain('lenis.destroy()');
  });

  it('il n’intercepte pas les ancres (#panier, #menu… sont des modals) : le bouton Retour et les liens gardent leur comportement', () => {
    expect(source).not.toContain('anchors');
  });
});

describe('barre de défilement de la page', () => {
  const css = read('src/styles/globals.css');
  it('piste marron, curseur beige (le fond des pages)', () => {
    expect(css).toMatch(/html::-webkit-scrollbar-track \{ background: var\(--color-brown\); \}/);
    expect(css).toMatch(/html::-webkit-scrollbar-thumb \{[^}]*background: var\(--color-beige\)/);
    expect(css).toContain('scrollbar-color: var(--color-beige) var(--color-brown)'); // Firefox
  });
});

