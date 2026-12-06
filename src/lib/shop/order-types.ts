import type { ZoneTypeValue } from '@/lib/constants/order';
import type { DelayRange } from '@/lib/shop/delivery-delay';

// Contrat partagé entre POST /api/v1/orders, la page de confirmation et le message WhatsApp.

export interface OrderRecapLine {
  name: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface OrderRecap {
  reference: string;
  zoneType: ZoneTypeValue;
  /** Destination lisible : « Cocody (Abidjan) », « Bouaké, Côte d’Ivoire »… */
  placeLabel: string;
  lines: OrderRecapLine[];
  subtotal: number;
  /** null = frais à confirmer. */
  deliveryFee: number | null;
  /** null tant que les frais ne sont pas fixés : jamais de total inventé (RM-03). */
  total: number | null;
  /** Montant à régler pour confirmer : acompte (Abidjan) ou paiement intégral ; null tant que non déterminé. */
  upfrontAmount: number | null;
}

export interface OrderCreated extends OrderRecap {
  /** Date d'enregistrement (ISO), imprimée sur le reçu ; absente si la lecture ne la fournit pas. */
  createdAt?: string;
  /** Délai indicatif de la destination (RM-47) : celui de la zone, sinon celui de son type. Absent sur la réponse leurre. */
  deliveryDelay?: DelayRange;
  /** Lien wa.me construit à partir de la commande ENREGISTRÉE ; null si le numéro de la vendeuse n'est pas configuré, s'il s'agit d'une ancienne commande « e-mail seulement », ou si la livraison n'est pas hors d'Afrique (seul cas où WhatsApp s'ouvre vers la vendeuse). */
  whatsappUrl: string | null;
  /**
   * Commande à livrer HORS d'Afrique (zone « international » et pays non africain) : le paiement en ligne n'est pas proposé, la vendeuse
   * indique au client les moyens de paiement disponibles. Calculé par le serveur à partir du pays ENREGISTRÉ ; absent = non.
   */
  outsideAfrica?: boolean;
}

export function formatPlaceLabel(zoneType: ZoneTypeValue, city: string, country: string): string {
  return zoneType === 'ABIDJAN' ? `${city} (Abidjan)` : `${city}, ${country}`;
}
