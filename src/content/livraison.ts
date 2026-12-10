import type { ZoneTypeValue } from '@/lib/constants/order';
import { LIGHT_PARCEL_LIMIT_GRAMS } from '@/content/poids';
import { formatFcfa } from '@/lib/money';

// SOURCE UNIQUE des règles de paiement et de livraison (RM-41). Le footer, la FAQ, le panier, le
// formulaire de commande, la page de confirmation et les emails reprennent ces textes : ils ne
// peuvent donc jamais se contredire. Texte validé par la cliente (annexe B du cahier des charges).

export const PAYMENT_FOLLOW_UP = 'Les modalités sont communiquées par notre équipe après confirmation de la commande.';

export const paymentAbidjan = (depositAmount: number) =>
  `À Abidjan : acompte de ${formatFcfa(depositAmount)} pour confirmer la commande, puis solde à la livraison.`;

export const PAYMENT_INTERIOR = 'À l’intérieur de la Côte d’Ivoire : paiement intégral avant expédition.';

/** International (8 déc. 2026) : les frais d'expédition ne sont connus qu'après la confirmation de la vendeuse sur WhatsApp. */
export const PAYMENT_INTERNATIONAL =
  'À l’international (hors Côte d’Ivoire, Afrique comprise) : paiement intégral avant expédition, frais d’expédition compris ; notre équipe vous les confirme sur WhatsApp, puis vous propose les moyens de paiement disponibles.';

export const PAYMENT_OUTSIDE = `${PAYMENT_INTERIOR} ${PAYMENT_INTERNATIONAL}`;

/** Rappel court (footer, panier, formulaire). */
export const paymentReminder = (depositAmount: number) => `${paymentAbidjan(depositAmount)} ${PAYMENT_OUTSIDE} ${PAYMENT_FOLLOW_UP}`;

// Frais de livraison selon la zone choisie. Ils sont calculés par le serveur à partir du type de zone, affichés à côté du choix de la
// zone dans le formulaire de commande, ajoutés au total, repris dans le message WhatsApp et le reçu. C'est cette table, et elle seule,
// qui fait foi. À Abidjan, le prix va de 1 000 à 2 500 FCFA selon la commune : 1 000 FCFA est le MINIMUM (celui qui entre dans le total estimé),
// 2 500 FCFA le MAXIMUM (DELIVERY_FEE_MAX) ; l'équipe confirme le montant définitif avec le client. À l'international (8 déc. 2026), la fourchette
// INDICATIVE est de 6 500 à 12 000 FCFA jusqu'à 1 kg de colis (« à partir de 12 000 FCFA » au-delà) : le montant réel est confirmé sur WhatsApp
// puis SAISI par la vendeuse dans l'admin (jusque-là, la commande n'a pas de frais ni de total : « à confirmer »). Seul l'intérieur du pays a un tarif fixe.
// (Le 5 déc. 2026, un essai à « à partir de 1 500 FCFA » pour Abidjan était une erreur : la bonne annonce est « de 1 000 à 2 500 FCFA ».)
export const DELIVERY_FEES: Record<ZoneTypeValue, number> = { ABIDJAN: 1000, INTERIOR: 2500, INTERNATIONAL: 6500 };

/** Ancien minimum international (avant le 8 déc. 2026) : les commandes enregistrées avec ce montant gardent leur affichage « à partir de 6 000 FCFA ». */
export const LEGACY_INTERNATIONAL_MINIMUM = 6000;

/** Plafond des zones à tarif variable (fourchette « de … à … ») : 2 500 FCFA à Abidjan. Absent = tarif fixe. */
export const DELIVERY_FEE_MAX: Partial<Record<ZoneTypeValue, number>> = { ABIDJAN: 2500, INTERNATIONAL: 12000 };

/** Au-delà de ce poids de colis (1 kg), l'international n'a plus de fourchette : « à partir de 12 000 FCFA, selon le poids ». */
export const INTERNATIONAL_HEAVY_PARCEL_FROM = 12000;

/** Fourchette INDICATIVE de l'international pour un colis de ce poids (FCFA) : `max` absent = « à partir de » ; poids inconnu = fourchette générale. */
export const internationalFeeBounds = (weightGrams: number | null | undefined): { min: number; max: number | null } =>
  weightGrams !== null && weightGrams !== undefined && weightGrams > LIGHT_PARCEL_LIMIT_GRAMS
    ? { min: INTERNATIONAL_HEAVY_PARCEL_FROM, max: null }
    : { min: DELIVERY_FEES.INTERNATIONAL, max: DELIVERY_FEE_MAX.INTERNATIONAL ?? INTERNATIONAL_HEAVY_PARCEL_FROM };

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

