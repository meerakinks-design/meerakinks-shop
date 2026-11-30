import { stockNotice } from '@/lib/shop/stock';

/**
 * Disponibilité d'un produit sur sa fiche : une pastille de couleur, le mot, puis la quantité.
 * Rouge sous 5 (« Déjà presque épuisé »), jaune de 5 à 10 (« Presque épuisé »), vert au-dessus de 10 (« Disponible »), rouge à 0 (« Produit épuisé »).
 * Rien n'est affiché quand le stock n'est pas suivi. La couleur n'est jamais seule : le mot et la quantité portent la même information.
 */
export function StockNotice({ stock }: { stock: number | null }) {
  const notice = stockNotice(stock);
  if (!notice) return null;
  return (
    <p className="stock-notice" data-level={notice.level} role="status">
      <span className="stock-dot" aria-hidden="true" />
      <strong>{notice.label}</strong>
      {notice.count && <span className="stock-count">{notice.count}</span>}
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
