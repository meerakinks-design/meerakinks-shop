import { readFileSync } from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { LANDING } from '@/content/landing';
import type { PublicSettings } from '@/server/services/catalog.queries';

vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode } & Record<string, unknown>) => (
    <a href={href} {...(rest as object)}>
      {children}
    </a>
  ),
}));

const { Contact } = await import('@/components/shop/LandingSections');
const { ConfirmationModal } = await import('@/components/shop/ConfirmationModal');

const read = (file: string) => readFileSync(path.join(process.cwd(), file), 'utf8');
const plain = (html: string) => html.replace(/<!--.*?-->/g, '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();

const settings: PublicSettings = {
  storeName: 'Awa Beauty', whatsappNumber: '2250700000000', whatsappLink: 'https://wa.me/2250700000000', contactEmail: 'bonjour@awa.ci', contactPhone: null,
  instagramUrl: 'https://instagram.com/awa', tiktokUrl: 'https://tiktok.com/@awa', facebookUrl: 'https://facebook.com/awa', focusProductId: null, depositAmount: 2000,
};

describe('contact : e-mail et réseaux en pictogrammes, comme le pied de page', () => {
  const html = renderToStaticMarkup(<Contact settings={settings} />);
  const channels = html.slice(html.indexOf('class="contact-channels"'), html.indexOf('class="contact-formcol"'));

  it('le bouton WhatsApp reste un bouton ; e-mail, Instagram, TikTok et Facebook sont des icônes rondes nommées pour les lecteurs d’écran', () => {
    expect(channels).toContain('Nous écrire sur WhatsApp');
    expect(channels).toContain('class="contact-icons"');
    for (const label of ['Instagram', 'TikTok', 'Facebook', 'E-mail']) expect(channels).toContain(`aria-label="${label}"`);
    expect(channels.match(/<svg/g)).toHaveLength(4);
  });

  it('plus de boutons à contour avec le nom du réseau ou l’adresse écrits dedans', () => {
    expect(channels).not.toContain('btn btn-quiet');
    expect(plain(channels)).not.toContain('bonjour@awa.ci');
    expect(channels).toContain('href="mailto:bonjour@awa.ci"');
    expect(channels).toContain('href="https://instagram.com/awa" aria-label="Instagram" title="Instagram" target="_blank" rel="noopener noreferrer"');
  });

  it('un réseau sans lien n’apparaît pas', () => {
    const partial = renderToStaticMarkup(<Contact settings={{ ...settings, tiktokUrl: null, facebookUrl: null, contactEmail: null }} />);
    expect(partial.match(/<svg/g)?.length).toBe(1);
    expect(partial).toContain('aria-label="Instagram"');
    expect(partial).not.toContain('aria-label="TikTok"');
  });

  it('même forme que les icônes du pied de page (rond de 2,75 rem), en marron sur le beige', () => {
    const ui = read('src/styles/ui.css');
    const footer = ui.slice(ui.indexOf('.footer-icons a {'), ui.indexOf('}', ui.indexOf('.footer-icons a {')));
    const contact = ui.slice(ui.indexOf('.contact-icons a {'), ui.indexOf('}', ui.indexOf('.contact-icons a {')));
    for (const part of ['width: 2.75rem', 'height: 2.75rem', 'border-radius: 50%']) {
      expect(footer).toContain(part);
      expect(contact).toContain(part);
    }
    expect(contact).toContain('color: var(--color-brown)');
  });
});

describe('formulaire de contact : « Écrivez-nous un message » = titre de section', () => {
  it('même police (Modak) et même taille (--text-title) que les titres de section de la landing', () => {
    expect(LANDING.contact.form.title).toBe('Écrivez-nous un message');
    const css = read('src/styles/titles.css');
    const start = css.indexOf('.contact-form > .contact-form-title {');
    expect(start).toBeGreaterThan(-1);
    const block = css.slice(start, css.indexOf('}', start));
    expect(block).toContain('font-family: var(--font-logo)');
    expect(block).toContain('font-size: var(--text-title)');
    expect(block).toContain('font-weight: 400');
    expect(block).toContain('font-synthesis: none');
    expect(read('src/styles/ui.css')).toContain('.section h2, .section-head h2 { font-size: var(--text-title);');
  });
});

describe('guide : étape 4 selon le parcours avec paiement en ligne', () => {
  const step = LANDING.why.items[3];

  it('ne promet plus que l’équipe écrit d’abord sur WhatsApp ; parle du paiement en ligne et du suivi à chaque étape', () => {
    expect(step?.title).toBe('Une commande suivie à chaque étape');
    expect(step?.text).not.toContain('WhatsApp');
    expect(step?.text).toContain('Vous réglez en ligne');
    expect(step?.text).toContain('à chaque étape');
    expect(step?.text).toMatch(/modalités de paiement s’affichent dès le départ/);
  });
});

describe('modals commande et confirmation : titre stylé comme les titres du site', () => {
  it('la confirmation titre « Merci pour votre confiance ! » en police d’affichage, « confiance » en ghost, sous le logo de l’en-tête (comme le panier)', () => {
    const html = renderToStaticMarkup(<ConfirmationModal depositAmount={2000} storeName="Awa Beauty" />);
    expect(html).toContain('curtain-title curtain-title-display');
    expect(html).toContain('<span class="is-ghost">confiance</span>');
    expect(plain(html)).toContain('Merci pour votre confiance !');
    expect(html).toContain('class="curtain-logo"'); // 5 déc. 2026 : l'en-tête est celui du panier
    expect(html).toContain('curtain-title-body'); // le titre d'affichage ouvre le contenu, sous l'en-tête
  });

  it('le titre d’affichage prend Modak et la taille des titres de section ; les autres modals (menu, panier) gardent leur en-tête', () => {
    const css = read('src/styles/titles.css');
    const start = css.indexOf('.curtain-title.curtain-title-display {');
    const block = css.slice(start, css.indexOf('}', start));
    expect(block).toContain('font-family: var(--font-logo)');
    expect(block).toContain('font-size: var(--text-section)');
    const modal = read('src/components/shop/CurtainModal.tsx');
    expect(modal).toContain("displayTitle && !logoSrc ? ' curtain-title-display' : ''");
    expect(modal).toContain('const titleInBody = Boolean(logoSrc) && displayTitle;');
    const body = css.slice(css.indexOf('.curtain-body > .curtain-title-display.curtain-title-body'));
    expect(body.slice(0, body.indexOf('}'))).toContain('margin: 0 0 var(--space-4)');
    expect(read('src/components/shop/CartModal.tsx')).not.toContain('displayTitle');
    expect(read('src/components/shop/MenuModal.tsx')).not.toContain('displayTitle');
  });
});

describe('À propos : « Biographie de la marque », image épinglée à gauche', () => {
  const css = read('src/styles/reading.css');

  it('sur ordinateur, l’image reste épinglée (sticky, sous l’en-tête) pendant que la colonne de droite défile, sans jamais dépasser l’écran', () => {
    expect(css).toMatch(/\.about-split-reverse > \.about-figure-cutout \{ position: sticky; top: 7rem; align-self: start; \}/);
    expect(css).toMatch(/\.about-split-reverse > \.about-figure-cutout img \{[^}]*max-height: calc\(100svh - 9\.5rem\)/);
    const media = css.lastIndexOf('@media (min-width: 900px)', css.indexOf('.about-split-reverse > .about-figure-cutout {'));
    expect(css.slice(media, media + 40)).toContain('(min-width: 900px)');
  });

  it('la page a bien l’image dans la colonne de gauche (section inversée) et le texte dans la colonne de droite', () => {
    const page = read('src/app/(boutique)/a-propos/page.tsx');
    expect(page).toContain('about-split about-split-reverse');
    expect(page.indexOf('about-figure-cutout')).toBeLessThan(page.indexOf('className="about-text"', page.indexOf('about-figure-cutout')));
  });
});

describe('logo du pied de page : il voyage sur TOUTES les pages', () => {
  const source = read('src/components/shop/FooterMark.tsx');

  it('le trajet est remesuré à chaque changement de page et quand la hauteur de la page change', () => {
    expect(source).toContain("import { usePathname } from 'next/navigation'");
    expect(source).toContain('const pathname = usePathname();');
    expect(source).toContain('}, [pathname]);');
    expect(source).toContain('observer.observe(document.body)');
    expect(source).toContain('window.clearTimeout(settle)');
  });

  it('le pied de page vit dans le layout (donc n’est pas remonté d’une page à l’autre) : c’est la raison de la remesure', () => {
    const layout = read('src/app/(boutique)/layout.tsx');
    expect(layout).toContain('<Footer settings={settings}');
    expect(layout.indexOf('{children}')).toBeLessThan(layout.indexOf('<Footer'));
  });
});
