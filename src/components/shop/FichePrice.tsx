'use client';

import { FICHE } from '@/content/fiche-produit';
import { effectivePrice, hasPromotion, savingAmount } from '@/lib/shop/product-display';
import { useCurrency } from './CurrencyProvider';

/**
 * Prix d'une fiche, selon la règle du dossier produit : un soin seul n'a qu'un prix ; un produit en promotion (un duo, la gamme complète)
 * affiche d'abord l'ancien prix, barré d'un seul trait, puis le prix réel mis en évidence, puis « Économie : … ». Les montants sont ceux de
 * la base (onglet Produits : « Prix » et « Prix promotionnel ») : modifiés dans l'admin, ils changent ici sans toucher au code.
 * Ils s'affichent dans la devise choisie par le visiteur (FCFA par défaut) ; le composant est « client » pour cette seule raison.
 * `savingOnly` (fiche produit) : le prix réel est sur les boutons d'achat ; ici ne restent que l'ancien prix barré et l'étiquette « Économie » d'une offre.
 */
export function FichePrice({ price, salePrice, compact = false, savingOnly = false }: { price: number; salePrice: number | null; compact?: boolean; savingOnly?: boolean }) {
  const { format } = useCurrency();
  const priced = { price, salePrice };
  const saving = savingAmount(priced);
  // Fiche produit (2 déc. 2026) : le prix réel est sur les boutons d'achat ; sous le titre, une offre garde son ancien prix barré et « Économie ».
  if (savingOnly) {
    if (!hasPromotion(priced)) return null;
    return (
      <p className="fiche-price is-saving-only">
        <s aria-label={FICHE.oldPrice(format(price))}>{format(price)}</s>
        {saving > 0 && <span className="fiche-saving">{FICHE.saving(format(saving))}</span>}
      </p>
    );
  }
  return (
    <p className={compact ? 'fiche-price is-compact' : 'fiche-price'}>
      {hasPromotion(priced) && <s aria-label={FICHE.oldPrice(format(price))}>{format(price)}</s>}
      <strong className="fiche-price-now">{format(effectivePrice(priced))}</strong>
      {saving > 0 && <span className="fiche-saving">{FICHE.saving(format(saving))}</span>}
    </p>
  );
}
