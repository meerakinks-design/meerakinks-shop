// Téléchargement du reçu (PNG) depuis le back-office : le MÊME ticket que celui reçu par la cliente (receipt-ticket.ts),
// avec, une fois la commande confirmée, le tampon « COMMANDE CONFIRMÉE ». Se fait dans le navigateur : aucun appel réseau.

import type { OrderRecap } from '@/lib/shop/order-types';
import { WALK_IN_PLACE_LABEL } from '@/lib/constants/walk-in';
import { buildTicketModel, downloadBlob, receiptFilename, renderReceipt } from '@/lib/shop/receipt-ticket';
import { buildWalkInTicketModel, isPickupRecap } from '@/lib/shop/walk-in-ticket';

/** Statuts à partir desquels le reçu porte « commande confirmée » (tout sauf en attente ; une commande annulée n'a pas de reçu). */
export const CONFIRMED_RECEIPT_STATUSES = ['CONFIRMED', 'PREPARING', 'SHIPPED', 'DELIVERED'] as const;
export const isConfirmedStatus = (status: string): boolean => (CONFIRMED_RECEIPT_STATUSES as readonly string[]).includes(status);
export const hasReceipt = (status: string): boolean => status !== 'CANCELLED';

export interface AdminReceiptSource {
  reference: string;
  zoneType: OrderRecap['zoneType'];
  shippingCity: string;
  shippingCountry: string;
  subtotal: number;
  deliveryFee: number | null;
  total: number | null;
  upfrontAmount: number | null;
  /** Poids estimé du colis (international) ; absent ailleurs. */
  parcelWeightGrams?: number | null;
  items: { productNameSnapshot: string; variantLabelSnapshot: string | null; unitPriceSnapshot: number; quantity: number; lineTotal: number }[];
}

/** Le récapitulatif de la commande tel que l'admin le connaît (frais et total à jour si la vendeuse les a fixés). */
export function recapFromAdminOrder(order: AdminReceiptSource): OrderRecap {
  return {
    reference: order.reference,
    zoneType: order.zoneType,
    // Vente sur place remise en main propre : pas de commune, ni de livraison.
    placeLabel: order.shippingCity === WALK_IN_PLACE_LABEL ? WALK_IN_PLACE_LABEL : order.zoneType === 'ABIDJAN' ? `${order.shippingCity} (Abidjan)` : `${order.shippingCity}, ${order.shippingCountry}`,
    lines: order.items.map((item) => ({
      name: item.variantLabelSnapshot ? `${item.productNameSnapshot} — ${item.variantLabelSnapshot}` : item.productNameSnapshot,
      quantity: item.quantity,
      unitPrice: item.unitPriceSnapshot,
      lineTotal: item.lineTotal,
    })),
    subtotal: order.subtotal,
    deliveryFee: order.deliveryFee,
    total: order.total,
    upfrontAmount: order.upfrontAmount,
    ...(order.zoneType === 'INTERNATIONAL' ? { parcelWeightGrams: order.parcelWeightGrams ?? null } : {}),
  };
}

/** Dessine le reçu et lance son téléchargement. Renvoie le nom du fichier ; une erreur de dessin ou d'export remonte à l'appelant. */
export async function downloadAdminReceipt(recap: OrderRecap, options: { shopName?: string | undefined; issuedAt: Date; confirmed: boolean; paidAmount?: number | null | undefined }): Promise<string> {
  if (recap.lines.length === 0) throw new Error('Aucun article : pas de reçu.');
  // Vente remise en main propre : le ticket de la vente sur place (sans livraison ni étapes), avec ce qui a été encaissé.
  const pickup = isPickupRecap(recap);
  const rendered = await renderReceipt(pickup ? buildWalkInTicketModel(recap, options) : buildTicketModel(recap, options));
  const filename = receiptFilename(recap.reference, options.confirmed, pickup && Number(options.paidAmount) > 0);
  downloadBlob(rendered.download, filename);
  return filename;
}