/** « de 1 000 à 2 500 FCFA » à Abidjan, « de 6 500 à 12 000 FCFA » à l'international (jusqu'à 1 kg), « 2 500 FCFA » à l'intérieur du pays : à utiliser partout où le tarif est ANNONCÉ au client. */
export const deliveryFeeDisplay = (zoneType: ZoneTypeValue) => {
  const range = deliveryFeeRange(zoneType);
  if (range) return rangeText(range);
  return DELIVERY_FEE_IS_MINIMUM[zoneType] ? `${DELIVERY_FEE_FROM} ${deliveryFeeAmount(zoneType)}` : deliveryFeeAmount(zoneType);
};

/** « de 6 500 à 12 000 FCFA » ou « à partir de 12 000 FCFA » : l'annonce de l'international pour un colis de ce poids (poids inconnu : la fourchette générale). */
export const internationalFeeIndication = (weightGrams?: number | null) => {
  const { min, max } = internationalFeeBounds(weightGrams);
  return max === null ? `${DELIVERY_FEE_FROM} ${formatFcfa(min)}` : rangeText({ min, max });
};

/**
 * Frais tels qu'écrits sur une commande, un reçu ou un message : « de 1 000 à 2 500 FCFA » à Abidjan tant que la commande porte le minimum
 * (le montant définitif n'est pas encore confirmé), le montant exact si l'équipe l'a fixé autrement ; « 2 500 FCFA » à l'intérieur du pays.
 * À l'INTERNATIONAL, les frais restent vides (`null`) jusqu'à ce que la vendeuse les saisisse : on écrit alors la fourchette indicative du poids
 * du colis (`weightGrams`) suivie de « à confirmer » ; un montant présent est TOUJOURS le montant confirmé, même s'il vaut le bas de la fourchette.
 */
export const deliveryFeeText = (zoneType: ZoneTypeValue, fee: number | null, pending = 'à confirmer', weightGrams?: number | null) => {
  if (fee === null) {
    if (zoneType !== 'INTERNATIONAL') return pending;
    return `${internationalFeeIndication(weightGrams)}, ${pending.charAt(0).toLowerCase()}${pending.slice(1)}`;
  }
  if (zoneType === 'INTERNATIONAL') return fee === LEGACY_INTERNATIONAL_MINIMUM ? `${DELIVERY_FEE_FROM} ${formatFcfa(fee)}` : formatFcfa(fee);
  const range = deliveryFeeRange(zoneType);
  if (range && fee === range.min) return rangeText(range);
  return formatFcfa(fee);
};

/** À Abidjan, tant que la commande porte le minimum de la fourchette (« de 1 000 à 2 500 FCFA »), le total n'est pas définitif : on écrit « environ » devant. */
export const isApproximateTotal = (zoneType: ZoneTypeValue, deliveryFee: number | null): boolean => {
  const range = deliveryFeeRange(zoneType);
  return zoneType === 'ABIDJAN' && range !== null && deliveryFee === range.min;
};

/** Total tel qu'écrit sur une commande, un reçu ou un e-mail : « environ 11 000 FCFA » (Abidjan, frais non confirmés), « 12 500 FCFA », ou `pending` si le total est inconnu. */
export const totalText = (zoneType: ZoneTypeValue, deliveryFee: number | null, total: number | null, pending = 'à confirmer'): string =>
  total === null ? pending : isApproximateTotal(zoneType, deliveryFee) ? `${DELIVERY_FEE_APPROX} ${formatFcfa(total)}` : formatFcfa(total);

/** Fourchette indicative du total d'une commande internationale non encore confirmée (sous-total + frais indicatifs) : « de 17 000 à 22 500 FCFA ». */
export const internationalTotalIndication = (subtotal: number, weightGrams?: number | null) => {
  const { min, max } = internationalFeeBounds(weightGrams);
  return max === null ? `${DELIVERY_FEE_FROM} ${formatFcfa(subtotal + min)}` : rangeText({ min: subtotal + min, max: subtotal + max });
};

