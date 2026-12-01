import Link from 'next/link';
import type { CSSProperties } from 'react';
import { GAMMES, type GammeKey } from '@/content/catalogue';
import { SHOWCASE, SHOWCASE_CART } from '@/content/vitrine';
import { cloudinaryResponsive } from '@/lib/cloudinary-url';
import { productPath } from '@/lib/constants/routes';
import type { ShowcaseCardData } from '@/lib/shop/catalogue';
import { effectivePrice, hasPromotion, isOutOfStock, savingAmount } from '@/lib/shop/product-display';
import { OldPrice, Price, Saving } from './Price';
import { SoldOutMark } from './StockNotice';
import { ShowcaseAdd } from './ShowcaseAdd';

interface ShowcaseCardProps {
  card: ShowcaseCardData;
  /** Position dans le groupe : fixe la taille, le cadrage et le décalage (voir showcase.css). */
  slot: number;
  /** Photo au-dessus de la ligne de flottaison : chargée tout de suite. */
  priority?: boolean;
}

const WIDTHS = [320, 480, 720, 864] as const;
const SIZES = '(min-width: 900px) 33vw, 50vw';

/** Pastille de couleur du dossier (jaune, orange, marron), reprise des variables de la charte. */
export function GammeDot({ gamme }: { gamme: GammeKey }) {
  return <span className="gamme-dot" style={{ '--gamme': GAMMES[gamme].cssVar } as CSSProperties} aria-hidden="true" />;
}

/**
 * Une photo (Cloudinary, adaptée à la largeur d'écran), puis le nom, le sous-titre de l'étiquette et le PRIX (référence Hello Hello :
 * l'image d'abord, le texte en dessous ; le prix remplace la contenance, qui est sur la fiche). Une seule photo ici : la carte mène à la
 * fiche, où les photos défilent en slide. Un duo ou la gamme complète porte une pastille « Offre ».
 * Le bouton « + » (panier) est posé sur la photo, frère du lien : au survol sur ordinateur, toujours visible sur téléphone.
 */
export function ShowcaseCard({ card, slot, priority = false }: ShowcaseCardProps) {
  return (
    <article className="showcase-card" data-slot={slot} data-offer={card.isOffer ? 'true' : 'false'} data-gamme={card.gamme ?? 'none'}>
      <div className="showcase-frame">
        <Link href={productPath(card.slug)} className="showcase-link">
          <div className={`showcase-media${isOutOfStock(card.stock) ? ' is-sold-out' : ''}`}>
            {card.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                {...cloudinaryResponsive(card.image.url, WIDTHS)}
                sizes={SIZES}
                alt={card.image.alt}
                width={864}
                height={1152}
                loading={priority ? 'eager' : 'lazy'}
                decoding="async"
                {...(priority ? { fetchPriority: 'high' as const } : {})}
              />
            ) : (
              <div className="img-placeholder" role="img" aria-label="Photo à venir" />
            )}
            {card.isOffer && <span className="showcase-offer">{SHOWCASE.offerBadge}</span>}
            {isOutOfStock(card.stock) && <SoldOutMark />}
          </div>
          <h4 className="showcase-name">{card.name}</h4>
          {card.kind && <span className="showcase-kind">{card.kind}</span>}
          <span className="showcase-size showcase-price">
            {card.gamme ? <GammeDot gamme={card.gamme} /> : <span className="dot" aria-hidden="true" />}
            {/* Offre (duo, gamme complète) : ancien prix barré d'un seul trait, puis le prix réel mis en évidence (règle du dossier produit). */}
            {hasPromotion(card) && <OldPrice amount={card.price} />} <strong className="showcase-price-now"><Price amount={effectivePrice(card)} /></strong>
          </span>
          {hasPromotion(card) && (
            <span className="showcase-saving">
              <Saving amount={savingAmount(card)} />
            </span>
          )}
        </Link>
        {SHOWCASE_CART && <ShowcaseAdd product={card} />}
      </div>
    </article>
  );
}
