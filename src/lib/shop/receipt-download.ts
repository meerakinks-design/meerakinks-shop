// Téléchargement du reçu (PNG) depuis le back-office : le MÊME ticket que celui reçu par la cliente (receipt-ticket.ts),
// avec, une fois la commande confirmée, le tampon « COMMANDE CONFIRMÉE ». Se fait dans le navigateur : aucun appel réseau.

import type { OrderRecap } from '@/lib/shop/order-types';
import { buildTicketModel, downloadBlob, receiptFilename, renderReceipt } from '@/lib/shop/receipt-ticket';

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
  items: { productNameSnapshot: string; variantLabelSnapshot: string | null; unitPriceSnapshot: number; quantity: number; lineTotal: number }[];
}

/** Le récapitulatif de la commande tel que l'admin le connaît (frais et total à jour si la vendeuse les a fixés). */
export function recapFromAdminOrder(order: AdminReceiptSource): OrderRecap {
  return {
    reference: order.reference,
    zoneType: order.zoneType,
    placeLabel: order.zoneType === 'ABIDJAN' ? `${order.shippingCity} (Abidjan)` : `${order.shippingCity}, ${order.shippingCountry}`,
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
  };
}

/** Dessine le reçu et lance son téléchargement. Renvoie le nom du fichier ; une erreur de dessin ou d'export remonte à l'appelant. */
export async function downloadAdminReceipt(recap: OrderRecap, options: { shopName?: string | undefined; issuedAt: Date; confirmed: boolean }): Promise<string> {
  if (recap.lines.length === 0) throw new Error('Aucun article : pas de reçu.');
  const rendered = await renderReceipt(buildTicketModel(recap, options));
  const filename = receiptFilename(recap.reference, options.confirmed);
  downloadBlob(rendered.download, filename);
  return filename;
}
