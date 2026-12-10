import type { ZoneTypeValue } from '@/lib/constants/order';
import { INTERNATIONAL_HEAVY_NOTE, deliveryFeeAmount, deliveryFeeDisplay } from '@/content/livraison';
import { formatFcfa } from '@/lib/money';
import { DEFAULT_DELAYS, DELAY_DISCLAIMER, formatDelay, type DelaySummary } from '@/lib/shop/delivery-delay';

// Page « Aide » : le parcours d'une commande et l'organisation des livraisons (cahier des charges, « Parcours général d'une
// commande » et « Organisation des livraisons »). Textes écrits pour la cliente : « notre équipe », jamais « la vendeuse ».
// Les montants (acompte) et les délais viennent des réglages, jamais d'un chiffre écrit ici : ils ne peuvent pas contredire
// le panier, la FAQ ni le formulaire de commande. Les délais restent INDICATIFS (RM-47).

export interface JourneyStep {
  title: string;
  text: string;
  items: readonly string[];
}

// Parcours mis à jour le 5 déc. 2026 (paiement en ligne) : les modalités sont connues dès la commande, on règle en ligne depuis la page de confirmation,
// puis chaque changement d'état est notifié. Cartes COMPACTES (4 lignes courtes au plus) : elles s'empilent en défilant et doivent tenir à l'écran.
// Depuis le 5 déc. 2026, le formulaire demande le numéro WhatsApp ET l'adresse e-mail (tous deux obligatoires) : un e-mail part donc à CHAQUE étape, pour
// toute commande, et WhatsApp ne sert qu'en cas de souci. Aucun montant ici : l'acompte vient des réglages (voir `deliveryZonesHelp`).
const JOURNEY_STEPS: readonly JourneyStep[] = [
  {
    title: 'Vous passez commande',
    text: 'Parcourez la boutique, choisissez vos articles, les variantes et les quantités, puis renseignez vos informations :',
    items: ['Nom et prénom', 'Numéro WhatsApp et adresse e-mail (les deux sont obligatoires)', 'Adresse, commune ou ville', 'Informations complémentaires si nécessaire'],
  },
  {
    title: 'Votre commande est enregistrée',
    text: 'Dès que vous validez :',
    items: [
      'une référence unique est attribuée à votre commande',
      'un e-mail de confirmation vous est envoyé, et vous pouvez télécharger votre reçu',
      'les modalités de paiement de votre destination vous sont rappelées',
      'notre équipe reçoit toutes les informations de votre commande',
    ],
  },
  {
    title: 'Vous réglez en ligne',
    text: 'Depuis la page de confirmation, vous payez le montant demandé pour votre destination, sur la page sécurisée de notre prestataire de paiement :',
    items: [
      'À Abidjan : un acompte confirme votre commande, le solde se règle à la livraison',
      'Ailleurs et à l’international : paiement intégral, frais compris, avant l’expédition',
      'Vous choisissez votre moyen de paiement ; la confirmation est automatique',
      'Vous préférez régler autrement ? Notre équipe vous indique comment faire',
    ],
  },
  {
    title: 'Préparation et suivi',
    text: 'Une fois votre paiement reçu, nous préparons votre commande et organisons sa livraison. Un e-mail vous informe de chaque étape :',
    items: ['Commande confirmée', 'En préparation', 'En livraison', 'Livrée'],
  },
];

