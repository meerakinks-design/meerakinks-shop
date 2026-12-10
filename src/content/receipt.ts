import type { ZoneTypeValue } from '@/lib/constants/order';

// Textes du reçu de commande (ticket de caisse téléchargeable en PNG) et de son animation.
// Règles du cahier : un paiement n'est JAMAIS présenté comme reçu (RM-10, RM-25), sauf sur la version « paiement reçu » (RECEIPT_PAID_TEXT),
// produite seulement après un paiement VÉRIFIÉ auprès du prestataire et enregistré par le site ; le pied du reçu
// rappelle que ce n'est pas une facture (P-35, RM-26). Les modalités de paiement et les étapes
// suivantes viennent de content/livraison.ts : une seule source (RM-41).

export const RECEIPT_TEXT = {
  title: 'REÇU DE COMMANDE',
  referenceLabel: 'Commande',
  deliveryLabel: 'Livraison',
  subtotalLabel: 'Sous-total',
  deliveryFeeLabel: 'Frais de livraison',
  /** International : poids du colis calculé par le serveur (kg), ligne ajoutée avant les frais. */
  parcelWeightLabel: 'Poids estimé du colis',
  totalLabel: 'TOTAL',
  toConfirm: 'à confirmer',
  stamp: 'PAIEMENT EN ATTENTE',
  stampNote: 'Commande enregistrée, en attente de confirmation.',
  // Version « confirmée » : remise par l'équipe après confirmation depuis le back-office. Elle ne dit toujours pas qu'un paiement est reçu (RM-10).
  confirmedStamp: 'COMMANDE CONFIRMÉE',
  confirmedStampNote: 'Commande prise en charge par notre équipe.',
  confirmedStepsIntro: 'Et maintenant :',
  confirmedSteps: ['Notre équipe vous précise le paiement et la livraison.', 'Les délais de livraison sont indicatifs.'],
  /** P-35, mot pour mot. */
  footer: 'Reçu de commande — ne constitue pas une facture.',
  /** Marque affichée si le nom de la boutique n'est pas transmis. */
  fallbackShopName: 'Ma commande',
  section: 'Votre reçu de commande',
  downloadCta: 'Télécharger mon reçu (PNG)',
  adminDownloadCta: 'Télécharger le reçu (PNG)',
  adminDownloadConfirmedCta: 'Télécharger le reçu confirmé (PNG)',
  downloaded: 'Votre reçu a été téléchargé sur votre appareil.',
  /** Après le téléchargement automatique : WhatsApp s'ouvre tout seul au bout de 2 secondes. */
  redirecting: 'Votre reçu est téléchargé. WhatsApp s’ouvre dans un instant avec votre message déjà rédigé : il ne reste qu’à l’envoyer.',
  whatsappFallback: 'Ouvrir WhatsApp avec ma commande',
  downloadHint: 'Gardez-le : il rappelle votre référence et le détail de votre commande.',
  failed: 'Le reçu n’a pas pu être généré. Le récapitulatif ci-dessous reste valable : gardez votre référence.',
  statuses: {
    processing: 'Préparation de votre reçu',
    printing: 'Impression de votre reçu',
    complete: 'Reçu prêt',
  },
} as const;

/** Même libellé que le récapitulatif de la page (OrderTotals) : le reçu ne peut pas le contredire. */
export const upfrontLabel = (zoneType: ZoneTypeValue): string => (zoneType === 'ABIDJAN' ? 'Acompte pour confirmer' : 'À régler avant expédition');

/**
 * Version « paiement reçu » du reçu. Elle n'existe qu'après un paiement en ligne VÉRIFIÉ auprès du prestataire et enregistré au registre :
 * jamais sur la seule redirection de retour (RM-10). Le montant reçu et le reste à régler viennent du registre, pas du navigateur.
 */
export const RECEIPT_PAID_TEXT = {
  stamp: 'PAIEMENT CONFIRMÉ',
  receivedLabel: 'Paiement reçu',
  remainingLabel: 'Reste à régler',
  stepsIntro: 'Et maintenant :',
  steps: ['Notre équipe vous écrit pour organiser la livraison.', 'Les délais de livraison sont indicatifs.'],
  hint: 'Votre reçu indique maintenant le paiement reçu. Gardez-le avec votre référence.',
  note: (received: string, remaining: string | null, settled: boolean): string =>
    settled ? `Reçu : ${received}. Commande réglée en totalité.` : remaining ? `Reçu : ${received}. Reste à régler : ${remaining}.` : `Reçu : ${received}.`,
  balanceStep: (remaining: string): string => `Le solde de ${remaining} est réglé à la livraison.`,
  alt: (received: string): string => `Paiement de ${received} reçu.`,
} as const;
