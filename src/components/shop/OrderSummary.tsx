import { deliveryFeeRange, deliveryFeeText } from '@/content/livraison';
import { upfrontLabel } from '@/content/receipt';
import type { ZoneTypeValue } from '@/lib/constants/order';
import { formatFcfa } from '@/lib/money';
import { CurrencyNote } from './Price';

interface OrderTotalsProps {
  subtotal: number;
  deliveryFee: number | null;
  total: number | null;
  upfrontAmount: number | null;
  zoneType: ZoneTypeValue;
  /** Formulaire : estimation. Confirmation : montants enregistrés. */
  estimated?: boolean;
}

/** Sous-total, frais, total et montant à régler. Frais inconnus : « à confirmer », jamais un chiffre inventé (RM-03). */
export function OrderTotals({ subtotal, deliveryFee, total, upfrontAmount, zoneType, estimated = false }: OrderTotalsProps) {
  // À Abidjan, tant que la commande porte le minimum de la fourchette (« de 1 000 à 2 500 FCFA »), le total n'est pas définitif : on l'écrit « estimé »,
  // comme dans le formulaire, au lieu d'un « Total » qui laisserait croire que la livraison est fixée.
  const range = deliveryFeeRange(zoneType);
  const totalIsEstimate = estimated || (range !== null && deliveryFee === range.min);
  return (
    <>
      <dl className="order-totals">
        <div>
          <dt>Sous-total</dt>
          <dd>{formatFcfa(subtotal)}</dd>
        </div>
        <div>
          <dt>Frais de livraison</dt>
          <dd>{deliveryFeeText(zoneType, deliveryFee)}</dd>
        </div>
        <div className="order-totals-main">
          <dt>{totalIsEstimate ? 'Total estimé' : 'Total'}</dt>
          <dd>{total === null ? 'à confirmer' : formatFcfa(total)}</dd>
        </div>
        <div className="order-totals-upfront">
          <dt>{upfrontLabel(zoneType)}</dt>
          <dd>{upfrontAmount === null ? 'montant confirmé par notre équipe' : formatFcfa(upfrontAmount)}</dd>
        </div>
      </dl>
      <CurrencyNote variant="checkout" totalFcfa={total ?? subtotal} />
    </>
  );
}
