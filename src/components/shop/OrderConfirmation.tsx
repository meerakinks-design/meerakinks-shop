import Link from 'next/link';
import { CONFIRMATION_NEXT, ORDER_THANKS } from '@/content/livraison';
import { PUBLIC_ROUTES } from '@/lib/constants/routes';
import { formatFcfa } from '@/lib/money';
import { deliveryNoticeLines, type DeliveryNotes } from '@/lib/shop/delivery-delay';
import { WHATSAPP_HANDOFF_ENABLED } from '@/lib/shop/whatsapp';
import type { OrderCreated, OrderRecap } from '@/lib/shop/order-types';
import { FeedbackInvite } from './FeedbackInvite';
import { OrderTotals } from './OrderSummary';
import { PayOnline } from './PayOnline';
import { PaymentReceivedProvider } from './PaymentReceivedProvider';
import { ReceiptPrinter } from './ReceiptPrinter';

/**
 * Confirmation d'une commande ENREGISTRÉE (§6.4). WhatsApp ne s'ouvre tout seul que pour une commande à livrer HORS d'Afrique (décision du
 * 5 décembre 2026) : une fois le reçu téléchargé, le reçu ouvre la conversation avec la vendeuse (2 s plus tard), message déjà rédigé à
 * partir de la commande en base, qui lui demande de proposer les moyens de paiement disponibles ; le client n'a plus qu'à l'envoyer (action
 * manuelle, RM-36). Partout ailleurs (Abidjan, intérieur du pays, Afrique) : aucune ouverture ; le client a donné son e-mail (confirmation
 * puis un e-mail à chaque étape) ET son numéro WhatsApp (l'équipe ne l'utilise qu'en cas de souci). Le serveur décide (`whatsappUrl` est null
 * dans ces cas) ; cette page ne fait que l'afficher. Un paiement n'est présenté comme reçu qu'une fois vérifié auprès du prestataire et
 * enregistré (RM-10) : le reçu passe alors à « PAIEMENT REÇU ».
 */
export function OrderConfirmation({
  order,
  storeName,
  deliveryNotes,
  variant = 'page',
  onContinue,
  returnedFromPayment = false,
}: {
  order: OrderCreated;
  /** Gardé pour les appelants existants : la boîte « Paiement et livraison » (qui l'utilisait) a été retirée de la confirmation. */
  depositAmount?: number;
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
  // Le serveur ne fournit le lien que pour une expédition internationale (Afrique comprise) ; la page le revérifie ici
  // (une commande gardée dans l'onglet avant ce changement n'a pas le champ : aucun lien), et l'interrupteur général le coupe aussi.
  const international = order.international === true;
  const whatsappUrl = WHATSAPP_HANDOFF_ENABLED && international ? order.whatsappUrl : null;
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
    parcelWeightGrams: order.parcelWeightGrams ?? null,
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
          {/* Destination et délai dans un bloc à part : ils ne s'intercalent plus entre les articles et les totaux. */}
          <div className="order-delivery">
            <p className="order-delivery-place">
              <span>Livraison</span>
              <strong>{order.placeLabel}</strong>
            </p>
            {order.deliveryDelay &&
              deliveryNoticeLines(order.deliveryDelay, deliveryNotes).map((line) => (
                <p key={line} className="help-text">
                  {line}
                </p>
              ))}
          </div>
          <OrderTotals subtotal={order.subtotal} deliveryFee={order.deliveryFee} total={order.total} upfrontAmount={order.upfrontAmount} zoneType={order.zoneType} parcelWeightGrams={order.parcelWeightGrams ?? null} />
        </section>

        <PayOnline reference={order.reference} returnedFromPayment={returnedFromPayment} />

        <section aria-labelledby="order-next-title" className="order-next">
          <h2 id="order-next-title">Et maintenant ?</h2>
          {international ? (
            <>
              <p>{whatsappUrl ? CONFIRMATION_NEXT.international.handoff : CONFIRMATION_NEXT.international.noLink}</p>
              <p>{CONFIRMATION_NEXT.international.payment}</p>
            </>
          ) : (
            <p>{CONFIRMATION_NEXT.standard}</p>
          )}
        </section>

        <FeedbackInvite reference={order.reference} />

        <p>
          <Link className="btn btn-quiet" href={PUBLIC_ROUTES.shop} {...(onContinue ? { onClick: onContinue } : {})}>
            Continuer mes achats
          </Link>
        </p>
      </article>
    </PaymentReceivedProvider>
  );
}
