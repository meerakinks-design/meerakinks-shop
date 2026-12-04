'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  DELIVERY_FEE_LABELS,
  DELIVERY_FEES_NOTE,
  ORDER_NOTICE_CONFIRMATION_INTRO,
  ORDER_NOTICE_CONFIRMATION_STEPS,
  ORDER_NOTICE_OUTSIDE,
  PAYMENT_FOLLOW_UP,
  PAYMENT_GRID_HEAD,
  ZONE_SHORT_LABELS,
  deliveryFeeDisplay,
  orderNoticeAbidjan,
  paymentGrid,
} from '@/content/livraison';
import { ZONE_TYPES, type ZoneTypeValue } from '@/lib/constants/order';
import { PUBLIC_ROUTES } from '@/lib/constants/routes';

interface DeliveryInfoProps {
  depositAmount: number;
  /** Fermeture du panier avant d'aller sur la page Aide. */
  onNavigate?: () => void;
  /** Zone affichée, pilotée de l'extérieur : le panier la garde pour afficher les frais, le formulaire de commande la tient du choix du client. */
  zone?: ZoneTypeValue;
  /** Présent : l'accordéon propose ses pastilles Abidjan / Intérieur / International (panier). Absent : la zone suit le formulaire, sans pastilles. */
  onZoneChange?: (zone: ZoneTypeValue) => void;
  /** Ouvert d'emblée : le formulaire de commande doit montrer la note de paiement AVANT la validation (RM-11). */
  defaultOpen?: boolean;
  /** « En savoir plus » mène à la page Aide : masqué dans le formulaire de commande, pour ne pas en faire sortir le client. */
  showMore?: boolean;
}

/**
 * Accordéon « Infos livraison et expéditions » (même habillage que la FAQ), utilisé dans le panier ET dans le formulaire de commande.
 * Le contenu suit la zone : le prix de la livraison (« à partir de » à Abidjan, fixe ailleurs), la grille « Zone / Paiement demandé » avec la ligne de la zone en
 * évidence, puis les instructions de cette zone (acompte à Abidjan, paiement intégral avant expédition ailleurs).
 */
export function DeliveryInfo({ depositAmount, onNavigate, zone: controlledZone, onZoneChange, defaultOpen = false, showMore = true }: DeliveryInfoProps) {
  const [ownZone, setOwnZone] = useState<ZoneTypeValue>('ABIDJAN');
  const zone = controlledZone ?? ownZone;
  const showPills = controlledZone === undefined || onZoneChange !== undefined;
  const chooseZone = (next: ZoneTypeValue) => {
    setOwnZone(next);
    onZoneChange?.(next);
  };
  return (
    <div className="faq-list cart-info" data-rise="">
      <details {...(defaultOpen ? { open: true } : {})}>
        <summary>Infos livraison et expéditions</summary>
        {showPills && (
          <div className="cart-zone-pills" role="group" aria-label="Où livrer ?">
            {ZONE_TYPES.map((type) => (
              <button key={type} type="button" className="cart-zone-pill" aria-pressed={zone === type} onClick={() => chooseZone(type)}>
                {ZONE_SHORT_LABELS[type]}
              </button>
            ))}
          </div>
        )}
        <p className="cart-zone-fee" aria-live="polite">
          <strong>{DELIVERY_FEE_LABELS[zone]}</strong>
          <span>{deliveryFeeDisplay(zone)}</span>
        </p>
        <table className="pay-grid">
          <thead>
            <tr>
              <th scope="col">{PAYMENT_GRID_HEAD.zone}</th>
              <th scope="col">{PAYMENT_GRID_HEAD.payment}</th>
            </tr>
          </thead>
          <tbody>
            {paymentGrid(depositAmount).map((row) => (
              <tr key={row.type} className={row.type === zone ? 'is-selected' : undefined} {...(row.type === zone ? { 'aria-current': 'true' as const } : {})}>
                <th scope="row">{row.zone}</th>
                <td>{row.payment}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>{zone === 'ABIDJAN' ? orderNoticeAbidjan(depositAmount) : ORDER_NOTICE_OUTSIDE}</p>
        <p>{DELIVERY_FEES_NOTE}</p>
        <p>{ORDER_NOTICE_CONFIRMATION_INTRO}</p>
        <ul className="pay-steps">
          {ORDER_NOTICE_CONFIRMATION_STEPS.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ul>
        <p>{PAYMENT_FOLLOW_UP}</p>
        {showMore && (
          <p className="cart-info-more">
            <Link className="link-button" href={PUBLIC_ROUTES.helpDelivery} {...(onNavigate ? { onClick: onNavigate } : {})}>
              En savoir plus
            </Link>
          </p>
        )}
      </details>
    </div>
  );
}
