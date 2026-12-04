import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { BannerPromotion } from '@/server/services/promotions.service';

// Rendu serveur RÉEL du bandeau et du héros, avec des données d'exemple (aucune base nécessaire).
vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode } & Record<string, unknown>) => (
    <a href={href} {...(rest as object)}>
      {children}
    </a>
  ),
}));

const { PromoBanner } = await import('@/components/shop/PromoBanner');
const { Hero } = await import('@/components/shop/LandingSections');
const { PROMO_TEXT, formatPromoMoment, formatPromoDay, promoScopeLabel } = await import('@/content/promotions');

const promo: BannerPromotion = {
  id: 'p1',
  text: '−20 % sur Nos soins, jusqu’au 15 décembre à 23 h 59',
  percent: 20,
  endsAt: '2026-12-15T23:59:00.000Z',
  cta: 'Voir les offres',
  href: '/?filtre=offres#boutique',
};

describe('bandeau de promotion', () => {
  it('affiche le texte et UN SEUL bouton « Voir les offres » vers le filtre offres', () => {
    const html = renderToStaticMarkup(<PromoBanner promo={promo} />);
    expect(html).toContain('class="promo-banner"');
    expect(html).toContain('−20 % sur Nos soins, jusqu’au 15 décembre à 23 h 59');
    expect((html.match(/<a /g) ?? []).length).toBe(1);
    expect(html).toContain('href="/?filtre=offres#boutique"');
    expect(html).toContain('Voir les offres');
  });

  it('est un repère nommé pour les lecteurs d’écran', () => {
    expect(renderToStaticMarkup(<PromoBanner promo={promo} />)).toContain(`aria-label="${PROMO_TEXT.bannerLabel}"`);
  });

  it('est dans le HTML initial du héros (aucun décalage de mise en page), avant le titre', () => {
    const html = renderToStaticMarkup(<Hero showCollections={false} iconSrc="/brand/favicon-icon.png" promo={promo} />);
    expect(html).toContain('promo-banner');
    expect(html.indexOf('promo-banner')).toBeLessThan(html.indexOf('hero-title'));
  });

  it('sans promotion, le héros ne contient aucun bandeau', () => {
    expect(renderToStaticMarkup(<Hero showCollections={false} iconSrc="/brand/favicon-icon.png" />)).not.toContain('promo-banner');
    expect(renderToStaticMarkup(<Hero showCollections={false} iconSrc="/brand/favicon-icon.png" promo={null} />)).not.toContain('promo-banner');
  });
});

describe('textes des promotions', () => {
  it('la date de fin se lit en français, en heure d’Abidjan (UTC)', () => {
    expect(formatPromoMoment(new Date('2026-12-15T23:59:00Z'))).toBe('15 décembre à 23 h 59');
    expect(formatPromoMoment(new Date('2026-12-01T18:05:00Z'))).toBe('1er décembre à 18 h 05');
    expect(formatPromoMoment(new Date('2027-01-01T00:00:00Z'))).toBe('1er janvier à minuit');
    expect(formatPromoDay(new Date('2026-12-15T23:59:00Z'))).toBe('15 décembre 2026');
  });

  it('la portée se dit « tout le site », une catégorie, ou une liste', () => {
    expect(promoScopeLabel('ALL', [])).toBe('tout le site');
    expect(promoScopeLabel('CATEGORIES', [])).toBe('tout le site');
    expect(promoScopeLabel('CATEGORIES', ['Nos soins'])).toBe('Nos soins');
    expect(promoScopeLabel('CATEGORIES', ['Nos soins', 'Nos duos'])).toBe('Nos soins et Nos duos');
    expect(promoScopeLabel('CATEGORIES', ['Nos soins', 'Nos duos', 'La gamme complète'])).toBe('Nos soins, Nos duos et La gamme complète');
  });

  it('le texte généré suit le modèle du plan', () => {
    expect(PROMO_TEXT.banner(20, 'Nos soins', new Date('2026-12-15T23:59:00Z'))).toBe('−20 % sur Nos soins, jusqu’au 15 décembre à 23 h 59');
    expect(PROMO_TEXT.banner(10, 'tout le site', new Date('2026-12-15T23:59:00Z'))).toBe('−10 % sur tout le site, jusqu’au 15 décembre à 23 h 59');
  });
});
