'use client';

import { useEffect, useRef, useState } from 'react';
import { effectivePrice, isOutOfStock } from '@/lib/shop/product-display';
import { useCart } from './CartProvider';

interface ShowcaseAddProps {
  product: { id: string; name: string; price: number; salePrice: number | null; stock: number | null };
}

/**
 * Bouton « + » posé en bas à droite de la photo d'une carte de la vitrine : un tap = un exemplaire de plus au panier.
 *  - ordinateur (souris) : il apparaît au survol de la photo et au focus clavier, en dégradé de la couleur du soin (jaune, orange ou marron) ;
 *  - téléphone / tactile : il est toujours là, en bas de la photo ;
 *  - un « ✓ » confirme l'ajout un instant, et la phrase « … ajouté au panier » est annoncée aux lecteurs d'écran.
 * Pas de sélecteur « − 1 + » sur la carte : il est sur la fiche du produit et dans le panier.
 * Ce n'est jamais un enfant du lien de la carte (un bouton dans un lien est invalide) : le composant en est le frère.
 * Le prix passé au panier n'est qu'une estimation : le total officiel est celui du devis du serveur.
 */
export function ShowcaseAdd({ product }: ShowcaseAddProps) {
  const { add } = useCart();
  const [justAdded, setJustAdded] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  if (isOutOfStock(product.stock)) {
    // Épuisé : le « + » est grisé et ne fait rien (le filigrane « Produit épuisé » est sur la photo).
    return (
      <div className="showcase-add">
        <button type="button" className="showcase-add-btn is-disabled" disabled aria-label={`${product.name} : produit épuisé`}>
          <svg className="showcase-add-icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
            <path d="M12 5v14M5 12h14" />
          </svg>
        </button>
      </div>
    );
  }

  return (
    <div className="showcase-add">
      <button
        type="button"
        className="showcase-add-btn"
        data-added={justAdded ? 'true' : 'false'}
        aria-label={`Ajouter ${product.name} au panier`}
        data-track="add_to_cart"
        onClick={() => {
          add({ id: product.id, name: product.name, price: effectivePrice(product), stock: product.stock });
          setJustAdded(true);
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => setJustAdded(false), 1400);
        }}
      >
        <svg className="showcase-add-icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
          {justAdded ? <path d="M5 12.5l4.5 4.5L19 7.5" /> : <path d="M12 5v14M5 12h14" />}
        </svg>
      </button>
      <span className="visually-hidden" role="status" aria-live="polite">
        {justAdded ? `${product.name} ajouté au panier` : ''}
      </span>
    </div>
  );
}