/**
 * Prix affiché à côté du choix de la zone : « de 1 000 à 2 500 FCFA » à Abidjan (selon la commune ; le solde se règle à la livraison),
 * « 2 500 FCFA + commande » à l'intérieur du pays, « de 6 500 à 12 000 FCFA + commande » à l'international (le paiement intégral,
 * livraison comprise, est demandé avant l'expédition).
 */
export const deliveryFeeTag = (zoneType: ZoneTypeValue) => (zoneType === 'ABIDJAN' ? deliveryFeeDisplay(zoneType) : `${deliveryFeeDisplay(zoneType)} + commande`);

/** « Livraison à Abidjan : de 1 000 à 2 500 FCFA, selon la commune. » / « Expédition internationale … : de 6 500 à 12 000 FCFA, selon le poids (à partir de 12 000 FCFA au-delà de 1 kg). » / « Expédition à l’intérieur du pays : 2 500 FCFA. » */
export const deliveryFeeLine = (zoneType: ZoneTypeValue) => {
  const dependsOn = DELIVERY_FEE_DEPENDS_ON[zoneType];
  const base = `${DELIVERY_FEE_LABELS[zoneType]} : ${deliveryFeeDisplay(zoneType)}${DELIVERY_FEE_IS_MINIMUM[zoneType] && dependsOn ? `, selon ${dependsOn}` : ''}`;
  return zoneType === 'INTERNATIONAL' ? `${base} (${INTERNATIONAL_HEAVY_NOTE}).` : `${base}.`;
};

/** Au-delà de 1 kg de colis : plus de fourchette. */
export const INTERNATIONAL_HEAVY_NOTE = `à partir de ${formatFcfa(INTERNATIONAL_HEAVY_PARCEL_FROM)} au-delà de 1 kg`;

/** E-mail et admin : ce que la vendeuse doit faire d'une commande internationale. */
export const INTERNATIONAL_SELLER_TODO =
  'la cliente est renvoyée vers votre WhatsApp avec son message prérempli (poids du colis, fourchette de frais). Confirmez-lui les frais d’expédition exacts, puis saisissez-les dans la commande (rubrique « Frais d’expédition ») : le total se calcule alors. Le paiement en ligne SasPay n’est pas proposé à l’international.';

/** Ce que veut dire la fourchette internationale : indicative, le vrai montant est convenu sur WhatsApp (DHL, destination, poids, groupage). */
export const INTERNATIONAL_FEE_DISCLAIMER =
  'Cette fourchette est indicative : notre équipe vous confirme le montant exact sur WhatsApp, selon votre destination, le poids de votre colis et les possibilités de groupage avec d’autres commandes.';

export const DELIVERY_FEES_NOTE = `À Abidjan, la livraison est ${deliveryFeeDisplay('ABIDJAN')} selon la commune : notre équipe vous communique le montant définitif après avoir vérifié votre commande. À l’intérieur du pays, les frais sont fixes (${deliveryFeeAmount('INTERIOR')}). À l’international, ils sont ${deliveryFeeDisplay('INTERNATIONAL')} selon le poids de la commande (${INTERNATIONAL_HEAVY_NOTE}). ${INTERNATIONAL_FEE_DISCLAIMER} À Abidjan et à l’intérieur du pays, les frais s’ajoutent au total de votre commande ; à l’international, le total vous est confirmé avec les frais.`;

/** Noms courts des zones (pastilles du panier, grille, ligne des frais). */
export const ZONE_SHORT_LABELS: Record<ZoneTypeValue, string> = { ABIDJAN: 'Abidjan', INTERIOR: 'Intérieur du pays', INTERNATIONAL: 'International' };

/** Grille « Zone / Frais / Paiement demandé » (panier, fiche produit et formulaire de commande) : une ligne par zone, la zone choisie est mise en évidence. */
export const DELIVERY_GRID_HEAD = { zone: 'Zone', fee: 'Frais', payment: 'Paiement demandé' } as const;
export const deliveryGrid = (depositAmount: number): { type: ZoneTypeValue; zone: string; fee: string; payment: string }[] => [
  { type: 'ABIDJAN', zone: 'Abidjan', fee: deliveryFeeDisplay('ABIDJAN'), payment: `${formatFcfa(depositAmount)} d’acompte` },
  { type: 'INTERIOR', zone: 'Intérieur du pays', fee: deliveryFeeDisplay('INTERIOR'), payment: 'Total intégral + livraison' },
  { type: 'INTERNATIONAL', zone: 'International', fee: deliveryFeeDisplay('INTERNATIONAL'), payment: 'Total intégral + expédition (confirmée par WhatsApp)' },
];

