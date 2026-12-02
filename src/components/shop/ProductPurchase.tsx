'use client';

import { useEffect, useRef, useState } from 'react';
import { PRODUCT_TEXT } from '@/content/product-page';
import { MODAL_HASHES } from '@/lib/constants/routes';
import { openModal } from '@/lib/shop/modal-state';
import { isOutOfStock, maxOrderableQuantity } from '@/lib/shop/product-display';
import { useCart } from './CartProvider';
import { useCurrency } from './CurrencyProvider';
import { GooFilter } from './GooFilter';
import { QuantityStepper } from './QuantityStepper';
import { StockNotice } from './StockNotice';
import { useSpringVar } from './useSpringVar';

interface ProductPurchaseProps {
  /** `price` : prix FACTURÉ (promotion comprise). `regularPrice` : prix normal d'une offre, affiché barré à côté (absent = pas d'ancien prix). */
  product: { id: string; name: string; price: number; regularPrice?: number | null; salePrice?: number | null; stock: number | null; optionLabel?: string; variants?: { id: string; label: string; price: number | null; salePrice: number | null; stock: number | null }[] };
  /** Barre d'achat collée en bas du téléphone : prévue pour la FICHE PRODUIT seulement (cahier §4.3). Désactivée pour le produit mis en avant de la landing. */
  stickyBar?: boolean;
}

/**
 * Achat de la fiche produit, en « gooey » (ressort repris de rabbit-shop) : au départ un seul grand bouton « Ajouter au panier ↗ » avec le prix dessus ;
 * un clic ajoute 1 au panier et le sélecteur « − 1 + » sort du bouton comme une goutte (le bouton devient « Voir le panier ↗ », avec le total de la ligne).
 * Le sélecteur règle ensuite la quantité du panier ; descendre à 0 retire le produit et le sélecteur rentre dans le bouton.
 * Sur téléphone, une barre collée en bas reprend le bouton dès que le bouton principal sort de l'écran ; elle se range quand le pied de page est visible.
 * Le prix affiché est une indication (prix × quantité) : le total officiel est celui du devis du serveur (RM-02).
 */
