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
// qui fait foi. À Abidjan, le prix va de 1 000 à 2 500 FCFA selon la commune : 1 000 FCFA est le MINIMUM (celui qui entre dans le total estimé),
// 2 500 FCFA le MAXIMUM (DELIVERY_FEE_MAX) ; l'équipe confirme le montant définitif avec le client. À l'international, 6 000 FCFA est aussi un
// MINIMUM (« à partir de », selon le poids), sans maximum annoncé. Seul l'intérieur du pays a un tarif fixe.
// (Le 5 déc. 2026, un essai à « à partir de 1 500 FCFA » pour Abidjan était une erreur : la bonne annonce est « de 1 000 à 2 500 FCFA ».)
export const DELIVERY_FEES: Record<ZoneTypeValue, number> = { ABIDJAN: 1000, INTERIOR: 2500, INTERNATIONAL: 6000 };

/** Plafond des zones à tarif variable (fourchette « de … à … ») : 2 500 FCFA à Abidjan. Absent = tarif fixe. */
export const DELIVERY_FEE_MAX: Partial<Record<ZoneTypeValue, number>> = { ABIDJAN: 2500 };

/** Le tarif le plus bas, toutes zones confondues (1 000 FCFA à Abidjan) : « livraison et expédition à partir de… » (chiffres clés de la landing). */
export const DELIVERY_FEE_MIN: number = Math.min(...Object.values(DELIVERY_FEES));

/** Zones à tarif VARIABLE, pas un forfait : une fourchette selon la commune (Abidjan), un minimum selon le poids (international). */
export const DELIVERY_FEE_IS_MINIMUM: Record<ZoneTypeValue, boolean> = { ABIDJAN: true, INTERIOR: false, INTERNATIONAL: true };

/** Ce dont dépend le montant quand il est variable : la commune à Abidjan, le poids à l'international. */
export const DELIVERY_FEE_DEPENDS_ON: Partial<Record<ZoneTypeValue, string>> = { ABIDJAN: 'la commune', INTERNATIONAL: 'le poids' };

/** « à partir de » : à écrire devant le montant quand un tarif n'a qu'un minimum (chiffres clés de la landing : le plus bas de toutes les zones). */
export const DELIVERY_FEE_FROM = 'à partir de';

/**
 * « environ » : à écrire devant un montant de livraison ISOLÉ qui n'est qu'une estimation (le vrai prix dépend de la commune ou du poids : on connaît
 * une fourchette ou un minimum, pas le prix). Chiffres clés de la landing et frais du panier hors Abidjan et hors tarif fixe. Une fourchette
 * (« de 1 000 à 2 500 FCFA ») ou un tarif fixe (intérieur du pays) n'en a pas besoin.
 */
export const DELIVERY_FEE_APPROX = 'environ';

/** Fourchette d'une zone à tarif variable avec plafond ({ min, max } en FCFA, Abidjan) ; null pour un tarif fixe ou un simple minimum (international). */
export const deliveryFeeRange = (zoneType: ZoneTypeValue): { min: number; max: number } | null => {
  const max = DELIVERY_FEE_MAX[zoneType];
  return DELIVERY_FEE_IS_MINIMUM[zoneType] && max !== undefined ? { min: DELIVERY_FEES[zoneType], max } : null;
};

/** « de 1 000 à 2 500 FCFA » (le nombre du bas sans unité, l'unité une seule fois à la fin). */
const rangeText = (range: { min: number; max: number }) =>
  `de ${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(range.min)} à ${formatFcfa(range.max)}`;

/** Frais de livraison d'une zone (FCFA, entier). */
export const deliveryFeeFor = (zoneType: ZoneTypeValue): number => DELIVERY_FEES[zoneType];

/** Libellé court de la destination, côté frais. */
export const DELIVERY_FEE_LABELS: Record<ZoneTypeValue, string> = {
  ABIDJAN: 'Livraison à Abidjan',
  INTERIOR: 'Expédition à l’intérieur du pays',
  INTERNATIONAL: 'Expédition internationale (Afrique et Europe)',
};

