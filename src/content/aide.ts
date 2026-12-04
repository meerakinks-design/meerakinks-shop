import type { ZoneTypeValue } from '@/lib/constants/order';
import { deliveryFeeAmount, deliveryFeeDisplay } from '@/content/livraison';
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

const JOURNEY_STEPS: readonly JourneyStep[] = [
  {
    title: 'Vous passez commande',
    text: 'Parcourez la boutique, choisissez vos articles, les variantes disponibles et les quantités, puis renseignez vos informations :',
    items: ['Nom et prénom', 'Numéro de téléphone (WhatsApp)', 'Adresse ou destination', 'Commune ou ville', 'Informations complémentaires si nécessaire'],
  },
  {
    title: 'Votre commande est enregistrée',
    text: 'Dès que vous validez :',
    items: [
      'une référence unique est attribuée à votre commande',
      'votre commande est enregistrée sur le site',
      'vous pouvez télécharger votre reçu',
      'notre équipe reçoit une notification avec toutes les informations de votre commande',
    ],
  },
  {
    title: 'Nous vous contactons sur WhatsApp',
    text: 'Après réception de votre commande, notre équipe vous contacte, principalement sur WhatsApp, afin de :',
    items: [
      'vérifier les informations fournies',
      'confirmer la disponibilité des articles',
      'confirmer les quantités et les variantes',
      'vous confirmer le montant à payer',
      'vous expliquer les modalités de paiement',
    ],
  },
  {
    title: 'Paiement et préparation',
    text: 'Le paiement dépend du type de commande et de votre destination. Une fois les conditions de paiement respectées, nous préparons votre commande et organisons son acheminement.',
    items: [],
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
    intro: 'Quatre étapes simples. Votre commande est enregistrée sur le site, puis notre équipe la confirme avec vous sur WhatsApp.',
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
    services: {
      title: 'Qui livre ?',
      text: 'Selon votre destination, la livraison peut être assurée par l’un de ces services :',
      items: ['Licy Express', 'Yango', 'Zoliv Express', 'Un livreur personnel'],
      note: 'Les frais de livraison ne sont pas fixes : ils varient selon la destination et le transporteur. Notre équipe vous communique le montant définitif après avoir vérifié votre commande.',
    },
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
        'Notre équipe confirme la disponibilité des articles.',
        `Vous versez un acompte de ${deposit} pour confirmer votre commande.`,
        'Nous préparons vos articles.',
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
        'Notre équipe vérifie la disponibilité des articles.',
        'Vous réglez la totalité de la commande ainsi que les frais de livraison.',
        'Nous organisons l’expédition.',
        'Vous êtes informé(e) de l’évolution de votre colis.',
      ],
    },
    {
      type: 'INTERNATIONAL',
      title: 'Livraison internationale',
      payment: 'Paiement intégral avant l’expédition.',
      fee: `Expédition : ${deliveryFeeAmount('INTERNATIONAL')} pour les pays d’Afrique et d’Europe, en plus de votre commande. Les frais s’ajoutent automatiquement au total.`,
      delay: delay('INTERNATIONAL'),
      steps: [
        'Vous choisissez votre zone : les frais d’expédition s’affichent et s’ajoutent au total.',
        'Vous passez commande.',
        'Notre équipe vérifie la disponibilité des articles.',
        'Vous effectuez le paiement intégral (par Wave, ou par TapTapSend depuis l’étranger).',
        'Nous organisons l’expédition par notre circuit habituel.',
        'Nous vous informons du suivi de votre colis.',
      ],
    },
  ];
}
