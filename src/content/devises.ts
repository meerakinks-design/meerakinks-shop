import { CURRENCIES, type CurrencyCode } from '@/lib/currency';

// Textes de l'affichage des prix en devise (cahier §3.1 bis). Le FCFA reste la seule devise de paiement : chaque texte le dit.

export const CURRENCY_BANNER_LABEL = 'Devise d’affichage des prix';
export const CURRENCY_DECLINE_LABEL = 'Rester en FCFA';
export const CURRENCY_RATE_SOURCE = { label: 'Taux : ExchangeRate-API', href: 'https://www.exchangerate-api.com' } as const;

/** « Vous visitez le site depuis la France. Souhaitez-vous voir les prix en euros (€) ? » */
export function currencyProposal(from: string | null, plural: string): string {
  const question = `Souhaitez-vous voir les prix en ${plural} ?`;
  return from ? `Vous visitez le site depuis ${from}. ${question}` : question;
}

export const CURRENCY_PROPOSAL_NOTE = 'Le paiement se fait toujours en FCFA : le montant dans votre devise est un repère.';

export const currencyAcceptLabel = (code: CurrencyCode): string => `Voir en ${CURRENCIES[code].plural}`;

export const CURRENCY_SELECT_LABEL = 'Devise';
export const CURRENCY_UNAVAILABLE = 'Les taux de change ne sont pas disponibles pour le moment : les prix restent en FCFA.';

/** Sous le panier : les prix sont dans la devise choisie, le total à payer est en FCFA. */
export function cartCurrencyNote(code: CurrencyCode, totalFcfa: string | null): string {
  const paid = totalFcfa ? ` : ${totalFcfa}` : '';
  return `Prix affichés en ${CURRENCIES[code].plural}, à titre indicatif. Le paiement se fait en FCFA${paid}.`;
}

/** Sous les totaux de la commande : les montants sont en FCFA (la devise de paiement), avec le repère dans la devise choisie. */
export function checkoutCurrencyNote(reference: string | null): string {
  return reference ? `Le paiement se fait en FCFA. Pour repère : ${reference}.` : 'Le paiement se fait en FCFA.';
}

export const CURRENCY_CHOICE_TITLE = 'Votre devise d’affichage';

export function currencyChoiceStatus(code: CurrencyCode, remembered = true): string {
  if (code === 'XOF') return 'Les prix sont affichés en FCFA, la devise de paiement.';
  const base = `Les prix sont affichés en ${CURRENCIES[code].plural}, à titre indicatif. Le paiement se fait en FCFA.`;
  return remembered ? base : `${base} Ce choix vaut pour cette visite seulement : activez les préférences pour le garder.`;
}