/** « 1 000 FCFA » (le montant seul : le minimum d'une zone à tarif variable). */
export const deliveryFeeAmount = (zoneType: ZoneTypeValue) => formatFcfa(DELIVERY_FEES[zoneType]);

/** « de 1 000 à 2 500 FCFA » à Abidjan, « à partir de 6 000 FCFA » à l'international, « 2 500 FCFA » à l'intérieur du pays : à utiliser partout où le tarif est ANNONCÉ au client. */
export const deliveryFeeDisplay = (zoneType: ZoneTypeValue) => {
  const range = deliveryFeeRange(zoneType);
  if (range) return rangeText(range);
  return DELIVERY_FEE_IS_MINIMUM[zoneType] ? `${DELIVERY_FEE_FROM} ${deliveryFeeAmount(zoneType)}` : deliveryFeeAmount(zoneType);
};

/**
 * Frais tels qu'écrits sur une commande, un reçu ou un message : « de 1 000 à 2 500 FCFA » à Abidjan tant que la commande porte le minimum
 * (le montant définitif n'est pas encore confirmé), « à partir de 6 000 FCFA » à l'international tant qu'elle porte le minimum (selon le poids),
 * le montant exact si l'équipe l'a fixé autrement ; « 2 500 FCFA » à l'intérieur du pays ; frais pas encore connus → `pending`.
 */
export const deliveryFeeText = (zoneType: ZoneTypeValue, fee: number | null, pending = 'à confirmer') => {
  if (fee === null) return pending;
  const range = deliveryFeeRange(zoneType);
  if (range && fee === range.min) return rangeText(range);
  if (!range && DELIVERY_FEE_IS_MINIMUM[zoneType] && fee === DELIVERY_FEES[zoneType]) return `${DELIVERY_FEE_FROM} ${formatFcfa(fee)}`;
  return formatFcfa(fee);
};

/**
 * Prix affiché à côté du choix de la zone : « de 1 000 à 2 500 FCFA » à Abidjan (selon la commune ; le solde se règle à la livraison),
 * « 2 500 FCFA + commande » à l'intérieur du pays, « à partir de 6 000 FCFA + commande » à l'international (le paiement intégral,
 * livraison comprise, est demandé avant l'expédition).
 */
export const deliveryFeeTag = (zoneType: ZoneTypeValue) => (zoneType === 'ABIDJAN' ? deliveryFeeDisplay(zoneType) : `${deliveryFeeDisplay(zoneType)} + commande`);

/** « Livraison à Abidjan : de 1 000 à 2 500 FCFA, selon la commune. » / « Expédition internationale … : à partir de 6 000 FCFA, selon le poids. » / « Expédition à l’intérieur du pays : 2 500 FCFA. » */
export const deliveryFeeLine = (zoneType: ZoneTypeValue) => {
  const dependsOn = DELIVERY_FEE_DEPENDS_ON[zoneType];
  return `${DELIVERY_FEE_LABELS[zoneType]} : ${deliveryFeeDisplay(zoneType)}${DELIVERY_FEE_IS_MINIMUM[zoneType] && dependsOn ? `, selon ${dependsOn}` : ''}.`;
};

export const DELIVERY_FEES_NOTE = `À Abidjan, la livraison est ${deliveryFeeDisplay('ABIDJAN')} selon la commune : notre équipe vous communique le montant définitif après avoir vérifié votre commande. À l’intérieur du pays, les frais sont fixes (${deliveryFeeAmount('INTERIOR')}). À l’international, ils sont ${deliveryFeeDisplay('INTERNATIONAL')} selon le poids de la commande : notre équipe vous confirme le montant exact. Les frais s’ajoutent au total de votre commande.`;

/** Noms courts des zones (pastilles du panier, grille, ligne des frais). */
export const ZONE_SHORT_LABELS: Record<ZoneTypeValue, string> = { ABIDJAN: 'Abidjan', INTERIOR: 'Intérieur du pays', INTERNATIONAL: 'International' };

