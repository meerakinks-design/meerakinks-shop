import { FICHE } from '@/content/fiche-produit';
import { formatFcfa } from '@/lib/money';
import { effectivePrice, hasPromotion, savingAmount } from '@/lib/shop/product-display';

/**
 * Prix d'une fiche, selon la règle du dossier produit : un soin seul n'a qu'un prix ; un produit en promotion (un duo, la gamme complète)
 * affiche d'abord l'ancien prix, barré d'un seul trait, puis le prix réel mis en évidence, puis « Économie : … ». Les montants sont ceux de
 * la base (onglet Produits : « Prix » et « Prix promotionnel ») : modifiés dans l'admin, ils changent ici sans toucher au code.
 */
export function FichePrice({ price, salePrice, compact = false }: { price: number; salePrice: number | null; compact?: boolean }) {
  const priced = { price, salePrice };
  const saving = savingAmount(priced);
  return (
    <p className={compact ? 'fiche-price is-compact' : 'fiche-price'}>
      {hasPromotion(priced) && <s aria-label={FICHE.oldPrice(formatFcfa(price))}>{formatFcfa(price)}</s>}
      <strong className="fiche-price-now">{formatFcfa(effectivePrice(priced))}</strong>
      {saving > 0 && <span className="fiche-saving">{FICHE.saving(formatFcfa(saving))}</span>}
    </p>
  );
}
