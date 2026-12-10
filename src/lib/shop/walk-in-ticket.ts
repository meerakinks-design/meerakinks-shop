import { RECEIPT_PAID_TEXT, RECEIPT_TEXT, upfrontLabel } from '@/content/receipt';
import type { ZoneTypeValue } from '@/lib/constants/order';
import type { PaymentKindValue } from '@/lib/constants/payment';
import { WALK_IN_PLACE_LABEL } from '@/lib/constants/walk-in';
import type { OrderRecap } from '@/lib/shop/order-types';
import { buildTicketModel, type TicketModel } from '@/lib/shop/receipt-ticket';

// Ticket d'une VENTE SUR PLACE : le même ticket (même dessin, même format POS-58) que celui de la cliente, avec les lignes qui n'ont pas de sens
// en boutique retirées. Remise en main propre : seulement TOTAL, paiement reçu et reste à régler, et plus d'« étapes suivantes ».
// Avec livraison ou expédition : sous-total, frais, TOTAL, paiement reçu, reste à régler (l'acompte « pour confirmer » n'a pas de sens ici).
// Aucune donnée personnelle sur le ticket : le nom et le téléphone restent dans l'onglet Clients.

export const isPickupRecap = (recap: Pick<OrderRecap, 'placeLabel'>): boolean => recap.placeLabel === WALK_IN_PLACE_LABEL;

export function buildWalkInTicketModel(
  recap: OrderRecap,
  options: { shopName?: string | undefined; issuedAt: Date; paidAmount?: number | null | undefined },
): TicketModel {
  const base = buildTicketModel(recap, { ...options, confirmed: true });
  const pickup = isPickupRecap(recap);
  const keep = (label: string): boolean => {
    if (label === upfrontLabel(recap.zoneType)) return false;
    if (!pickup) return true;
    return label === RECEIPT_TEXT.totalLabel || label === RECEIPT_PAID_TEXT.receivedLabel || label === RECEIPT_PAID_TEXT.remainingLabel;
  };
  return {
    ...base,
    totals: base.totals.filter((row) => keep(row.label)),
    ...(pickup ? { stepsIntro: '', steps: [] } : {}),
  };
}

/** Texte de contrôle affiché à la vendeuse sous le ticket. */
export const walkInSummary = (recap: OrderRecap, paidAmount: number): { total: number; remaining: number } => {
  const total = recap.total ?? recap.subtotal;
  return { total, remaining: Math.max(total - paidAmount, 0) };
};

/** Type de l'encaissement : intégral s'il couvre le total ; sinon acompte (Abidjan) ou solde (ailleurs), comme le registre des paiements le demande. */
export function paymentKindFor(zoneType: ZoneTypeValue, amount: number, total: number): PaymentKindValue {
  if (amount >= total) return 'FULL';
  return zoneType === 'ABIDJAN' ? 'DEPOSIT' : 'BALANCE';
}
