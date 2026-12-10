import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ClientFeedbackWall } from '@/components/shop/ClientFeedback';
import { Testimonials } from '@/components/shop/LandingSections';
import { CLIENT_FEEDBACK } from '@/content/retours';
import { AUTOPLAY_INTERVAL_MS } from '@/lib/shop/slider';

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');
const shots = [1, 2, 3, 4].map((n) => ({ id: `t${n}`, url: `https://res.cloudinary.com/demo/image/upload/v1/boutique/testimonials/c${n}.png`, alt: `Capture ${n}` }));

describe('section Témoignages : même mise en page sur ordinateur et sur téléphone, sans épinglage', () => {
  const html = renderToStaticMarkup(<Testimonials items={shots} />);

  it('le HTML contient le titre et le texte, puis les retours écrits, puis les captures (chaque retour une seule fois)', () => {
    expect(html).toContain('id="temoignages"');
    expect(html).toContain('id="temoignages-title"');
    expect(html).toContain('class="voices"');
    expect(html).toContain('testi-subtitle');
    expect(html).toContain('class="testi-track"');
    expect(html.match(/Mon Élixir pousse même est fini/g)).toHaveLength(1);
    expect(html.indexOf('temoignages-title')).toBeLessThan(html.indexOf('class="voices"'));
    expect(html.indexOf('class="voices"')).toBeLessThan(html.indexOf('testi-subtitle'));
  });

  it('plus de mur épinglé : ni composant, ni classe, ni position sticky pour les témoignages', () => {
    expect(html).not.toContain('tpin');
    const css = read('src/styles/testimonials.css');
    expect(css).not.toContain('tpin');
    expect(css).not.toContain('sticky');
    expect(read('src/components/shop/LandingSections.tsx')).not.toContain('TestimonialsPin');
  });

  it('sans retour écrit ni capture, la section n’existe pas', () => {
    expect(renderToStaticMarkup(<Testimonials items={[]} feedback={[]} />)).toBe('');
  });

  it('sans capture : seulement les retours écrits (pas de sous-titre ni de slide)', () => {
    const onlyWritten = renderToStaticMarkup(<Testimonials items={[]} />);
    expect(onlyWritten).toContain('class="voices"');
    expect(onlyWritten).not.toContain('testi-subtitle');
    expect(onlyWritten).not.toContain('testi-track');
  });

  it('les retours écrits sont une région au clavier, en trois pistes (le HTML du serveur garde chaque carte une seule fois)', () => {
    const wall = renderToStaticMarkup(<ClientFeedbackWall items={CLIENT_FEEDBACK} label="Retours" />);
    expect(wall).toContain('role="region"');
    expect(wall).toContain('tabindex="0"');
    expect(wall).toContain('data-loop="off"');
    expect(wall.match(/class="voices-lane"/g)).toHaveLength(3);
    expect(wall.match(/class="voices-list"/g)).toHaveLength(3);
    expect(wall).not.toContain('aria-hidden="true"><li'); // aucune copie de boucle dans le HTML du serveur
  });

  it('défilement automatique toutes les 4 s pour les captures (le mur des retours écrits a sa propre boucle, voir kinetic-loop.test.ts)', () => {
    expect(AUTOPLAY_INTERVAL_MS).toBe(4000);
    expect(read('src/components/shop/TestimonialsSlider.tsx')).toContain('AUTOPLAY_INTERVAL_MS');
    expect(read('src/components/shop/VoicesRegion.tsx')).not.toContain('useAutoSlide');
  });

  it('les témoignages ne s’arrêtent PAS au survol de la souris et n’ont aucun bouton pause (seul le clavier les arrête)', () => {
    const slider = read('src/components/shop/TestimonialsSlider.tsx');
    expect(slider).not.toContain('onMouseEnter');
    expect(slider).not.toContain('onMouseLeave');
    expect(slider).not.toContain('hovering');
    expect(slider).toContain('onFocusCapture={() => setFocusing(true)}');
    expect(slider).toContain('const autoplay = !focusing &&');
    const wall = read('src/components/shop/VoicesRegion.tsx');
    expect(wall).not.toContain('pointerenter');
    expect(wall).not.toContain('hovered');
    expect(wall).toContain('const stopped = focused;');
    for (const source of [slider, wall, read('src/components/shop/LandingSections.tsx')]) {
      expect(source).not.toContain('testi-pause');
      expect(source).not.toContain('voices-pause');
      expect(source).not.toContain('wantsPlay');
    }
    expect(read('src/styles/testimonials.css')).not.toMatch(/(testi|voices)[^{]*:hover[^{]*\{[^}]*animation-play-state/);
  });

  it('ordinateur : les retours sont en trois colonnes ; mobile : trois lignes qui défilent côte à côte', () => {
    const css = read('src/styles/testimonials.css');
    expect(css).toMatch(/@media \(min-width: 900px\) \{\s*\.voices-window \{ display: grid;|@media \(min-width: 900px\) \{\s*\.voices-window \{ grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/);
    expect(css).toMatch(/\.voices-track \{ display: flex;/);
    expect(css).toMatch(/\.voices-track \{ flex-direction: column;/);
    expect(css).toContain(".voices[data-loop='on'] .voices-window { height: clamp(");
  });

  it('ordinateur : le titre et le texte sont resserrés pour que les retours soient vite à l’écran', () => {
    const css = read('src/styles/testimonials.css');
    const desktop = css.slice(css.indexOf('titre et texte plus près des retours'));
    expect(desktop).toContain('@media (min-width: 900px)');
    expect(desktop).toContain('.testimonials { padding-top:');
    expect(desktop).toContain('.testimonials > .container > .lead { margin-bottom:');
  });

  it('le titre garde la police des titres de section (Modak) et la taille des autres sections (ui.css)', () => {
    const titles = read('src/styles/titles.css');
    const list = titles.slice(titles.indexOf('.hero-title,'), titles.indexOf('{', titles.indexOf('.hero-title,')));
    expect(list).toContain('.section > .container > h2');
    expect(read('src/styles/ui.css')).toContain('.section h2, .section-head h2 { font-size: var(--text-title);');
  });
});