export function ProductPurchase({ product, stickyBar = true }: ProductPurchaseProps) {
  const { add, setQuantity, quantityOf, hydrated } = useCart();
  const { format } = useCurrency();
  const [justAdded, setJustAdded] = useState(false);
  const [barVisible, setBarVisible] = useState(false);
  const [variantId, setVariantId] = useState<string | null>(product.variants?.[0]?.id ?? null);
  const { ref: gooRef, to: gooTo, snap: gooSnap } = useSpringVar<HTMLDivElement>('--p');
  const gooReady = useRef(false);
  const resetTimer = useRef<number | undefined>(undefined);
  const variant = product.variants?.find((item) => item.id === variantId) ?? null;
  const currentPrice = variant?.salePrice ?? variant?.price ?? product.salePrice ?? product.price;
  // Ancien prix d'une offre (duo, gamme complète) : affiché barré à côté du total, jamais utilisé pour facturer (le serveur recalcule).
  const regularUnit = variant
    ? variant.price !== null && variant.salePrice !== null && variant.salePrice < variant.price
      ? variant.price
      : null
    : product.regularPrice != null && product.salePrice != null && product.salePrice < product.regularPrice
      ? product.regularPrice
      : null;
  const currentStock = variant ? variant.stock : product.stock;
  const max = maxOrderableQuantity(currentStock);
  const inCart = hydrated ? quantityOf(product.id, variantId) : 0;
  const soldOut = isOutOfStock(currentStock);
  // Le sélecteur n'est visible que lorsque le produit (et cette option) est dans le panier.
  const revealed = inCart > 0;

  // Premier affichage : le sélecteur est déjà là s'il y avait déjà ce produit dans le panier (pas d'animation) ; ensuite il sort / rentre en gooey.
  useEffect(() => {
    if (!hydrated) return;
    if (!gooReady.current) {
      gooReady.current = true;
      gooSnap(revealed ? 1 : 0);
      return;
    }
    gooTo(revealed ? 1 : 0);
  }, [hydrated, revealed, gooSnap, gooTo]);

  useEffect(() => {
    const anchor = gooRef.current;
    if (!stickyBar || !anchor || typeof IntersectionObserver === 'undefined') return undefined;
    // La barre est visible quand le bouton principal n'est pas à l'écran ET que le pied de page n'y est pas non plus.
    let anchorOnScreen = true;
    let footerOnScreen = false;
    const update = () => setBarVisible(!anchorOnScreen && !footerOnScreen);
    const anchorObserver = new IntersectionObserver(([entry]) => {
      anchorOnScreen = entry ? entry.isIntersecting : true;
      update();
    });
    anchorObserver.observe(anchor);
    const footer = document.querySelector('.site-footer');
    const footerObserver = footer
      ? new IntersectionObserver(([entry]) => {
          footerOnScreen = entry ? entry.isIntersecting : false;
          update();
        })
      : null;
    if (footer) footerObserver?.observe(footer);
    return () => {
      anchorObserver.disconnect();
      footerObserver?.disconnect();
    };
  }, [soldOut, stickyBar, gooRef]);

  useEffect(() => () => window.clearTimeout(resetTimer.current), []);

  // Prix sur les boutons : celui d'un exemplaire tant que rien n'est au panier, puis le total de la ligne du panier.
  const shownQuantity = revealed ? inCart : 1;
  const total = format(currentPrice * shownQuantity);
  const oldTotal = regularUnit === null ? null : format(regularUnit * shownQuantity);

  function handleAdd() {
    add({ ...product, price: currentPrice, stock: currentStock, variantId }, 1);
    setJustAdded(true);
    window.clearTimeout(resetTimer.current);
    resetTimer.current = window.setTimeout(() => setJustAdded(false), 1800);
  }

  const showCart = () => openModal(MODAL_HASHES.cart);
  const priceNode = (
    <span className="buy-goo-price">
      {oldTotal && <s className="purchase-add-old" aria-label={`Ancien prix ${oldTotal}`}>{oldTotal}</s>} {total}
    </span>
  );

  return (
    <>
      <div className="purchase">
        {product.variants && product.variants.length > 0 && (
          <label className="purchase-row">
            <span className="purchase-row-label">{product.optionLabel ?? 'Option'}</span>
            <select value={variantId ?? ''} onChange={(event) => setVariantId(event.target.value || null)} aria-label={product.optionLabel ?? 'Option'}>
              {product.variants.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          </label>
        )}
        <StockNotice stock={currentStock} />
        {soldOut ? (
          // Épuisé : le bouton reste là, grisé et inutilisable (la photo porte le filigrane « Produit épuisé »).
          <button type="button" className="purchase-add is-disabled" disabled>
            <span>{PRODUCT_TEXT.soldOutButton}</span>
          </button>
        ) : (
          <div ref={gooRef} className="buy-goo" data-open={revealed ? 'true' : 'false'}>
            <GooFilter id="goo-buy" blur={7} />
            <div className="buy-goo-shapes" aria-hidden="true">
              <span className="buy-goo-blob buy-goo-blob-step" />
              <span className="buy-goo-blob buy-goo-blob-main" />
            </div>
            <div className="buy-goo-row">
              <div className="buy-goo-step">
                <QuantityStepper min={0} max={max} value={inCart} onChange={(next) => setQuantity(product.id, Math.max(0, Math.min(next, max)), max, variantId)} label={product.name} />
              </div>
              <button type="button" className="buy-goo-main" onClick={revealed ? showCart : handleAdd}>
                <span>
                  {revealed ? (justAdded ? PRODUCT_TEXT.added : PRODUCT_TEXT.viewCart) : PRODUCT_TEXT.add} <span aria-hidden="true">↗</span>
                </span>
                {priceNode}
              </button>
            </div>
          </div>
        )}
      </div>

      {stickyBar && !soldOut && (
        <div className={`sticky-buy${barVisible ? ' is-visible' : ''}`} aria-hidden={!barVisible}>
          <div className="sticky-buy-info">
            <span className="sticky-buy-name">{product.name}</span>
          </div>
          <button type="button" className="sticky-buy-add" onClick={revealed ? showCart : handleAdd} tabIndex={barVisible ? 0 : -1}>
            {revealed ? (justAdded ? PRODUCT_TEXT.added : PRODUCT_TEXT.viewCart) : PRODUCT_TEXT.stickyAdd}
            <span className="sticky-buy-price">
              {oldTotal && <s className="sticky-buy-old" aria-label={`Ancien prix ${oldTotal}`}>{oldTotal}</s>} {total}
            </span>
          </button>
        </div>
      )}
    </>
  );
}
