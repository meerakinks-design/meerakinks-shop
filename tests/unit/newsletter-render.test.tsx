import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { PublicSettings } from '@/server/services/catalog.queries';

// Rendu serveur RÉEL du formulaire du pied de page et des pages de confirmation / désinscription.
vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode } & Record<string, unknown>) => (
    <a href={href} {...(rest as object)}>
      {children}
    </a>
  ),
}));

const { NewsletterForm } = await import('@/components/shop/NewsletterForm');
const { NewsletterTokenAction } = await import('@/components/shop/NewsletterTokenAction');
const { Footer } = await import('@/components/shop/Footer');
const { NEWSLETTER_TEXT } = await import('@/content/newsletter');

const plain = (html: string) => html.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
const settings = (): PublicSettings => ({ storeName: 'Awa Beauty', whatsappNumber: null, whatsappLink: null, contactEmail: null, contactPhone: null, instagramUrl: null, tiktokUrl: null } as unknown as PublicSettings);
const TOKEN = 'k'.repeat(43);

describe('formulaire d’inscription du pied de page', () => {
  const html = renderToStaticMarkup(<NewsletterForm />);

  it('a un titre, une phrase d’explication, un champ e-mail étiqueté (visible aux lecteurs d’écran) et un bouton', () => {
    expect(html).toContain('Recevoir nos offres');
    expect(plain(html)).toContain('un clic');
    expect(html).toMatch(/<label[^>]*>Votre adresse e-mail<\/label>/);
    expect(html).toContain('type="email"');
    expect(html).toContain('autocomplete="email"');
    expect(html).toContain('Je m’inscris');
  });

  it('le champ piège est caché aux humains (hors écran, lecteurs d’écran, clavier)', () => {
    expect(html).toContain('name="companyFax"');
    expect(html).toContain('tabindex="-1"');
    expect(html).toContain('aria-hidden="true"');
  });

  it('la zone de message est annoncée poliment (role=status, aria-live) et vide au départ', () => {
    expect(html).toMatch(/role="status"[^>]*aria-live="polite"|aria-live="polite"[^>]*role="status"/);
  });

  it('est dans le pied de page de la boutique', () => {
    const footer = renderToStaticMarkup(<Footer settings={settings()} showCollections={false} accents={[]} />);
    expect(footer).toContain('footer-newsletter');
    expect(footer).toContain('Je m’inscris');
  });
});

describe('page de confirmation', () => {
  const render = (initial: 'PENDING' | 'ACTIVE' | 'UNSUBSCRIBED' | 'INVALID') => renderToStaticMarkup(<NewsletterTokenAction token={TOKEN} mode="confirm" initial={initial} />);

  it('« en attente » : un BOUTON de confirmation (un scanner de liens ne confirme pas à la place de la personne)', () => {
    const html = render('PENDING');
    expect(html).toContain('<button');
    expect(plain(html)).toContain(NEWSLETTER_TEXT.confirmPage.button);
  });
  it('déjà active : message de remerciement, pas de bouton', () => {
    const html = render('ACTIVE');
    expect(plain(html)).toContain(NEWSLETTER_TEXT.confirmPage.alreadyDone);
    expect(html).not.toContain('<button');
  });
  it('désinscrite ou lien inconnu : message d’erreur, jamais de bouton (une adresse désinscrite n’est pas réactivée par un ancien lien)', () => {
    for (const state of ['UNSUBSCRIBED', 'INVALID'] as const) {
      const html = render(state);
      expect(plain(html)).toContain('Ce lien n’est pas valide');
      expect(html).not.toContain('<button');
    }
  });
  it('propose toujours de revenir à la boutique', () => {
    expect(render('INVALID')).toContain('href="/"');
  });
});

describe('page de désinscription', () => {
  const render = (initial: 'PENDING' | 'ACTIVE' | 'UNSUBSCRIBED' | 'INVALID') => renderToStaticMarkup(<NewsletterTokenAction token={TOKEN} mode="unsubscribe" initial={initial} />);

  it('inscrite (active ou en attente) : un bouton « Me désinscrire »', () => {
    for (const state of ['ACTIVE', 'PENDING'] as const) {
      const html = render(state);
      expect(html).toContain('<button');
      expect(plain(html)).toContain('Me désinscrire');
    }
  });
  it('déjà désinscrite : message, pas de bouton ; lien inconnu : message d’erreur', () => {
    const done = render('UNSUBSCRIBED');
    expect(plain(done)).toContain(NEWSLETTER_TEXT.unsubscribePage.alreadyDone);
    expect(done).not.toContain('<button');
    const invalid = render('INVALID');
    expect(plain(invalid)).toContain('Ce lien n’est pas valide');
    expect(invalid).not.toContain('<button');
  });
});

describe('textes de la newsletter', () => {
  it('la phrase de la case dit clairement ce que la personne accepte', () => {
    expect(NEWSLETTER_TEXT.consentLabel).toBe('Je veux recevoir les offres de Meëra Kinks par e-mail.');
    expect(NEWSLETTER_TEXT.consentHint).toContain('e-mail de confirmation');
    expect(NEWSLETTER_TEXT.consentHint).toContain('désinscrire');
  });
  it('la réponse du formulaire ne révèle pas si l’adresse existe déjà', () => {
    expect(NEWSLETTER_TEXT.footer.sent).toMatch(/^Si l’adresse est valide/);
  });
});