/** Grille « Zone / Frais / Paiement demandé » (panier, fiche produit et formulaire de commande) : une ligne par zone, la zone choisie est mise en évidence. */
export const DELIVERY_GRID_HEAD = { zone: 'Zone', fee: 'Frais', payment: 'Paiement demandé' } as const;
export const deliveryGrid = (depositAmount: number): { type: ZoneTypeValue; zone: string; fee: string; payment: string }[] => [
  { type: 'ABIDJAN', zone: 'Abidjan', fee: deliveryFeeDisplay('ABIDJAN'), payment: `${formatFcfa(depositAmount)} d’acompte` },
  { type: 'INTERIOR', zone: 'Intérieur du pays', fee: deliveryFeeDisplay('INTERIOR'), payment: 'Total intégral + livraison' },
  { type: 'INTERNATIONAL', zone: 'International', fee: deliveryFeeDisplay('INTERNATIONAL'), payment: 'Total intégral + expédition' },
];

// ---------------------------------------------------------------------------
// Accordéon « Infos livraison et expéditions » : la grille d'abord (ci-dessus), puis le texte, rangé par rubrique.
// Les montants viennent tous de cette page (frais, acompte) : le texte ne peut pas contredire la grille.
// ---------------------------------------------------------------------------

export const DELIVERY_INFO_TITLE = 'Infos livraison et expéditions';

/** Transporteur des livraisons à Abidjan. */
export const DELIVERY_PARTNER = 'Licy Express';

/**
 * Moyens de paiement du site (FAQ, conditions de vente) : SasPay pour la Côte d'Ivoire et l'Afrique, TapTap Send (ou autre moyen proposé
 * par l'équipe) hors d'Afrique, pas de carte bancaire pour l'instant. Même texte que la rubrique « Moyens de paiement » de l'accordéon.
 */
export const PAYMENT_METHODS_TEXT =
  'Paiement en ligne via SasPay, juste après la validation de votre commande, pour la Côte d’Ivoire et l’Afrique. Hors d’Afrique : carte bancaire, TapTap Send ou un autre moyen proposé par notre équipe, dont vous convenez avec elle sur WhatsApp après la validation de votre commande.';

export interface DeliveryInfoSection {
  title: string;
  paragraphs: string[];
}

/** Rubrique propre à la zone choisie (la zone suit les pastilles du panier ou le formulaire de commande). */
export const deliveryZoneInfo = (zoneType: ZoneTypeValue, depositAmount: number): DeliveryInfoSection => {
  switch (zoneType) {
    case 'ABIDJAN':
      return {
        title: 'Livraison à Abidjan',
        paragraphs: [
          `Livraison assurée par ${DELIVERY_PARTNER}, ${deliveryFeeDisplay('ABIDJAN')}. Les frais varient selon la commune et s’ajoutent au montant de la commande ; notre équipe vous confirme le montant exact.`,
          `Un acompte de ${formatFcfa(depositAmount)} est demandé pour confirmer votre commande. Le solde se règle à la livraison.`,
        ],
      };
    case 'INTERIOR':
      return {
        title: 'À l’intérieur du pays',
        paragraphs: [
          `Expédition partout en Côte d’Ivoire. Les frais sont fixes (${deliveryFeeAmount('INTERIOR')}) et s’ajoutent au montant de la commande.`,
          'Le paiement intégral de la commande est demandé avant l’expédition.',
        ],
      };
    case 'INTERNATIONAL':
      return {
        title: 'À l’international',
        paragraphs: [
          `Frais d’expédition : ${deliveryFeeDisplay('INTERNATIONAL')}, selon le poids de la commande, ajoutés au montant de la commande. Notre équipe vous confirme le montant exact et les modalités d’expédition après validation de votre commande.`,
          'Le paiement intégral est demandé avant l’expédition. En Afrique, il se fait en ligne via SasPay, juste après la validation de votre commande. Hors Afrique, WhatsApp s’ouvre après la validation pour convenir du paiement avec notre équipe (carte bancaire, TapTap Send ou un autre moyen).',
        ],
      };
  }
};

