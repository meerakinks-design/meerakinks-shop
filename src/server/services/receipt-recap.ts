import type { OrderRecap } from '@/lib/shop/order-types';
import { formatPlaceLabel } from '@/lib/shop/order-types';
import { buildTicketModel, type TicketModel } from '@/lib/shop/receipt-ticket';
import type { ReceiptData } from '@/server/services/receipt.service';

// Le reçu figé de la commande (RM-24) → le MÊME modèle de ticket que celui dessiné dans le navigateur de la cliente.
// Aucune donnée personnelle dans le ticket (ni nom, ni téléphone, ni adresse précise) : seule la destination (ville, pays) y figure.

export function recapFromReceiptData(reference: string, receipt: ReceiptData): OrderRecap {
  return {
    reference,
    zoneType: receipt.delivery.zoneType,
    placeLabel: formatPlaceLabel(receipt.delivery.zoneType, receipt.delivery.city, receipt.delivery.country),
    lines: receipt.lines.map((line) => ({ name: line.name, quantity: line.quantity, unitPrice: line.unitPrice, lineTotal: line.lineTotal })),
    subtotal: receipt.amounts.subtotal,
    deliveryFee: receipt.amounts.deliveryFee,
    total: receipt.amounts.total,
    upfrontAmount: receipt.amounts.upfrontAmount,
    // Expédition internationale : le poids estimé du colis figure sur le ticket (lot du 9 déc. 2026).
    ...(receipt.delivery.zoneType === 'INTERNATIONAL' ? { parcelWeightGrams: receipt.delivery.parcelWeightGrams ?? null } : {}),
  };
}

export function ticketModelFromReceiptData(reference: string, receipt: ReceiptData, storeName: string): TicketModel {
  return buildTicketModel(recapFromReceiptData(reference, receipt), { shopName: storeName, issuedAt: new Date(receipt.issuedAt) });
}
