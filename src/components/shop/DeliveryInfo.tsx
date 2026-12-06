'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  DELIVERY_GRID_HEAD,
  DELIVERY_INFO_COMMON,
  DELIVERY_INFO_TITLE,
  ZONE_SHORT_LABELS,
  deliveryGrid,
  deliveryZoneInfo,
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
 * Accordéon « Infos livraison et expéditions » (même habillage que la FAQ), utilisé dans le panier, la fiche produit ET le formulaire de commande.
 * Ordre du contenu : les pastilles de zone (panier), puis la GRILLE « Zone / Frais / Paiement demandé » avec la ligne de la zone en évidence,
 * puis le TEXTE en dessous, rangé par rubrique : la rubrique de la zone (Abidjan, intérieur du pays ou international), « Paiement et suivi »,
 * « Moyens de paiement ». Les textes et les montants viennent de `content/livraison.ts` (source unique).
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
        <summary>{DELIVERY_INFO_TITLE}</summary>
        {showPills && (
          <div className="cart-zone-pills" role="group" aria-label="Où livrer ?">
            {ZONE_TYPES.map((type) => (
              <button key={type} type="button" className="cart-zone-pill" aria-pressed={zone === type} onClick={() => chooseZone(type)}>
                {ZONE_SHORT_LABELS[type]}
              </button>
            ))}
          </div>
        )}
        <table className="pay-grid">
          <thead>
            <tr>
              <th scope="col">{DELIVERY_GRID_HEAD.zone}</th>
              <th scope="col">{DELIVERY_GRID_HEAD.fee}</th>
              <th scope="col">{DELIVERY_GRID_HEAD.payment}</th>
            </tr>
          </thead>
          <tbody>
            {deliveryGrid(depositAmount).map((row) => (
              <tr key={row.type} className={row.type === zone ? 'is-selected' : undefined} {...(row.type === zone ? { 'aria-current': 'true' as const } : {})}>
                <th scope="row">{row.zone}</th>
                <td>{row.fee}</td>
                <td>{row.payment}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {[deliveryZoneInfo(zone, depositAmount), ...DELIVERY_INFO_COMMON].map((section) => (
          <section key={section.title} className="cart-info-section" aria-label={section.title}>
            <h3>{section.title}</h3>
            {section.paragraphs.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </section>
        ))}
        {showMore && (
          <p className="cart-info-more">
            <Link className="link-button" href={PUBLIC_ROUTES.helpDelivery} {...(onNavigate ? { onClick: onNavigate, replace: true } : {})}>
              En savoir plus
            </Link>
          </p>
        )}
      </details>
    </div>
  );
}
