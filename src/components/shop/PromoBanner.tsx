import Link from 'next/link';
import { PROMO_TEXT } from '@/content/promotions';
import type { BannerPromotion } from '@/server/services/promotions.service';
import { PromoClock } from './PromoClock';

/**
 * Bandeau de la promotion en cours, en haut du héros. Composant SERVEUR : il est dans le HTML initial, donc aucun décalage de mise en page.
 * Un seul bouton (« Voir les offres »). La fin de la promotion le masque sans rechargement (PromoClock).
 */
export function PromoBanner({ promo }: { promo: BannerPromotion }) {
  return (
    <PromoClock endsAt={promo.endsAt}>
      <div className="container">
        <section className="promo-banner" aria-label={PROMO_TEXT.bannerLabel}>
          <p className="promo-banner-text">{promo.text}</p>
          <Link className="promo-banner-cta" href={promo.href}>
            {promo.cta}
          </Link>
        </section>
      </div>
    </PromoClock>
  );
}
