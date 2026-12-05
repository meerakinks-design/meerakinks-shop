import type { ZoneTypeValue } from '@/lib/constants/order';
import { formatFcfa } from '@/lib/money';

// SOURCE UNIQUE des règles de paiement et de livraison (RM-41). Le footer, la FAQ, le panier, le
// formulaire de commande, la page de confirmation et les emails reprennent ces textes : ils ne
// peuvent donc jamais se contredire. Texte validé par la cliente (annexe B du cahier des charges).

export const PAYMENT_FOLLOW_UP = 'Les modalités sont communiquées par notre équipe après confirmation de la commande.';

export const paymentAbidjan = (depositAmount: number) =>
  `À Abidjan : acompte de ${formatFcfa(depositAmount)} pour confirmer la commande, puis solde à la livraison.`;

export const PAYMENT_OUTSIDE = 'Hors d’Abidjan (ailleurs en Côte d’Ivoire) et à l’international (hors Côte d’Ivoire) : paiement intégral avant expédition.';

/** Rappel court (footer, panier, formulaire). */
export const paymentReminder = (depositAmount: number) => `${paymentAbidjan(depositAmount)} ${PAYMENT_OUTSIDE} ${PAYMENT_FOLLOW_UP}`;

// Frais de livraison selon la zone choisie. Ils sont calculés par le serveur à partir du type de zone, affichés à côté du choix de la
// zone dans le formulaire de commande, ajoutés au total, repris dans le message WhatsApp et le reçu. C'est cette table, et elle seule,
// qui fait foi. À Abidjan, 1 000 FCFA est un MINIMUM (« à partir de ») : le prix dépend de la commune, l'équipe confirme le montant
// définitif avec le client. Intérieur du pays et international : tarifs fixes.
export const DELIVERY_FEES: Record<ZoneTypeValue, number> = { ABIDJAN: 1000, INTERIOR: 2500, INTERNATIONAL: 6000 };

/** Le tarif le plus bas, toutes zones confondues (1 000 FCFA à Abidjan) : « livraison et expédition à partir de… » (chiffres clés de la landing). */
export const DELIVERY_FEE_MIN: number = Math.min(...Object.values(DELIVERY_FEES));

/** Zones dont le tarif est un minimum (« à partir de »), pas un forfait. */
export const DELIVERY_FEE_IS_MINIMUM: Record<ZoneTypeValue, boolean> = { ABIDJAN: true, INTERIOR: false, INTERNATIONAL: false };

/** « à partir de » : à écrire devant le montant quand la zone n'a qu'un tarif minimum. */
export const DELIVERY_FEE_FROM = 'à partir de';

/** Frais de livraison d'une zone (FCFA, entier). */
export const deliveryFeeFor = (zoneType: ZoneTypeValue): number => DELIVERY_FEES[zoneType];

/** Libellé court de la destination, côté frais. */
export const DELIVERY_FEE_LABELS: Record<ZoneTypeValue, string> = {
  ABIDJAN: 'Livraison à Abidjan',
  INTERIOR: 'Expédition à l’intérieur du pays',
  INTERNATIONAL: 'Expédition internationale (Afrique et Europe)',
};

/** « 1 000 FCFA » (montant seul, sans « à partir de »). */
export const deliveryFeeAmount = (zoneType: ZoneTypeValue) => formatFcfa(DELIVERY_FEES[zoneType]);

/** « à partir de 1 000 FCFA » à Abidjan, « 2 500 FCFA » ailleurs : à utiliser partout où le tarif est ANNONCÉ au client. */
export const deliveryFeeDisplay = (zoneType: ZoneTypeValue) =>
  DELIVERY_FEE_IS_MINIMUM[zoneType] ? `${DELIVERY_FEE_FROM} ${deliveryFeeAmount(zoneType)}` : deliveryFeeAmount(zoneType);

/**
 * Frais tels qu'écrits sur une commande, un reçu ou un message : « à partir de 1 000 FCFA » à Abidjan (minimum, selon la commune),
 * « 2 500 FCFA » ailleurs ; frais pas encore connus → `pending`.
 */
