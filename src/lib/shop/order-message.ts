import { ORDER_MESSAGE_ASK, ORDER_MESSAGE_ASK_INTERNATIONAL, deliveryFeeText, internationalFeeIndication, internationalTotalIndication } from '@/content/livraison';
import { formatFcfa } from '@/lib/money';
import type { OrderRecap } from '@/lib/shop/order-types';
import { formatKilograms } from '@/lib/shop/shipping-weight';

export interface OrderMessageInput extends OrderRecap {
  storeName: string;
  customerName: string;
  /** Téléphone déjà mis en forme (+225 07 00 00 00 00). */
  phone: string;
  address: string;
  note: string | null;
  /** Acompte annoncé pour une commande à Abidjan (celui de CETTE commande). */
  depositAmount: number;
}

/**
 * Message WhatsApp prérempli (RM-12, §6.4), au format demandé par la cliente (1er décembre 2026) : titres en gras WhatsApp (*…*),
 * puces « - », montants par ligne, récapitulatif et paiement. Fonction pure : le texte est construit à partir de la commande
 * ENREGISTRÉE, jamais du navigateur. Il ne contient jamais le numéro Wave (RM-08).
 */
export function buildOrderMessage(input: OrderMessageInput): string {
  const money = (amount: number | null) => (amount === null ? 'à confirmer' : formatFcfa(amount));
  const oneLine = (value: string) => value.replace(/\s*\n\s*/g, ', ');
  const upfront = input.upfrontAmount;
  const balance = input.total !== null && upfront !== null ? input.total - upfront : null;
  const international = input.zoneType === 'INTERNATIONAL';
  const weight = input.parcelWeightGrams ?? null;
  const payment = international
    ? ['- Paiement intégral avant l’expédition, frais d’expédition compris : montant à confirmer']
    : input.zoneType === 'ABIDJAN'
      ? [`- Acompte à verser pour confirmer : ${money(upfront ?? input.depositAmount)}`, `- Solde à régler à la livraison : ${money(balance)}`]
      : [`- Paiement intégral à régler avant l’expédition : ${money(upfront ?? input.total)}`];
  // Expédition internationale : le poids du colis (calculé par le serveur) et la fourchette indicative, pour que la vendeuse sache ce qu'elle expédie ;
  // les frais et le total restent « à confirmer » tant qu'elle ne les a pas saisis.
  const parcel = international
    ? [
        '*COLIS ET EXPÉDITION*',
        '',
        `- Poids estimé du colis : ${weight === null ? 'à peser' : formatKilograms(weight)}`,
        `- Frais d’expédition indicatifs : ${internationalFeeIndication(weight)} (à confirmer)`,
        '',
      ]
    : [];
  const totalText = international && input.total === null ? `à confirmer (${internationalTotalIndication(input.subtotal, weight)} selon les frais d’expédition)` : money(input.total);
  const lines: string[] = [
    `Bonjour l’équipe ${input.storeName},`,
    '',
    `Je viens de passer ma commande ${input.reference}.`,
    '',
    '*INFORMATIONS CLIENT*',
    '',
    `- Nom : ${input.customerName}`,
    `- Téléphone : ${input.phone}`,
    `- Destination : ${input.placeLabel}`,
    `- Adresse : ${oneLine(input.address)}`,
    ...(input.note ? [`- Note : ${oneLine(input.note)}`] : []),
    '',
    '*MA COMMANDE*',
    '',
    ...input.lines.map((line) => `- ${line.name}${line.quantity > 1 ? ` (× ${line.quantity})` : ''} : ${formatFcfa(line.lineTotal)}`),
    '',
    ...parcel,
    '*RÉCAPITULATIF*',
    '',
    `- Sous-total : ${formatFcfa(input.subtotal)}`,
    `- Livraison : ${deliveryFeeText(input.zoneType, input.deliveryFee, 'à confirmer', weight)}`,
    `- Total : ${totalText}`,
    '',
    '*PAIEMENT*',
    '',
    ...payment,
    '',
    international ? ORDER_MESSAGE_ASK_INTERNATIONAL : ORDER_MESSAGE_ASK,
    '',
    'Merci !',
  ];
  return lines.join('\n');
}
