import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ClientFeedbackWall } from '@/components/shop/ClientFeedback';
import { CLIENT_FEEDBACK, VOICES_POSTER } from '@/content/retours';

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

// 8 déc. 2026 : l'affiche du produit tourne dans la piste du milieu (ordinateur) ; sur téléphone elle n'existe pas à l'écran.
describe('témoignages en boucle : l’affiche dans la piste du milieu', () => {
  const html = renderToStaticMarkup(<ClientFeedbackWall items={CLIENT_FEEDBACK} label="Retours" />);
  const lanes = html.split('class="voices-lane"').slice(1);

  it('trois pistes ; l’affiche est dans la deuxième (celle du milieu), jamais dans les deux autres', () => {
    expect(lanes).toHaveLength(3);
    expect(lanes[0]).not.toContain('voice-poster');
    expect(lanes[1]).toContain('voice-poster');
    expect(lanes[2]).not.toContain('voice-poster');
    expect(html.match(/voice-poster"/g)).toHaveLength(1);
  });

  it('l’affiche s’intercale après deux retours de la piste (au milieu, pas collée en haut)', () => {
    const items = lanes[1]!.split('<li class="voice').slice(1);
    expect(items[2]).toContain('voice-poster');
  });

  it('l’image est locale, sans Cloudinary à synchroniser, avec sa taille réelle et un texte alternatif', () => {
    expect(VOICES_POSTER.src).toBe('/stage/affiche-soins.webp');
    expect(VOICES_POSTER).toMatchObject({ width: 900, height: 1120 });
    expect(VOICES_POSTER.alt).toMatch(/Elixir Winter/);
    expect(html).toContain(`src="${VOICES_POSTER.src}"`);
    expect(html).toContain(`width="${VOICES_POSTER.width}"`);
    expect(html).toContain(`height="${VOICES_POSTER.height}"`);
    expect(html).toContain('loading="lazy"');
    expect(html).not.toContain('res.cloudinary.com');
    const file = join(process.cwd(), 'public/stage/affiche-soins.webp');
    expect(statSync(file).size).toBeGreaterThan(10_000);
    expect(statSync(file).size).toBeLessThan(250_000);
    const header = readFileSync(file).subarray(0, 12).toString('latin1');
    expect(header.startsWith('RIFF')).toBe(true);
    expect(header.endsWith('WEBP') || header.slice(8, 12) === 'WEBP').toBe(true);
  });

  it('sur téléphone l’affiche n’est pas affichée (display: none) et reparaît à partir de 900 px, comme demandé', () => {
    const css = read('src/styles/testimonials.css');
    expect(css).toMatch(/\.voice-poster \{ display: none; \}/);
    const desktop = css.slice(css.indexOf('@media (min-width: 900px)'));
    expect(desktop).toContain('.voice-poster { display: block; }');
  });

  it('l’affiche garde ses proportions (jamais déformée)', () => {
    const css = read('src/styles/testimonials.css');
    expect(css).toMatch(/\.voice-poster-frame \{[^}]*aspect-ratio: 900 \/ 1120/);
    expect(css).toMatch(/\.voice-poster-frame img \{[^}]*object-fit: cover/);
  });

  it('chaque retour écrit est dans le HTML du serveur une seule fois (les copies de la boucle naissent dans le navigateur)', () => {
    for (const entry of CLIENT_FEEDBACK) {
      const first = entry.messages[0]!;
      const escaped = first.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/'/g, '&#x27;').replace(/"/g, '&quot;');
      const count = html.split(escaped).length - 1;
      expect(count, entry.name).toBeLessThanOrEqual(1);
    }
    expect(html).not.toContain('aria-hidden="true"><li');
  });
});

describe('témoignages en boucle : comportement du composant', () => {
  const source = read('src/components/shop/VoicesRegion.tsx');
  const css = read('src/styles/testimonials.css');

  it('le sens vient du défilement de la page (lissé par Lenis), lu image par image, sans écouteur de roulette', () => {
    expect(source).toContain('window.scrollY');
    expect(source).toContain('laneSign(index, direction)');
    expect(source).toContain('requestAnimationFrame');
    expect(source).not.toContain("'wheel'");
  });

  it('les copies servent à boucler : cachées aux lecteurs d’écran, créées seulement dans le navigateur', () => {
    expect(source).toContain("'aria-hidden': true");
    expect(source).toContain('useState(1)'); // une seule copie au rendu serveur
  });

  it('« moins d’animations » : pas de boucle, la mise en page reste fixe', () => {
    expect(source).toContain('(prefers-reduced-motion: reduce)');
    expect(source).toContain('setLooping(!reduce.matches)');
    expect(css).toContain(".voices[data-loop='on']");
  });

  it('s’arrête au survol de la souris (pas du doigt), au clavier, par un bouton, hors de l’écran et onglet caché', () => {
    expect(source).toContain("event.pointerType === 'mouse'");
    expect(source).toContain(':focus-visible');
    expect(source).toContain('aria-pressed={paused}');
    expect(source).toContain('IntersectionObserver');
    expect(source).toContain('document.hidden');
  });

  it('le survol ne compte que sur les retours : le bouton « Lecture » n’y est pas, sinon il resterait sans effet sous la souris', () => {
    expect(source).toContain(".voices-window");
    expect(source).toMatch(/windowElement\.addEventListener\('pointerenter'/);
    expect(source).not.toMatch(/root\.addEventListener\('pointerenter'/);
  });

  it('le bouton est dans le HTML client seulement quand la boucle tourne, avec les libellés du contenu', () => {
    const html = renderToStaticMarkup(<ClientFeedbackWall items={CLIENT_FEEDBACK} label="Retours" controls={{ pause: 'Mettre en pause', play: 'Lecture' }} />);
    expect(html).not.toContain('testi-pause'); // rendu serveur : boucle éteinte, pas de bouton
    expect(source).toContain('looping && controls');
  });

  it('mobile : lignes horizontales, cartes à leur hauteur (jamais étirées), bords fondus', () => {
    expect(css).toMatch(/\.voices-list \{[^}]*align-items: flex-start/);
    expect(css).toMatch(/\.voices\[data-loop='on'\] \.voices-window \{ -webkit-mask-image: linear-gradient\(to right/);
  });
});