// ---------------------------------------------------------------------------
// Accordéon « Infos livraison et expéditions » : la grille d'abord (ci-dessus), puis le texte, rangé par rubrique.
// Les montants viennent tous de cette page (frais, acompte) : le texte ne peut pas contredire la grille.
// ---------------------------------------------------------------------------

export const DELIVERY_INFO_TITLE = 'Infos livraison et expéditions';

/**
 * Moyens de paiement du site (FAQ, conditions de vente) : SasPay pour la Côte d'Ivoire ; à l'international (Afrique comprise, 8 déc. 2026), pas de paiement en ligne :
 * la vendeuse confirme les frais d'expédition sur WhatsApp, puis propose carte bancaire, TapTap Send ou un autre moyen. Même texte que la rubrique « Moyens de paiement » de l'accordéon.
 */
export const PAYMENT_METHODS_TEXT =
  'Paiement en ligne via SasPay, juste après la validation de votre commande, pour la Côte d’Ivoire. À l’international (Afrique comprise), le paiement ne se fait pas en ligne sur le site : notre équipe vous confirme d’abord les frais d’expédition sur WhatsApp, puis vous propose les moyens de paiement disponibles (carte bancaire, TapTap Send ou un autre moyen), dont vous convenez avec elle.';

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
          `Livraison à Abidjan : ${deliveryFeeDisplay('ABIDJAN')}. Les frais varient selon la commune et s’ajoutent au montant de la commande ; notre équipe vous confirme le montant exact.`,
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
          `Frais d’expédition : ${deliveryFeeDisplay('INTERNATIONAL')} pour un colis jusqu’à 1 kg, ${INTERNATIONAL_HEAVY_NOTE.replace(/ au-delà de 1 kg$/, '')} au-delà, selon le poids. Le poids de votre colis est calculé automatiquement à la commande. ${INTERNATIONAL_FEE_DISCLAIMER}`,
          'Après la validation de votre commande, WhatsApp s’ouvre vers notre équipe avec votre message déjà rédigé (produits, poids du colis, destination) : elle vous confirme les frais d’expédition, puis vous propose le moyen de paiement (carte bancaire, TapTap Send ou autre). Le paiement intégral, frais d’expédition compris, est demandé avant l’expédition ; le paiement en ligne SasPay n’est pas proposé à l’international.',
        ],
      };
  }
};

