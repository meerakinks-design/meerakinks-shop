import { DELIVERY_STATUS_LABELS, PAYMENT_STATUS_EMOJI, PAYMENT_STATUS_LABELS, type DeliveryStatusValue, type PaymentStatusValue } from '@/lib/constants/order-status';
import { nextMove } from '@/lib/shop/order-next-move';

// Les statuts se distinguent par le libellé, la bordure et l'intensité (palette de la charte : pas de rouge ni de vert
// ajoutés). Du plus discret (terminé ou annulé) au plus appuyé (en cours de route).
const DELIVERY_CLASS: Record<DeliveryStatusValue, string> = {
  PENDING: 'badge-warn',
  CONFIRMED: 'badge-outline',
  PREPARING: 'badge-outline',
  SHIPPED: 'badge-solid',
  DELIVERED: 'badge-ok',
  CANCELLED: 'badge-void',
};

const PAYMENT_CLASS: Record<PaymentStatusValue, string> = {
  TO_CONFIRM: 'badge-warn',
  DEPOSIT_DUE: 'badge-warn',
  DEPOSIT_PAID: 'badge-outline',
  PARTIALLY_PAID: 'badge-outline',
  PAID: 'badge-ok',
  REFUNDED: 'badge-solid',
  CANCELLED: 'badge-void',
};

export function DeliveryBadge({ status }: { status: DeliveryStatusValue }) {
  return <span className={`badge ${DELIVERY_CLASS[status]}`}>{DELIVERY_STATUS_LABELS[status]}</span>;
}

/** L'emoji est décoratif (aria-hidden) : le libellé dit déjà tout aux lecteurs d'écran. */
export function PaymentBadge({ status }: { status: PaymentStatusValue }) {
  return (
    <span className={`badge ${PAYMENT_CLASS[status]}`}>
      <span className="status-emoji" aria-hidden="true">
        {PAYMENT_STATUS_EMOJI[status]}
      </span>
      {PAYMENT_STATUS_LABELS[status]}
    </span>
  );
}

/** « Prochain mouvement » de la vendeuse, à placer DEVANT les badges de statut. Rien à afficher quand la commande est terminée. */
export function NextMove({ deliveryStatus, paymentStatus }: { deliveryStatus: DeliveryStatusValue; paymentStatus: PaymentStatusValue }) {
  const move = nextMove(deliveryStatus, paymentStatus);
  if (!move) return null;
  return (
    <span className="next-move" title={move.hint}>
      <span className="next-move-tag">Prochain mouvement</span>
      <strong>{move.label}</strong>
    </span>
  );
}
