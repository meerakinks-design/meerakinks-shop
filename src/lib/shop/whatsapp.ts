import type { ZoneTypeValue } from '@/lib/constants/order';

/** Numéro utilisable dans un lien wa.me : chiffres seulement, 8 à 15 (format international sans « + »). */
export function toWhatsappDigits(value: string | null | undefined): string | null {
  if (!value) return null;
  if (value.startsWith('email:')) return null; // client « e-mail » : pas de numéro, jamais de lien tiré des chiffres de l'adresse
  const digits = value.replace(/[^\d]/g, '');
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}

export function whatsappLink(number: string | null | undefined, message?: string): string | null {
  const digits = toWhatsappDigits(number);
  if (!digits) return null; // « À configurer » et autres valeurs provisoires : aucun lien
  return message ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}` : `https://wa.me/${digits}`;
}

/**
 * Interrupteur général de la remise de la commande par WhatsApp côté CLIENT (après le téléchargement du reçu, WhatsApp s'ouvre avec le
 * message déjà rédigé). Désactivée pour tout le monde le 5 décembre 2026, puis rétablie pour la commande à livrer hors d'Afrique, et étendue le
 * 8 décembre 2026 à TOUTE commande internationale, Afrique comprise (voir `shouldHandOffToWhatsapp`). Passer à `false` coupe de nouveau toute ouverture automatique.
 */
export const WHATSAPP_HANDOFF_ENABLED = true;

export interface HandoffInput {
  zoneType: ZoneTypeValue;
  /** Le client a choisi l'e-mail (anciennes commandes, avant les deux coordonnées obligatoires) : aucune redirection, quelle que soit la destination. */
  emailOnly: boolean;
}

/**
 * Le client est-il renvoyé vers la vendeuse sur WhatsApp, avec un message prérempli ? Oui seulement si TOUT est vrai :
 *  - la commande est INTERNATIONALE, Afrique comme reste du monde (les frais dépendent du poids et de la destination : la vendeuse les confirme
 *    sur WhatsApp, puis propose le moyen de paiement ; le paiement en ligne SasPay n'est pas proposé) ;
 *  - ce n'est pas une ancienne commande « e-mail seulement » (sans numéro).
 * Abidjan et l'intérieur du pays : jamais ; l'équipe contacte le client elle-même.
 */
export function shouldHandOffToWhatsapp({ zoneType, emailOnly }: HandoffInput): boolean {
  return WHATSAPP_HANDOFF_ENABLED && !emailOnly && zoneType === 'INTERNATIONAL';
}
