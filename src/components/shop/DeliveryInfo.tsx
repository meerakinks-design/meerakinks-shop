'use client';

import { useState } from 'react';
import Link from 'next/link';
import { DELIVERY_FEE_LABELS, DELIVERY_FEES_FROM_NOTE, PAYMENT_FOLLOW_UP, PAYMENT_OUTSIDE, deliveryFeeFrom, paymentAbidjan } from '@/content/livraison';
import { ZONE_TYPES, type ZoneTypeValue } from '@/lib/constants/order';
import { PUBLIC_ROUTES } from '@/lib/constants/routes';

const CHOICES: Record<ZoneTypeValue, string> = { ABIDJAN: 'Abidjan', INTERIOR: 'Intérieur du pays', INTERNATIONAL: 'International' };

/**
 * Accordéon « Infos livraison et expéditions » du panier (même habillage que la FAQ). Le client indique où il se trouve et le texte
 * suit : à Abidjan l'acompte et la livraison « à partir de 1 000 FCFA », à l'intérieur l'expédition « à partir de 2 500 FCFA »,
 * à l'international « à partir de 6 000 FCFA » (paiement intégral avant expédition). Ce sont des repères : le total du panier reste
 * « À confirmer » et l'équipe donne le montant définitif sur WhatsApp. « En savoir plus » mène à la page Aide, section « Organisation des livraisons ».
 */
export function DeliveryInfo({ depositAmount, onNavigate }: { depositAmount: number; onNavigate?: () => void }) {
  const [zone, setZone] = useState<ZoneTypeValue>('ABIDJAN');
  return (
    <div className="faq-list cart-info" data-rise="">
      <details>
        <summary>Infos livraison et expéditions</summary>
        <div className="cart-zone-pills" role="group" aria-label="Où livrer ?">
          {ZONE_TYPES.map((type) => (
            <button key={type} type="button" className="cart-zone-pill" aria-pressed={zone === type} onClick={() => setZone(type)}>
              {CHOICES[type]}
            </button>
          ))}
        </div>
        <p className="cart-zone-fee" aria-live="polite">
          <strong>{DELIVERY_FEE_LABELS[zone]}</strong>
          <span>{deliveryFeeFrom(zone)}</span>
        </p>
        <p>{zone === 'ABIDJAN' ? paymentAbidjan(depositAmount) : PAYMENT_OUTSIDE}</p>
        <p>{PAYMENT_FOLLOW_UP}</p>
        <p>{DELIVERY_FEES_FROM_NOTE}</p>
        <p className="cart-info-more">
          <Link className="link-button" href={PUBLIC_ROUTES.helpDelivery} onClick={onNavigate}>
            En savoir plus
          </Link>
        </p>
      </details>
    </div>
  );
}
