'use client';

import { useState } from 'react';
import Link from 'next/link';
import { DELIVERY_FEE_APPROX, DELIVERY_FEE_FROM, DELIVERY_FEE_IS_MINIMUM, ZONE_SHORT_LABELS, deliveryFeeFor, deliveryFeeRange, internationalFeeBounds } from '@/content/livraison';
import type { ZoneTypeValue } from '@/lib/constants/order';
import { cld } from '@/lib/cloudinary-static';
import { PUBLIC_ROUTES, MODAL_HASHES, productPath } from '@/lib/constants/routes';
import { CHECKOUT_ENABLED } from '@/lib/constants/features';
import { cloudinaryThumbnail } from '@/lib/cloudinary-url';
import { CurrencyNote, Price } from './Price';
import type { QuoteLine } from '@/lib/shop/quote-types';
import { useCart } from './CartProvider';
import { CurtainModal } from './CurtainModal';
import { DeliveryInfo } from './DeliveryInfo';
import { QuantityStepper } from './QuantityStepper';
import { openModal } from '@/lib/shop/modal-state';
import { useModal } from './useModal';

const STATUS_NOTES: Partial<Record<QuoteLine['status'], string>> = {
  unavailable: 'La disponibilité de ce produit a changé. Vérifiez votre panier avant de continuer.',
  out_of_stock: 'Ce produit n’est pas disponible pour le moment.',
};

/** Corbeille (même trait que les autres icônes de la boutique) : retire la ligne du panier. */
function TrashIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M4 7h16" />
      <path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7" />
      <path d="M6.5 7l.9 11.3A2 2 0 0 0 9.4 20h5.2a2 2 0 0 0 2-1.7L17.5 7" />
      <path d="M10 11v5M14 11v5" />
    </svg>
  );
}

/**
 * Panier (réf. Bucks Sauce) : logo à gauche et ✕ à droite ; chaque ligne = photo arrondie, nom en gras, quantité dans une boîte
 * « − 1 + » et prix à droite, séparées par des pointillés ; une corbeille retire la ligne. Pied : livraison, sous-total, puis le grand
 * bouton orange « Passer commande » (tout le panier est en teinte claire, sans barre sombre).
 */
