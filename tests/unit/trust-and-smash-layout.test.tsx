import { readFileSync } from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup, renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { LANDING } from '@/content/landing';

vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode } & Record<string, unknown>) => (
    <a href={href} {...(rest as object)}>
      {children}
    </a>
  ),
}));

const { Why } = await import('@/components/shop/LandingSections');
const read = (file: string) => readFileSync(path.join(process.cwd(), file), 'utf8');
const plain = (html: string) => html.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
/** Bloc CSS d'une règle `selector { … }` (première occurrence). */
const rule = (css: string, selector: string) => {
  const start = css.indexOf(selector);
  expect(start).toBeGreaterThan(-1);
  return css.slice(start, css.indexOf('}', start));
};

describe('section guide : chiffres clés', () => {
  const html = renderToStaticMarkup(<Why storeName="Awa Beauty" />);
  const text = plain(html);

  it('reprend les textes de la marque, mot pour mot', () => {
    expect(LANDING.why.trust.title).toBe('La confiance se tisse avec le temps.');
    expect(LANDING.why.trust.text).toBe('Chaque commande est une histoire, chaque cliente une nouvelle aventure.');
    expect(LANDING.why.trust.clients.label).toBe('clientes livrées');
    expect(LANDING.why.trust.satisfaction.label).toBe('de satisfaction');
    expect(LANDING.why.trust.delivery.label).toBe('Livraison en Côte d’Ivoire et à l’international');
    expect(text).toContain('La confiance se tisse avec le temps.');
    expect(text).toContain('Chaque commande est une histoire, chaque cliente une nouvelle aventure.');
    expect(text).toContain('Livraison en Côte d’Ivoire et à l’international');
  });

  it('les chiffres FINAUX sont dans le HTML du serveur (50+ et 99 %), lisibles même sans JavaScript ou par un lecteur d’écran', () => {
    expect(text).toContain('50+');
    expect(text).toContain('99 %'); // `plain` ramène l'espace insécable à une espace simple ; le HTML garde bien l'insécable (ci-dessous)
    expect(html).toContain('99\u00a0%');
    expect(html).toMatch(/<span class="visually-hidden">50\+<\/span>/);
    expect(html).toMatch(/<span class="visually-hidden">99\u00a0%<\/span>/);
    // Le nombre qui défile est masqué aux lecteurs d'écran.
    expect(html).toContain('<span aria-hidden="true">50+</span>');
  });

  it('trois cartes : clientes, satisfaction (anneau), livraison (globe et itinéraires)', () => {
    expect(html.match(/class="trust-card/g)).toHaveLength(3);
    expect(html).toContain('trust-ring-bar');
    expect(html).toContain('trust-globe');
    expect(html.match(/class="trust-route"/g)).toHaveLength(2);
    expect(html).toContain('aria-label="Nos chiffres clés"');
  });

  it('vient APRÈS les cartes empilées (le chevauchement des étapes n’est pas touché)', () => {
    expect(html.indexOf('why-steps')).toBeLessThan(html.indexOf('class="trust"'));
  });

  it('les animations se coupent si « mouvement réduit » est demandé', () => {
    const css = read('src/styles/stage.css');
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{[^@]*\.trust-meridian/);
    expect(read('src/components/shop/useInViewProgress.ts')).toContain("'(prefers-reduced-motion: reduce)'");
  });
});

describe('jeu agrandi : titre en marron, même taille et même police que les titres de section', () => {
  const css = read('src/styles/smash.css');

  it('le titre reprend la taille et la police des titres de section (mêmes variables)', () => {
    const title = rule(css, '.smash .smash-title {');
    expect(title).toContain('font-size: var(--text-title)');
    expect(title).toContain('font-family: var(--font-logo)');
    expect(title).toContain('font-weight: 400');
    // Les titres de section : même variable de taille (ui.css) et même police (titles.css).
    expect(read('src/styles/ui.css')).toContain('.section h2, .section-head h2 { font-size: var(--text-title);');
    expect(read('src/styles/titles.css')).toContain('font-family: var(--font-logo);');
  });

  it('plateau ouvert : le jeu occupe tout le bloc (ni marge, ni cadre en pointillés, ni fond)', () => {
    const open = rule(css, ".smash:not([data-smash='idle']) {");
    expect(open).toContain('padding: 0');
    expect(open).toContain('border: 0');
  });

  it('le titre et les chiffres sont en marron (beige seulement sur les décors sombres, pour rester lisibles)', () => {
    expect(css).toContain('--smash-ink: var(--color-brown)');
    const dark = rule(css, ".smash-stage[data-env='galaxy'], .smash-stage[data-env='legendary'] {");
    expect(dark).toContain('--smash-ink: var(--color-beige)');
    expect(rule(css, '.smash-top {')).toContain('color: var(--smash-ink)');
    expect(rule(css, '.smash-top {')).toContain('pointer-events: none'); // le plateau reste tranchable sous le titre
  });
});

describe('jeu : composant', () => {
  const source = read('src/components/shop/SmashGame.tsx');

  it('le titre, les chiffres et les commandes sont DANS le plateau ; les règles sont derrière un bouton « i »', () => {
    const stage = source.slice(source.indexOf('<div className="smash-stage"'));
    expect(stage.indexOf('className="smash-top"')).toBeGreaterThan(-1);
    expect(stage.indexOf('smash-title')).toBeLessThan(stage.indexOf('smash-hud'));
    expect(source).not.toContain('className="smash-hint"');
    expect(source).toContain('className="smash-info-btn"');
    expect(source).toContain('aria-expanded={infoOpen}');
  });

  it('le texte des règles reste le texte validé, et le plateau le garde comme description', () => {
    expect(source).toContain('{text.hint}');
    expect(source).toContain('aria-describedby={hintId}');
    expect(LANDING.smash.hint).toBe('Tranchez les pots avec le doigt ou la souris : +2 s chacun. Évitez le bocal aux bêtes : −4 s. Au clavier : Espace ou Entrée (le bocal piège n’est jamais touché).');
  });

  it('avant « Jouer », le bloc est inchangé (titre, texte, règles, bouton ; aucun bouton « i » ni canvas)', () => {
    const html = renderToString(<SmashProbe />);
    expect(html).toContain('smash-play');
    expect(html).not.toContain('smash-info');
    expect(html).not.toContain('<canvas');
  });
});

const { SmashGame } = await import('@/components/shop/SmashGame');
function SmashProbe() {
  return <SmashGame accents={['#f4a6c0']} />;
}

describe('témoignages sur ordinateur : titre et description comme les autres sections', () => {
  const css = read('src/styles/testimonials.css');

  it('le mur épinglé ne fixe plus de taille de police propre au titre ni à la description', () => {
    const head = css.slice(css.indexOf('.tpin-stage > .container > :is(h2, .lead)'), css.indexOf('.tpin-field'));
    expect(head).not.toMatch(/font-size/);
    expect(head).toContain('text-align: center');
  });

  it('la police des titres de section (Modak) s’applique aussi au titre du mur', () => {
    const titles = read('src/styles/titles.css');
    const list = titles.slice(titles.indexOf('.hero-title,'), titles.indexOf('{', titles.indexOf('.hero-title,')));
    expect(list).toContain('.tpin-stage > .container > h2');
  });
});