/** Rubriques communes à toutes les zones, sous la rubrique de la zone. */
export const DELIVERY_INFO_COMMON: readonly DeliveryInfoSection[] = [
  {
    title: 'Paiement et suivi',
    paragraphs: [
      'Après vérification de votre paiement, notre équipe confirme votre commande, puis un e-mail vous tient informé(e) à chaque étape de son traitement. WhatsApp n’est utilisé qu’en cas de souci avec votre commande, et pour vous proposer un moyen de paiement si vous livrez hors d’Afrique.',
    ],
  },
  {
    title: 'Moyens de paiement',
    paragraphs: [
      PAYMENT_METHODS_TEXT,
    ],
  },
];

// ---------------------------------------------------------------------------
// Commande à livrer HORS d'Afrique : la vendeuse propose elle-même le moyen de paiement (le prestataire en ligne n'encaisse pas ces paiements).
// ---------------------------------------------------------------------------

/** Dernière phrase du message WhatsApp prérempli : cas général. */
export const ORDER_MESSAGE_ASK = 'Je souhaite recevoir les modalités de paiement ainsi que les informations concernant la livraison.';

/** Dernière phrase du message WhatsApp prérempli : livraison hors d'Afrique. Elle demande à la vendeuse de proposer les moyens de paiement disponibles. */
export const ORDER_MESSAGE_ASK_OUTSIDE_AFRICA =
  'Ma commande est à livrer hors d’Afrique. Pouvez-vous me proposer les moyens de paiement disponibles pour la régler, ainsi que les frais et modalités d’expédition ?';

/** Page de confirmation, rubrique « Et maintenant ? ». */
export const CONFIRMATION_NEXT = {
  /** Abidjan, intérieur du pays, Afrique : e-mail de confirmation puis un e-mail à chaque étape ; WhatsApp seulement en cas de souci (les deux coordonnées sont obligatoires). */
  standard:
    'Un e-mail de confirmation vous est envoyé à l’adresse indiquée dans votre commande, puis un e-mail à chaque étape. Notre équipe ne vous écrit sur WhatsApp, au numéro indiqué, qu’en cas de souci avec votre commande.',
  outsideAfrica: {
    /** WhatsApp s'ouvre vers la vendeuse (le lien de secours reste sous le reçu). */
    handoff: 'Votre reçu se télécharge, puis WhatsApp s’ouvre sur la conversation avec notre équipe : le message est déjà rédigé, il ne reste qu’à l’envoyer. Un e-mail de confirmation vous est aussi envoyé.',
    /** Pas de lien (numéro de la vendeuse non configuré, ou ancienne commande « e-mail seulement ») : l'équipe écrit au client. */
    noLink: 'Un e-mail de confirmation vous est envoyé. Notre équipe vous contactera sur WhatsApp, au numéro indiqué dans votre commande.',
    /** Ajouté sous chacun des deux textes ci-dessus. */
    payment: 'Le paiement ne se fait pas sur le site pour une livraison hors d’Afrique : notre équipe vous propose les moyens de paiement disponibles (carte bancaire, TapTap Send ou autre).',
  },
} as const;

/** Modalité de paiement annoncée pour une zone (message WhatsApp, reçu, email, confirmation). */
export const paymentTerms = (zoneType: ZoneTypeValue, depositAmount: number) =>
  `${zoneType === 'ABIDJAN' ? paymentAbidjan(depositAmount) : PAYMENT_OUTSIDE} ${PAYMENT_FOLLOW_UP}`;

// Note d'information visible AVANT la validation de la commande (RM-11) : texte validé, annexe B du cahier des charges.
export const orderNoticeAbidjan = (depositAmount: number) =>
  `Pour les commandes dans les communes d’Abidjan : le paiement s’effectue à la livraison ; un acompte de ${formatFcfa(depositAmount)} est demandé pour confirmer la commande ; le solde est réglé à la réception de la commande.`;