export const deliveryFeeText = (zoneType: ZoneTypeValue, fee: number | null, pending = 'à confirmer') =>
  fee === null ? pending : DELIVERY_FEE_IS_MINIMUM[zoneType] ? `${DELIVERY_FEE_FROM} ${formatFcfa(fee)}` : formatFcfa(fee);

/**
 * Prix affiché à côté du choix de la zone : « à partir de 1 000 FCFA » à Abidjan (selon la commune ; le solde se règle à la livraison),
 * « 2 500 FCFA + commande » ailleurs (le paiement intégral, livraison comprise, est demandé avant l'expédition).
 */
export const deliveryFeeTag = (zoneType: ZoneTypeValue) => (zoneType === 'ABIDJAN' ? deliveryFeeDisplay(zoneType) : `${deliveryFeeDisplay(zoneType)} + commande`);

/** « Livraison à Abidjan : à partir de 1 000 FCFA, selon la commune. » / « Expédition à l’intérieur du pays : 2 500 FCFA. » */
export const deliveryFeeLine = (zoneType: ZoneTypeValue) =>
  `${DELIVERY_FEE_LABELS[zoneType]} : ${deliveryFeeDisplay(zoneType)}${DELIVERY_FEE_IS_MINIMUM[zoneType] ? ', selon la commune' : ''}.`;

export const DELIVERY_FEES_NOTE = `À Abidjan, la livraison est ${deliveryFeeDisplay('ABIDJAN')} selon la commune : notre équipe vous communique le montant définitif après avoir vérifié votre commande. À l’intérieur du pays et à l’international, les frais sont fixes selon la zone choisie. Les frais s’ajoutent au total de votre commande.`;

/** Noms courts des zones (pastilles du panier, grille, ligne des frais). */
export const ZONE_SHORT_LABELS: Record<ZoneTypeValue, string> = { ABIDJAN: 'Abidjan', INTERIOR: 'Intérieur du pays', INTERNATIONAL: 'International' };

/** Grille « Zone / Paiement demandé » (panier et formulaire de commande). */
export const PAYMENT_GRID_HEAD = { zone: 'Zone', payment: 'Paiement demandé' } as const;
export const paymentGrid = (depositAmount: number): { type: ZoneTypeValue; zone: string; payment: string }[] => [
  { type: 'ABIDJAN', zone: 'Abidjan', payment: `${formatFcfa(depositAmount)} d’acompte` },
  { type: 'INTERIOR', zone: 'Intérieur du pays', payment: 'Total intégral + livraison' },
  { type: 'INTERNATIONAL', zone: 'International', payment: 'Total intégral + expédition' },
];

/** Modalité de paiement annoncée pour une zone (message WhatsApp, reçu, email, confirmation). */
export const paymentTerms = (zoneType: ZoneTypeValue, depositAmount: number) =>
  `${zoneType === 'ABIDJAN' ? paymentAbidjan(depositAmount) : PAYMENT_OUTSIDE} ${PAYMENT_FOLLOW_UP}`;

// Note d'information visible AVANT la validation de la commande (RM-11) : texte validé, annexe B du cahier des charges.
export const ORDER_NOTICE_TITLE = 'Paiement et livraison';

export const orderNoticeAbidjan = (depositAmount: number) =>
  `Pour les commandes dans les communes d’Abidjan : le paiement s’effectue à la livraison ; un acompte de ${formatFcfa(depositAmount)} est demandé pour confirmer la commande ; le solde est réglé à la réception de la commande.`;

export const ORDER_NOTICE_OUTSIDE =
  'Pour les commandes provenant de l’intérieur du pays ou de l’étranger : le paiement intégral de la commande est requis avant l’expédition ; les frais d’expédition sont inclus dans le montant à régler ; le paiement s’effectue par Wave (ou par TapTapSend depuis l’étranger) au numéro communiqué par notre équipe après confirmation de la commande.';

export const ORDER_NOTICE_CONFIRMATION_INTRO = 'Après réception de la commande, l’équipe contacte le client sur WhatsApp afin de :';
export const ORDER_NOTICE_CONFIRMATION_STEPS = [
  'vérifier les informations fournies',
  'confirmer la disponibilité des produits',
  'communiquer les modalités de paiement',
] as const;
export const ORDER_THANKS = 'Merci pour votre confiance !';