export const AIDE = {
  title: 'Aide et livraison',
  titleGhost: ['livraison'],
  lead: 'Du choix de vos soins jusqu’à la réception de votre colis : voici comment se passe votre commande.',
  journey: {
    id: 'parcours-commande',
    title: 'Le parcours d’une commande',
    titleGhost: ['parcours'],
    intro: 'Quatre étapes simples. Vous commandez sur le site, vous réglez en ligne, puis vous suivez votre commande jusqu’à la livraison.',
    steps: JOURNEY_STEPS,
  },
  delivery: {
    id: 'organisation-des-livraisons',
    title: 'Organisation des livraisons',
    titleGhost: ['livraisons'],
    intro: 'Selon l’endroit où vous vous trouvez, le paiement et la livraison ne se déroulent pas de la même façon.',
    paymentLabel: 'Paiement',
    feeLabel: 'Frais',
    delayLabel: 'Délai',
    stepsLabel: 'Les étapes',
    note: 'Les frais de livraison ne sont pas fixes : ils varient selon la destination. Notre équipe vous communique le montant définitif après avoir vérifié votre commande.',
    cta: 'Une question ? Écrivez-nous sur WhatsApp.',
    back: 'Retour à la boutique',
  },
} as const;

export interface DeliveryZoneHelp {
  type: ZoneTypeValue;
  title: string;
  payment: string;
  fee: string;
  delay: string;
  steps: string[];
}

/** Les trois destinations, dans l'ordre de la page. Acompte et délais viennent des réglages. */
export function deliveryZonesHelp(depositAmount: number, delays: DelaySummary = DEFAULT_DELAYS): DeliveryZoneHelp[] {
  const deposit = formatFcfa(depositAmount);
  const delay = (type: ZoneTypeValue) => `${formatDelay(delays[type])}, à titre indicatif. ${DELAY_DISCLAIMER}`;
  return [
    {
      type: 'ABIDJAN',
      title: 'Livraison à Abidjan',
      payment: `Un acompte de ${deposit} confirme votre commande ; vous réglez le solde à la réception.`,
      fee: `Livraison : ${deliveryFeeDisplay('ABIDJAN')}, selon votre commune. Notre équipe vous communique le montant définitif après avoir vérifié votre commande.`,
      delay: delay('ABIDJAN'),
      steps: [
        'Vous passez commande.',
        `Vous versez en ligne un acompte de ${deposit} pour confirmer votre commande.`,
        'Notre équipe confirme votre commande et prépare vos articles.',
        'La livraison est organisée.',
        'Vous réglez le solde à la réception.',
      ],
    },
    {
      type: 'INTERIOR',
      title: 'À l’intérieur de la Côte d’Ivoire',
      payment: 'Paiement intégral avant l’expédition.',
      fee: `Expédition : ${deliveryFeeAmount('INTERIOR')}, en plus de votre commande. Les frais s’ajoutent automatiquement au total.`,
      delay: delay('INTERIOR'),
      steps: [
        'Vous choisissez votre zone : les frais de livraison s’affichent et s’ajoutent au total.',
        'Vous passez commande.',
        'Vous réglez en ligne la totalité de la commande ainsi que les frais de livraison.',
        'Notre équipe confirme votre commande et organise l’expédition.',
        'Vous êtes informé(e) de l’évolution de votre colis.',
      ],
    },
    {
      type: 'INTERNATIONAL',
      title: 'Livraison internationale',
      payment: 'Paiement intégral avant l’expédition.',
      fee: `Expédition : ${deliveryFeeDisplay('INTERNATIONAL')} pour un colis jusqu’à 1 kg (${INTERNATIONAL_HEAVY_NOTE}), en plus de votre commande. Cette fourchette est indicative : le poids de votre colis est calculé à la commande, et notre équipe vous confirme le montant exact sur WhatsApp avant tout paiement.`,
      delay: delay('INTERNATIONAL'),
      steps: [
        'Vous choisissez votre zone : la fourchette indicative des frais d’expédition s’affiche, et le total reste « à confirmer ».',
        'Vous passez commande : WhatsApp s’ouvre vers notre équipe avec votre message déjà rédigé (produits, poids du colis, destination).',
        'Notre équipe vous confirme les frais d’expédition exacts, puis le total de votre commande.',
        'Vous réglez la totalité (commande et expédition) par le moyen proposé par notre équipe, par exemple TapTap Send. Le paiement en ligne n’est pas proposé à l’international.',
        'Notre équipe expédie votre colis par son circuit habituel et vous informe de son suivi.',
      ],
    },
  ];
}
