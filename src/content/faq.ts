import { DEFAULT_DELAYS, NO_DELIVERY_NOTES, faqDelayAnswer, type DelaySummary, type DeliveryNotes } from '@/lib/shop/delivery-delay';
import { formatFcfa } from '@/lib/money';
import { INTERNATIONAL_HEAVY_NOTE, PAYMENT_METHODS_TEXT, deliveryFeeAmount, deliveryFeeDisplay } from '@/content/livraison';

export interface FaqItem {
  question: string;
  answer: string;
}

// Textes v1.0 (§2.12). Les montants viennent des paramètres, jamais écrits en dur. Les délais restent INDICATIFS :
// ils ne sont jamais présentés comme une garantie.
export function faqItems(depositAmount: number, storeName = 'Meëra Kinks', delays: DelaySummary = DEFAULT_DELAYS, notes: DeliveryNotes = NO_DELIVERY_NOTES): FaqItem[] {
  const deposit = formatFcfa(depositAmount);
  return [
    {
      question: 'Comment choisir les soins adaptés à mon besoin ?',
      answer:
        'La gamme est organisée par besoin et par couleur. Repérez la famille qui correspond à votre routine, puis consultez la fiche de chaque produit pour découvrir ses caractéristiques et ses conseils d’utilisation.',
    },
    {
      question: 'Comment passer une commande ?',
      answer:
        'Choisissez vos produits, ajoutez-les au panier puis remplissez le formulaire de commande, avec votre numéro WhatsApp et votre adresse e-mail (les deux sont obligatoires). Votre commande est enregistrée sur le site et vous recevez une confirmation par e-mail, puis un e-mail à chaque étape. Notre équipe vérifie les informations, confirme la disponibilité et vous communique les modalités de paiement et de livraison. Elle ne vous écrit sur WhatsApp qu’en cas de souci avec votre commande.',
    },
    {
      question: 'Quels sont les moyens de paiement ?',
      answer: `À Abidjan, un acompte de ${deposit} est demandé pour confirmer la commande. Le solde est réglé à la livraison. Hors d’Abidjan (ailleurs en Côte d’Ivoire) et à l’international (hors Côte d’Ivoire), le paiement intégral est requis avant expédition. ${PAYMENT_METHODS_TEXT} Notre équipe vous communique les modalités après avoir confirmé votre commande.`,
    },
    {
      question: 'Pourquoi dois-je verser un acompte à Abidjan ?',
      answer: `L’acompte de ${deposit} permet de confirmer votre commande. Le solde est réglé à la réception. Notre équipe vous communique les modalités de paiement après avoir vérifié votre commande.`,
    },
    {
      question: 'Livrez-vous hors d’Abidjan (ailleurs en Côte d’Ivoire) et à l’étranger ?',
      answer:
        'Oui, les commandes de l’intérieur du pays et de l’étranger peuvent être étudiées. Notre équipe vérifie votre destination, la disponibilité des produits et les modalités d’expédition avant de confirmer la commande.',
    },
    {
      question: 'Quels sont les frais de livraison ?',
      answer:
        `Les frais dépendent de votre zone : ${deliveryFeeDisplay('ABIDJAN')} à Abidjan (selon la commune ; notre équipe vous communique le montant définitif après avoir vérifié votre commande), ${deliveryFeeAmount('INTERIOR')} à l’intérieur du pays (tarif fixe) et ${deliveryFeeDisplay('INTERNATIONAL')} à l’international pour un colis jusqu’à 1 kg (${INTERNATIONAL_HEAVY_NOTE}) : cette fourchette est indicative, notre équipe vous confirme le montant exact sur WhatsApp. À Abidjan et à l’intérieur du pays, les frais s’ajoutent au total dès que vous choisissez votre zone ; à l’international, le total vous est confirmé avec les frais. Pour les commandes hors d’Abidjan, les frais d’expédition sont inclus dans le montant à régler avant l’envoi.`,
    },
    {
      question: 'Quels sont les délais de livraison ?',
      // Délais des zones actives (réglages de livraison) + précisions de la vendeuse : jamais présentés comme une garantie.
      answer: [faqDelayAnswer(delays), notes.leadTimeNote, notes.rules].filter(Boolean).join(' '),
    },
    {
      question: 'Puis-je modifier ou annuler ma commande ?',
      answer:
        'Contactez rapidement notre équipe sur WhatsApp en indiquant votre référence de commande. La possibilité de modification ou d’annulation dépend de l’état de préparation de la commande. Les modalités de remboursement doivent être confirmées par notre équipe.',
    },
    {
      question: `Comment contacter ${storeName} ?`,
      answer:
        'Vous pouvez nous écrire sur WhatsApp ou utiliser le formulaire de contact. Après l’envoi de votre commande, la confirmation et le suivi arrivent par e-mail ; notre équipe ne vous contacte sur WhatsApp qu’en cas de souci avec votre commande.',
    },
  ];
}
