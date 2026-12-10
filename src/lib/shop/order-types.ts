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
  /** Poids estimé du colis (grammes, articles + carton), calculé par le serveur ; seulement pour l'international. Absent ou null = inconnu (« à peser »). */
  parcelWeightGrams?: number | null;
}

export interface OrderCreated extends OrderRecap {
  /** Date d'enregistrement (ISO), imprimée sur le reçu ; absente si la lecture ne la fournit pas. */
  createdAt?: string;
  /** Délai indicatif de la destination (RM-47) : celui de la zone, sinon celui de son type. Absent sur la réponse leurre. */
  deliveryDelay?: DelayRange;
  /** Lien wa.me construit à partir de la commande ENREGISTRÉE ; null si le numéro de la vendeuse n'est pas configuré, s'il s'agit d'une ancienne commande « e-mail seulement », ou si la livraison n'est pas internationale (seul cas où WhatsApp s'ouvre vers la vendeuse : Afrique comme reste du monde). */
  whatsappUrl: string | null;
  /**
   * Commande INTERNATIONALE (zone « international » : Afrique comme reste du monde, 8 déc. 2026) : les frais sont « à confirmer », le paiement en ligne n'est pas
   * proposé, WhatsApp s'ouvre vers la vendeuse avec le message prérempli. Calculé par le serveur à partir de la zone ENREGISTRÉE ; absent = non.
   */
  international?: boolean;
}

export function formatPlaceLabel(zoneType: ZoneTypeValue, city: string, country: string): string {
  return zoneType === 'ABIDJAN' ? `${city} (Abidjan)` : `${city}, ${country}`;
}
