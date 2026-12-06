// « Prochain mouvement » de la vendeuse, affiché devant les statuts d'une commande (tableau de bord, liste, fiche). Fonction PURE.
// Le parcours : En attente → confirmer ; Confirmée → expédier ou livrer ; une fois parti → demander au client s'il a bien reçu (e-mail ou WhatsApp),
// puis confirmer la livraison depuis le site. Une commande terminée (livrée et réglée, ou annulée sans argent à rendre) n'a plus de mouvement.
import type { DeliveryStatusValue, PaymentStatusValue } from '@/lib/constants/order-status';

export interface NextMove {
  /** Court : tient dans une pastille, devant les badges. */
  label: string;
  /** Une phrase de plus, en infobulle. */
  hint: string;
}

const MONEY_IN: readonly PaymentStatusValue[] = ['DEPOSIT_PAID', 'PARTIALLY_PAID', 'PAID'];

export function nextMove(deliveryStatus: DeliveryStatusValue, paymentStatus: PaymentStatusValue): NextMove | null {
  switch (deliveryStatus) {
    case 'PENDING':
      return { label: 'Confirmer la commande', hint: 'Vérifie la commande puis confirme-la : le client est prévenu et le reçu confirmé est prêt.' };
    case 'CONFIRMED':
      return { label: 'Préparer, puis expédier ou livrer', hint: 'Passe la commande en préparation, puis marque-la « en livraison » quand elle part.' };
    case 'PREPARING':
      return { label: 'Expédier ou livrer', hint: 'Marque la commande « en livraison » dès qu’elle part chez le client ou chez le livreur.' };
    case 'SHIPPED':
      return {
        label: 'Confirmer la livraison ou l’expédition',
        hint: 'Demande au client s’il a bien reçu sa commande, par e-mail ou WhatsApp. S’il dit oui, confirme la livraison sur le site.',
      };
    case 'DELIVERED':
      return paymentStatus === 'PAID' || paymentStatus === 'REFUNDED' || paymentStatus === 'CANCELLED'
        ? null
        : { label: 'Encaisser le solde', hint: 'La commande est livrée mais pas entièrement payée : enregistre le paiement restant.' };
    case 'CANCELLED':
      return MONEY_IN.includes(paymentStatus) ? { label: 'Rembourser le client', hint: 'Commande annulée : de l’argent a déjà été encaissé, enregistre le remboursement.' } : null;
  }
}