/** Rubriques communes à toutes les zones, sous la rubrique de la zone. */
export const DELIVERY_INFO_COMMON: readonly DeliveryInfoSection[] = [
  {
    title: 'Paiement et suivi',
    paragraphs: [
      'Après vérification de votre paiement, notre équipe confirme votre commande, puis un e-mail vous tient informé(e) à chaque étape de son traitement. WhatsApp n’est utilisé qu’en cas de souci avec votre commande et, pour une expédition internationale, pour confirmer les frais d’expédition et convenir du paiement avec notre équipe.',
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
// Commande INTERNATIONALE (Afrique comprise, 8 déc. 2026) : la vendeuse confirme les frais d'expédition sur WhatsApp puis propose elle-même le moyen de paiement.
// ---------------------------------------------------------------------------

/** Dernière phrase du message WhatsApp prérempli : cas général. */
export const ORDER_MESSAGE_ASK = 'Je souhaite recevoir les modalités de paiement ainsi que les informations concernant la livraison.';

/** Dernière phrase du message WhatsApp prérempli : expédition internationale. Elle demande les frais exacts, puis les moyens de paiement. */
export const ORDER_MESSAGE_ASK_INTERNATIONAL =
  'Ma commande est à expédier à l’international. Pouvez-vous me confirmer les frais d’expédition exacts, puis me proposer les moyens de paiement disponibles pour la régler ?';

/** Page de confirmation, rubrique « Et maintenant ? ». */
export const CONFIRMATION_NEXT = {
  /** Abidjan, intérieur du pays : e-mail de confirmation puis un e-mail à chaque étape ; WhatsApp seulement en cas de souci (les deux coordonnées sont obligatoires). */
  standard:
    'Un e-mail de confirmation vous est envoyé à l’adresse indiquée dans votre commande, puis un e-mail à chaque étape. Notre équipe ne vous écrit sur WhatsApp, au numéro indiqué, qu’en cas de souci avec votre commande.',
  international: {
    /** WhatsApp s'ouvre vers la vendeuse (le lien de secours reste sous le reçu). */
    handoff: 'Votre reçu se télécharge, puis WhatsApp s’ouvre sur la conversation avec notre équipe : le message est déjà rédigé, il ne reste qu’à l’envoyer. Un e-mail de confirmation vous est aussi envoyé, puis un e-mail à chaque étape.',
    /** Pas de lien (numéro de la vendeuse non configuré, ou ancienne commande « e-mail seulement ») : l'équipe écrit au client. */
    noLink: 'Un e-mail de confirmation vous est envoyé. Notre équipe vous contactera sur WhatsApp, au numéro indiqué dans votre commande.',
    /** Ajouté sous chacun des deux textes ci-dessus. */
    payment: 'Le paiement ne se fait pas sur le site pour une expédition internationale : notre équipe vous confirme d’abord les frais d’expédition (selon le poids de votre colis et votre destination), puis vous propose les moyens de paiement disponibles (carte bancaire, TapTap Send ou autre).',
  },
} as const;

/** Modalité de paiement annoncée pour une zone (message WhatsApp, reçu, email, confirmation). */
export const paymentTerms = (zoneType: ZoneTypeValue, depositAmount: number) =>
  `${zoneType === 'ABIDJAN' ? paymentAbidjan(depositAmount) : zoneType === 'INTERIOR' ? PAYMENT_INTERIOR : PAYMENT_INTERNATIONAL} ${PAYMENT_FOLLOW_UP}`;

// Note d'information visible AVANT la validation de la commande (RM-11) : texte validé, annexe B du cahier des charges.
export const orderNoticeAbidjan = (depositAmount: number) =>
  `Pour les commandes dans les communes d’Abidjan : le paiement s’effectue à la livraison ; un acompte de ${formatFcfa(depositAmount)} est demandé pour confirmer la commande ; le solde est réglé à la réception de la commande.`;

export const ORDER_NOTICE_OUTSIDE =
  'Pour les commandes provenant de l’intérieur du pays ou de l’étranger : le paiement intégral de la commande est requis avant l’expédition ; les frais d’expédition sont inclus dans le montant à régler ; à l’intérieur du pays, le paiement s’effectue en ligne via SasPay ; à l’international (Afrique comprise), notre équipe vous confirme les frais d’expédition sur WhatsApp, puis vous propose un moyen de paiement (carte bancaire, TapTap Send ou autre).';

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
  /** Expédition internationale (remplace l'aide du numéro) : WhatsApp s'ouvre vers la vendeuse, message prérempli. */
  whatsappInternational:
    'Obligatoire. Expédition internationale : après votre commande, WhatsApp s’ouvre vers notre équipe avec votre message déjà rédigé, afin qu’elle vous confirme les frais d’expédition et vous propose les moyens de paiement disponibles.',
} as const;
/** Sous la liste des étapes : e-mail à chaque étape, WhatsApp seulement en cas de souci. */
export const ORDER_NOTICE_CONTACT = 'Un e-mail vous prévient à chaque étape de votre commande. Notre équipe ne vous écrit sur WhatsApp qu’en cas de souci avec votre commande.';
export const ORDER_THANKS = 'Merci pour votre confiance !';

/** Note affichée juste au-dessus du bouton de commande : ce qui se passe au clic, selon la destination (6 déc. 2026 : le paiement se fait dans le parcours de commande). */
export const checkoutPayNote = (zoneType: ZoneTypeValue, depositAmount: number): string => {
  if (zoneType === 'INTERNATIONAL') {
    return 'Expédition internationale : après la validation, votre reçu se télécharge puis WhatsApp s’ouvre avec votre commande déjà rédigée (poids du colis et fourchette de frais compris), pour confirmer les frais d’expédition et convenir du paiement avec notre équipe.';
  }
  const what = zoneType === 'ABIDJAN' ? `L’acompte de ${formatFcfa(depositAmount)} se règle en ligne (SasPay) pour confirmer la commande ; le solde se règle à la livraison.` : 'Le paiement intégral se règle en ligne (SasPay) avant l’expédition.';
  return `${what} Une fois le paiement confirmé, votre reçu « PAIEMENT CONFIRMÉ » se télécharge.`;
};
