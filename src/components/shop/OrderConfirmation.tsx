import Link from 'next/link';
import { ORDER_THANKS } from '@/content/livraison';
import { PUBLIC_ROUTES } from '@/lib/constants/routes';
import { formatFcfa } from '@/lib/money';
import { deliveryNoticeLines, type DeliveryNotes } from '@/lib/shop/delivery-delay';
import { WHATSAPP_HANDOFF_ENABLED } from '@/lib/shop/whatsapp';
import type { OrderCreated, OrderRecap } from '@/lib/shop/order-types';
import { OrderNotice, OrderTotals } from './OrderSummary';
import { PayOnline } from './PayOnline';
import { PaymentReceivedProvider } from './PaymentReceivedProvider';
import { ReceiptPrinter } from './ReceiptPrinter';

/**
 * Confirmation d'une commande ENREGISTRÉE (§6.4). Plus de bouton WhatsApp : dès que le reçu est téléchargé, le reçu ouvre tout
 * seul WhatsApp (2 s plus tard) avec le message déjà rédigé à partir de la commande en base ; le client n'a plus qu'à l'envoyer
 * (action manuelle, RM-36). Un paiement n'est présenté comme reçu qu'une fois vérifié auprès du prestataire et enregistré (RM-10) : le reçu passe alors à « PAIEMENT REÇU ».
 */
export function OrderConfirmation({
  order,
  depositAmount,
  storeName,
  deliveryNotes,
  variant = 'page',
  onContinue,
  returnedFromPayment = false,
}: {
  order: OrderCreated;
  depositAmount: number;
  storeName?: string;
  /** Précisions de la vendeuse sur les délais (réglages de livraison). */
  deliveryNotes?: DeliveryNotes;
  /** `page` : page /commande/confirmation (titre h1). `modal` : même contenu dans le modal de droite (titre porté par l'en-tête du modal). */
  variant?: 'page' | 'modal';
  /** Modal : appelé par « Continuer mes achats » pour fermer avant de changer de page. */
  onContinue?: () => void;
  /** Page : le client revient de la page de paiement en ligne (`?paiement=retour`) ; on attend la confirmation vérifiée, jamais sur la seule redirection. */
  returnedFromPayment?: boolean;
}) {
  const inModal = variant === 'modal';
  // Désactivé : pas d'ouverture automatique de WhatsApp, pas de lien ; l'équipe contacte le client (voir WHATSAPP_HANDOFF_ENABLED).
  const whatsappUrl = WHATSAPP_HANDOFF_ENABLED ? order.whatsappUrl : null;
  // Le reçu n'a besoin que du récapitulatif, plus le lien WhatsApp qu'il ouvre après le téléchargement.
  const receipt: OrderRecap = {
    reference: order.reference,
    zoneType: order.zoneType,
    placeLabel: order.placeLabel,
    lines: order.lines,
    subtotal: order.subtotal,
    deliveryFee: order.deliveryFee,
    total: order.total,
    upfrontAmount: order.upfrontAmount,
  };
  return (
    <PaymentReceivedProvider>
      <article className={inModal ? 'order-confirmation is-modal' : 'container order-confirmation'}>
        {inModal ? null : <h1>{ORDER_THANKS}</h1>}
        <p>
          Votre référence : <strong className="order-reference">{order.reference}</strong>. Gardez-la, elle vous sera utile pour toute question.
        </p>

        <ReceiptPrinter order={receipt} shopName={storeName} issuedAt={order.createdAt} whatsappUrl={whatsappUrl} autoDownloadPaid={returnedFromPayment} />

        <section aria-labelledby="order-recap-title" className="order-recap">
          <h2 id="order-recap-title">Récapitulatif</h2>
          <ul className="order-lines">
            {order.lines.map((line, index) => (
              <li key={`${line.name}-${index}`}>
                <span>
                  {line.quantity} × {line.name}
                </span>
                <span>{formatFcfa(line.lineTotal)}</span>
              </li>
            ))}
          </ul>
          <p className="help-text">Livraison : {order.placeLabel}</p>
          {order.deliveryDelay &&
            deliveryNoticeLines(order.deliveryDelay, deliveryNotes).map((line) => (
              <p key={line} className="help-text">
                {line}
              </p>
            ))}
          <OrderTotals subtotal={order.subtotal} deliveryFee={order.deliveryFee} total={order.total} upfrontAmount={order.upfrontAmount} zoneType={order.zoneType} />
        </section>

        <PayOnline reference={order.reference} returnedFromPayment={returnedFromPayment} />

        <section aria-labelledby="order-next-title" className="order-next">
          <h2 id="order-next-title">Et maintenant ?</h2>
          {order.contactChannel === 'EMAIL' ? (
            <p>Vous avez choisi l’e-mail : aucun WhatsApp ne s’ouvre. Un e-mail de confirmation vous est envoyé, notre équipe est prévenue et vous écrira à l’adresse indiquée dans votre commande.</p>
          ) : whatsappUrl ? (
            <>
              <p>Votre reçu se télécharge, puis WhatsApp s’ouvre tout seul avec votre commande : le message est déjà rédigé, il ne reste qu’à l’envoyer à notre équipe.</p>
            </>
          ) : (
            <p>L’équipe vous contactera sur WhatsApp, au numéro indiqué dans votre commande.</p>
          )}
          <OrderNotice zoneType={order.zoneType} depositAmount={depositAmount} />
        </section>

        <p>
          <Link className="btn btn-quiet" href={PUBLIC_ROUTES.shop} {...(onContinue ? { onClick: onContinue } : {})}>
            Continuer mes achats
          </Link>
        </p>
      </article>
    </PaymentReceivedProvider>
  );
}