export function CartModal({ depositAmount, storeName }: { depositAmount: number; storeName?: string }) {
  const { cart, quote, quoteIsCurrent, quoteStatus, setQuantity, remove, retryQuote } = useCart();
  // Les liens du panier mènent ailleurs : `leave` (et non `close`, qui recule dans l'historique en même temps que le routeur navigue) ; voir useModal.
  const { dismiss, leave } = useModal(MODAL_HASHES.cart);
  const isEmpty = cart.lines.length === 0;
  // Zone choisie dans l'accordéon : les frais du pied de panier (minimum à Abidjan) la suivent.
  const [zone, setZone] = useState<ZoneTypeValue>('ABIDJAN');
  // À Abidjan, les frais vont de 1 000 à 2 500 FCFA selon la commune (fourchette) ; ailleurs, un tarif fixe.
  // International : la fourchette dépend du poids du colis, calculé par le serveur à partir du panier (au-delà de 1 kg : « à partir de »).
  const feeRange = zone === 'INTERNATIONAL' ? internationalFeeBounds(quoteIsCurrent ? quote?.parcelWeightGrams : null) : deliveryFeeRange(zone);

  return (
    <CurtainModal hash={MODAL_HASHES.cart} title="Votre panier" logoSrc={cld('/brand/logo-meera-kinks.png', { width: 400 })} logoLabel={storeName} closeLabel="Fermer le panier" className="modal-cart">
      {isEmpty ? (
        <div className="empty-state" data-rise="">
          <p>Votre panier attend ses premiers essentiels.</p>
          <Link className="btn" href={PUBLIC_ROUTES.shop} {...leave}>
            Découvrir la boutique
          </Link>
        </div>
      ) : quoteStatus === 'error' && !quote ? (
        <div className="empty-state" role="alert">
          <p>Votre panier n’a pas pu être mis à jour. Veuillez réessayer.</p>
          <button type="button" className="btn" onClick={retryQuote}>
            Réessayer
          </button>
        </div>
      ) : !quote ? (
        <ul className="cart-lines" aria-busy="true" aria-label="Chargement du panier">
          {cart.lines.map((line) => (
            <li key={line.productId} className="skeleton" />
          ))}
        </ul>
      ) : (
        <>
          <div className="cart-scroll">
            <p className="help-text cart-intro" data-rise="">
              Voici les soins que vous avez sélectionnés. Vérifiez votre panier avant de passer commande.
            </p>
            <ul className="cart-lines">
              {quote.lines.map((line) => {
                const note = STATUS_NOTES[line.status] ?? (line.status === 'limited' ? `Quantité limitée à ${line.quantity} (stock disponible).` : null);
                const unavailable = line.status === 'unavailable' || line.status === 'out_of_stock';
                return (
                  <li key={line.productId} className={`cart-line${unavailable ? ' is-unavailable' : ''}`} data-rise="">
                    {line.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={cloudinaryThumbnail(line.imageUrl, 240)} alt={line.imageAlt} width={104} height={104} loading="lazy" />
                    ) : (
                      <span className="img-placeholder cart-thumb" aria-hidden="true" />
                    )}
                    <div className="cart-line-info">
                      <div className="cart-line-head">
                        {line.slug ? (
                          <Link href={productPath(line.slug)} {...leave}>
                            {line.name}
                          </Link>
                        ) : (
                          <span className="cart-line-name">{line.name}</span>
                        )}
                        <button type="button" className="cart-trash" onClick={() => remove(line.productId)} aria-label={`Retirer ${line.name} du panier`}>
                          <TrashIcon />
                        </button>
                      </div>
                      {!unavailable && <span className="cart-line-meta"><Price amount={line.unitPrice} /> l’unité</span>}
                      {note && (
                        <span className="field-error" role="status">
                          {note}
                        </span>
                      )}
                      <div className="cart-line-bottom">
                        {!unavailable && (
                          <QuantityStepper compact label={line.name} value={line.quantity} max={line.maxQuantity} onChange={(next) => setQuantity(line.productId, next, line.maxQuantity)} />
                        )}
                        {!unavailable && (
                          <p className="cart-line-price">
                            {line.regularPrice !== null && <s><Price amount={line.regularPrice * line.quantity} /></s>}
                            <strong><Price amount={line.lineTotal} /></strong>
                          </p>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
            {/* Accordéon de la FAQ : livraison / expédition selon la destination choisie, et « En savoir plus » vers la page Aide. */}
            <DeliveryInfo depositAmount={depositAmount} onNavigate={dismiss} zone={zone} onZoneChange={setZone} />
            <p className="cart-continue" data-rise="">
              <Link className="link-button" href={PUBLIC_ROUTES.shop} {...leave}>
                Continuer mes achats
              </Link>
            </p>
          </div>

          <div className="cart-footer">
            <div className="cart-summary" aria-live="polite">
              <p className="cart-row">
                <span>Frais de livraison ({ZONE_SHORT_LABELS[zone]})</span>
                {/* Fourchette à Abidjan (selon la commune) ; tarif fixe à l'intérieur du pays ; à l'international, fourchette INDICATIVE selon le poids du colis (« à partir de » au-delà de 1 kg) : jamais un montant, le vrai est confirmé sur WhatsApp. */}
                <span>{feeRange ? (feeRange.max === null ? <>{DELIVERY_FEE_FROM} <Price amount={feeRange.min} /></> : <>de <Price amount={feeRange.min} /> à <Price amount={feeRange.max} /></>) : DELIVERY_FEE_IS_MINIMUM[zone] ? <>{DELIVERY_FEE_APPROX} <Price amount={deliveryFeeFor(zone)} /></> : <Price amount={deliveryFeeFor(zone)} />}</span>
              </p>
              <p className="cart-row cart-subtotal">
                <span>Sous-total</span>
                <strong>{quoteIsCurrent ? <Price amount={quote.subtotal} /> : 'Mise à jour…'}</strong>
              </p>
              <CurrencyNote variant="cart" totalFcfa={quoteIsCurrent ? quote.subtotal : null} />
            </div>

            <div className="cart-checkout-bar">
              <button
                type="button"
                className="cart-checkout"
                disabled={!CHECKOUT_ENABLED || !quoteIsCurrent || quote.subtotal === 0}
                aria-describedby={CHECKOUT_ENABLED ? undefined : 'checkout-soon'}
                onClick={() => openModal(MODAL_HASHES.checkout)}
              >
                <span>Passer commande</span>
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
                  <path d="M4 12h16M14 6l6 6-6 6" />
                </svg>
              </button>
              {!CHECKOUT_ENABLED && (
                <p id="checkout-soon" className="help-text cart-soon">
                  La commande en ligne ouvre très bientôt.
                </p>
              )}
            </div>
          </div>
        </>
      )}
    </CurtainModal>
  );
}