export const ORDER_NOTICE_OUTSIDE =
  'Pour les commandes provenant de l’intérieur du pays ou de l’étranger : le paiement intégral de la commande est requis avant l’expédition ; les frais d’expédition sont inclus dans le montant à régler ; le paiement s’effectue en ligne via SasPay en Côte d’Ivoire et en Afrique, ou par TapTap Send (ou un autre moyen proposé par notre équipe) hors d’Afrique.';

// Contact (5 déc. 2026) : le formulaire demande DEUX coordonnées, toutes deux obligatoires. L'e-mail reçoit la confirmation et le suivi de la commande ;
// le numéro WhatsApp ne sert qu'à l'équipe pour joindre le client en cas de souci. Plus aucun « premier contact par WhatsApp ».
export const ORDER_NOTICE_CONFIRMATION_INTRO = 'Après réception de la commande, vous recevez un e-mail de confirmation et notre équipe se charge de :';
export const ORDER_NOTICE_CONFIRMATION_STEPS = [
  'vérifier les informations fournies',
  'confirmer la disponibilité des produits',
  'communiquer les modalités de paiement',
] as const;
/** Champ « Quartier » du formulaire de commande (commune choisie → liste de quartiers, ou « Autre » pour saisir son quartier ou sa rue). */
export const CHECKOUT_ADDRESS = {
  neighborhoodLabel: 'Quartier',
  chooseCommuneFirst: 'Choisissez d’abord votre commune',
  chooseNeighborhood: 'Choisissez votre quartier, ou « Autre » pour le saisir.',
  otherOption: 'Autre (je saisis mon quartier ou ma rue)',
  otherLabel: 'Votre quartier ou votre rue',
  otherHelp: 'Quartier, rue, repère connu…',
  detailsHelp: 'Rue, numéro, repère connu : tout ce qui aide le livreur.',
} as const;

/** Aide sous chacun des deux champs du formulaire de commande (aucun des deux n'est facultatif). */
export const CHECKOUT_CONTACT_HELP = {
  phone: 'Obligatoire : notre équipe vous écrit sur WhatsApp, à ce numéro, seulement en cas de souci avec votre commande.',
  email: 'Obligatoire : vous y recevez la confirmation de votre commande, puis un e-mail à chaque étape.',
  /** Livraison hors d'Afrique (remplace l'aide du numéro) : WhatsApp s'ouvre vers la vendeuse, message prérempli. */
  whatsappOutsideAfrica:
    'Obligatoire. Livraison hors d’Afrique : après votre commande, WhatsApp s’ouvre vers notre équipe avec votre message déjà rédigé, afin qu’elle vous propose les moyens de paiement disponibles.',
} as const;
/** Sous la liste des étapes : e-mail à chaque étape, WhatsApp seulement en cas de souci. */
export const ORDER_NOTICE_CONTACT = 'Un e-mail vous prévient à chaque étape de votre commande. Notre équipe ne vous écrit sur WhatsApp qu’en cas de souci avec votre commande.';
export const ORDER_THANKS = 'Merci pour votre confiance !';

/** Note affichée juste au-dessus du bouton de commande : ce qui se passe au clic, selon la destination (6 déc. 2026 : le paiement se fait dans le parcours de commande). */
export const checkoutPayNote = (zoneType: ZoneTypeValue, outsideAfrica: boolean, depositAmount: number): string => {
  if (outsideAfrica) {
    return 'Livraison hors d’Afrique : après la validation, votre reçu se télécharge puis WhatsApp s’ouvre avec votre commande déjà rédigée, pour convenir du paiement (carte bancaire ou autre moyen) avec notre équipe.';
  }
  const what = zoneType === 'ABIDJAN' ? `L’acompte de ${formatFcfa(depositAmount)} se règle en ligne (SasPay) pour confirmer la commande ; le solde se règle à la livraison.` : 'Le paiement intégral se règle en ligne (SasPay) avant l’expédition.';
  return `${what} Une fois le paiement confirmé, votre reçu « PAIEMENT CONFIRMÉ » se télécharge.`;
};
