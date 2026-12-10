import { DELIVERY_FEE_APPROX, deliveryFeeText, internationalTotalIndication, isApproximateTotal } from '@/content/livraison';
import { upfrontLabel } from '@/content/receipt';
import type { ZoneTypeValue } from '@/lib/constants/order';
import { formatFcfa } from '@/lib/money';
import { formatKilograms } from '@/lib/shop/shipping-weight';
import { CurrencyNote } from './Price';

interface OrderTotalsProps {
  subtotal: number;
  deliveryFee: number | null;
  total: number | null;
  upfrontAmount: number | null;
  zoneType: ZoneTypeValue;
  /** Formulaire : estimation. Confirmation : montants enregistrés. */
  estimated?: boolean;
  /** Poids estimé du colis (grammes), international seulement : précise la fourchette de frais et s'affiche en kg. Absent ou null = inconnu. */
  parcelWeightGrams?: number | null;
}

/** Sous-total, frais, total et montant à régler. Frais inconnus : « à confirmer », jamais un chiffre inventé (RM-03). */
export function OrderTotals({ subtotal, deliveryFee, total, upfrontAmount, zoneType, estimated = false, parcelWeightGrams = null }: OrderTotalsProps) {
  // À Abidjan, tant que la commande porte le minimum de la fourchette (« de 1 000 à 2 500 FCFA »), le total n'est pas définitif : on écrit « environ »
  // devant le montant (8 déc. 2026), au lieu d'un total qui laisserait croire que la livraison est fixée. Ailleurs, le total est exact (intérieur : tarif fixe)
  // ou « à confirmer » (international : frais saisis par la vendeuse après la discussion sur WhatsApp).
  const approximate = zoneType === 'ABIDJAN' && (estimated || isApproximateTotal(zoneType, deliveryFee));
  const international = zoneType === 'INTERNATIONAL';
  const pendingInternational = international && total === null;
  return (
    <>
      <dl className="order-totals">
        <div>
          <dt>Sous-total</dt>
          <dd>{formatFcfa(subtotal)}</dd>
        </div>
        {international && parcelWeightGrams !== null && (
          <div>
            <dt>Poids estimé du colis</dt>
            <dd>{formatKilograms(parcelWeightGrams)}</dd>
          </div>
        )}
        <div>
          <dt>Frais de livraison</dt>
          <dd>{deliveryFeeText(zoneType, deliveryFee, 'à confirmer', parcelWeightGrams)}</dd>
        </div>
        <div className="order-totals-main">
          <dt>Total</dt>
          <dd>{total === null ? 'à confirmer' : approximate ? `${DELIVERY_FEE_APPROX} ${formatFcfa(total)}` : formatFcfa(total)}</dd>
        </div>
        {pendingInternational && (
          <div>
            <dt>Total indicatif</dt>
            <dd>{internationalTotalIndication(subtotal, parcelWeightGrams)}</dd>
          </div>
        )}
        <div className="order-totals-upfront">
          <dt>{upfrontLabel(zoneType)}</dt>
          <dd>{upfrontAmount === null ? 'montant confirmé par notre équipe' : formatFcfa(upfrontAmount)}</dd>
        </div>
      </dl>
      <CurrencyNote variant="checkout" totalFcfa={total ?? subtotal} />
    </>
  );
}
