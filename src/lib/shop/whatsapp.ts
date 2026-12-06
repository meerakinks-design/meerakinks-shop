import type { ZoneTypeValue } from '@/lib/constants/order';
import { isOutsideAfrica } from '@/lib/shop/destination-region';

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
 * message déjà rédigé). Désactivée pour tout le monde le 5 décembre 2026, puis rétablie le même jour pour UN seul cas : la commande à
 * livrer HORS d'Afrique (voir `shouldHandOffToWhatsapp`). Passer à `false` coupe de nouveau toute ouverture automatique.
 */
export const WHATSAPP_HANDOFF_ENABLED = true;

export interface HandoffInput {
  zoneType: ZoneTypeValue;
  /** Pays de destination (zone « international ») ; ignoré pour Abidjan et l'intérieur du pays. */
  country: string | null | undefined;
  /** Le client a choisi l'e-mail : aucune redirection, quelle que soit la destination. */
  emailOnly: boolean;
}

/**
 * Le client est-il renvoyé vers la vendeuse sur WhatsApp, avec un message prérempli ? Oui seulement si TOUT est vrai :
 *  - il livre hors d'Afrique (le prestataire de paiement en ligne ne sait pas encaisser son paiement : la vendeuse lui propose un moyen) ;
 *  - il n'a pas choisi l'e-mail comme moyen de contact.
 * Abidjan et l'intérieur du pays : jamais ; l'équipe contacte le client elle-même.
 */
export function shouldHandOffToWhatsapp({ zoneType, country, emailOnly }: HandoffInput): boolean {
  return WHATSAPP_HANDOFF_ENABLED && !emailOnly && isOutsideAfrica(zoneType, country);
}
