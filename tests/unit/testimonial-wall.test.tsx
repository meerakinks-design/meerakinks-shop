import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ClientFeedbackWall } from '@/components/shop/ClientFeedback';
import { Testimonials } from '@/components/shop/LandingSections';
import { CLIENT_FEEDBACK } from '@/content/retours';
import { sortFeedback } from '@/lib/shop/feedback';
import { AUTOPLAY_INTERVAL_MS } from '@/lib/shop/slider';
import { WALL_COLUMNS, WALL_MIN_EXTRA_SHARE, buildWallItems, distributeColumns, estimateItemHeight, wallExtra, wallProgress } from '@/lib/shop/testimonial-wall';

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');
const shots = [1, 2, 3, 4].map((n) => ({ id: `t${n}`, url: `https://res.cloudinary.com/demo/image/upload/v1/boutique/testimonials/c${n}.png`, alt: `Capture ${n}` }));

describe('mur de témoignages épinglé : contenu et répartition', () => {
  it('retours écrits d’abord (du plus récent au plus ancien), puis les captures dans l’ordre du back-office', () => {
    const items = buildWallItems(sortFeedback(CLIENT_FEEDBACK), shots);
    expect(items).toHaveLength(CLIENT_FEEDBACK.length + shots.length);
    expect(items.slice(0, CLIENT_FEEDBACK.length).every((item) => item.kind === 'voice')).toBe(true);
    expect(items.slice(CLIENT_FEEDBACK.length).map((item) => (item.kind === 'shot' ? item.shot.id : ''))).toEqual(['t1', 't2', 't3', 't4']);
    expect(new Set(items.map((item) => item.key)).size).toBe(items.length);
  });

  it('une future capture publiée s’ajoute à la suite, sans rien changer d’autre', () => {
    const before = buildWallItems(sortFeedback(CLIENT_FEEDBACK), shots);
    const after = buildWallItems(sortFeedback(CLIENT_FEEDBACK), [...shots, { id: 't5', url: shots[0]!.url, alt: 'Capture 5' }]);
    expect(after.slice(0, before.length)).toEqual(before);
    expect(after).toHaveLength(before.length + 1);
  });

  it('trois colonnes : aucun élément perdu ni dupliqué, ordre conservé dans chaque colonne, hauteurs proches', () => {
    const items = buildWallItems(sortFeedback(CLIENT_FEEDBACK), shots);
    const columns = distributeColumns(items);
    expect(columns).toHaveLength(WALL_COLUMNS);
    expect(columns.flat().map((item) => item.key).sort()).toEqual(items.map((item) => item.key).sort());
    for (const column of columns) {
      const order = column.map((item) => items.indexOf(item));
      expect([...order].sort((a, b) => a - b)).toEqual(order);
    }
    const heights = columns.map((column) => column.reduce((sum, item) => sum + estimateItemHeight(item) + 1, 0));
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(30);
  });

  it('une seule colonne ou aucune donnée : pas d’erreur', () => {
    expect(distributeColumns([], 3)).toEqual([[], [], []]);
    expect(distributeColumns(buildWallItems([], shots), 1)[0]).toHaveLength(shots.length);
    expect(distributeColumns(buildWallItems([], shots), 0)).toHaveLength(1);
  });
});

describe('mur épinglé : épinglage et progression', () => {
  it('la progression va de 0 à 1 et ne dépasse jamais ces bornes', () => {
    expect(wallProgress(-300, 1000)).toBe(0);
    expect(wallProgress(0, 1000)).toBe(0);
    expect(wallProgress(250, 1000)).toBe(0.25);
    expect(wallProgress(1000, 1000)).toBe(1);
    expect(wallProgress(5000, 1000)).toBe(1);
    expect(wallProgress(10, 0)).toBe(1);
  });

  it('le mur reste épinglé le temps de la plus longue colonne, au moins 60 % de l’écran', () => {
    expect(wallExtra([1358, 1550, 1606], 860)).toBe(1606);
    expect(wallExtra([0, 0, 0], 1000)).toBe(1000 * WALL_MIN_EXTRA_SHARE);
    expect(wallExtra([], 800)).toBe(480);
  });
});

describe('section Témoignages : version à plat inchangée (téléphone, animations réduites, avant l’affichage)', () => {
  const html = renderToStaticMarkup(<Testimonials items={shots} />);

  it('le HTML du serveur garde les retours écrits, puis les captures ; le mur épinglé n’y est pas (aucun texte en double)', () => {
    expect(html).toContain('id="temoignages"');
    expect(html).toContain('class="voices"');
    expect(html).toContain('testi-subtitle');
    expect(html).toContain('class="testi-track"');
    expect(html).not.toContain('tpin');
    expect(html.match(/Mon Élixir pousse même est fini/g)).toHaveLength(1);
    expect(html.indexOf('class="voices"')).toBeLessThan(html.indexOf('testi-subtitle'));
  });

  it('les retours écrits sont dans une zone qui avance seule sur téléphone', () => {
    const wall = renderToStaticMarkup(<ClientFeedbackWall items={CLIENT_FEEDBACK} label="Retours" />);
    expect(wall).toContain('role="region"');
    expect(wall).toContain('tabindex="0"');
    expect(wall).toContain('voices-list');
    expect(read('src/components/shop/VoicesRegion.tsx')).toContain("useAutoSlide(ref, '.voices-list', '.voice')");
  });

  it('défilement automatique toutes les 4 s (captures et retours écrits)', () => {
    expect(AUTOPLAY_INTERVAL_MS).toBe(4000);
    expect(read('src/components/shop/useAutoSlide.ts')).toContain('AUTOPLAY_INTERVAL_MS');
    expect(read('src/components/shop/useAutoSlide.ts')).toContain("'(max-width: 899px)'");
  });
});

describe('mur épinglé : CSS et composant', () => {
  const css = read('src/styles/testimonials.css');
  const component = read('src/components/shop/TestimonialsPin.tsx');

  it('un écran entier collé (sticky) pendant la durée mesurée, colonnes qui montent avec l’avancement', () => {
    expect(css).toContain('.tpin { --tp: 0; --tpin-extra: 60vh; position: relative; height: calc(100vh + var(--tpin-extra)); }');
    expect(css).toMatch(/\.tpin-stage \{ position: sticky; top: 0;[^}]*height: 100vh;/);
    expect(css).toContain('transform: translate3d(0, calc(var(--tp) * var(--travel, 0px) * -1), 0)');
  });

  it('actif seulement sur ordinateur et sans demande de réduction des animations ; sinon la version à plat', () => {
    expect(component).toContain("'(min-width: 900px) and (prefers-reduced-motion: no-preference)'");
    expect(component).toContain('children');
    expect(component).toContain("window.addEventListener('scroll', onScroll, { passive: true })");
  });

  it('Lenis n’est pas touché : le mur lit le défilement de la page', () => {
    expect(read('src/components/shop/SmoothScroll.tsx')).toContain('TestimonialsPin');
  });
});
