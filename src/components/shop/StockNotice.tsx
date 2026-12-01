import { stockNotice } from '@/lib/shop/stock';

/**
 * Disponibilité d'un produit sur sa fiche : une pastille de couleur et le mot, jamais de quantité.
 * Vert « Disponible », rouge « Presque épuisé » (moins de 5, signalé par la vendeuse ou calculé), rouge « Produit épuisé » à 0.
 * Rien n'est affiché quand le stock n'est pas suivi. La couleur n'est jamais seule : le mot porte la même information.
 */
export function StockNotice({ stock }: { stock: number | null }) {
  const notice = stockNotice(stock);
  if (!notice) return null;
  return (
    <p className="stock-notice" data-level={notice.level} role="status">
      <span className="stock-dot" aria-hidden="true" />
      <strong>{notice.label}</strong>
    </p>
  );
}

/** Filigrane rouge posé sur la photo d'un produit épuisé (la photo passe en noir et blanc, voir .is-sold-out). Décoratif : le texte est aussi dans la fiche. */
export function SoldOutMark() {
  return (
    <span className="sold-out-mark" aria-hidden="true">
      Produit épuisé
    </span>
  );
}
