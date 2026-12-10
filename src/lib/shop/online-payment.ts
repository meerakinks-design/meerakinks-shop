// Règles du paiement en ligne : fonctions PURES (sans base ni réseau), partagées par le service et testées seules.
// Le montant demandé en ligne est TOUJOURS recalculé par le serveur à partir de la commande enregistrée : jamais lu du navigateur.
import type { ZoneTypeValue } from '@/lib/constants/order';
import type { DeliveryStatusValue } from '@/lib/constants/order-status';
import type { SaspayFeeMode } from '@/lib/constants/saspay';
import { checkNewPayment } from '@/lib/shop/order-admin';
import { netPaid, remainingToPay, type PaymentLine } from '@/lib/shop/payments';

export type OnlinePaymentKind = 'DEPOSIT' | 'BALANCE' | 'FULL';

export interface OnlinePaymentOffer {
  kind: OnlinePaymentKind;
  /** FCFA, entier, strictement positif. */
  amount: number;
}

/** Ce que la page de confirmation sait du paiement en ligne (réponse de GET /api/v1/orders/[ref]/pay). */
export interface OnlinePaymentState {
  /** Le paiement en ligne est configuré et ouvert. */
  enabled: boolean;
  /** Ce qu'on propose de payer maintenant ; null s'il n'y a rien à payer en ligne. */
  offer: { amount: number; kind: OnlinePaymentKind } | null;
  /** Montant déjà ENREGISTRÉ par paiement en ligne (vérifié) ; null sinon. Jamais déduit d'une simple redirection. */
  received: { amount: number } | null;
}

export interface OnlinePaymentContext {
  deliveryStatus: DeliveryStatusValue;
  zoneType: ZoneTypeValue;
  total: number | null;
  upfrontAmount: number | null;
  payments: readonly PaymentLine[];
}

/**
 * Ce qu'on propose de payer en ligne MAINTENANT pour cette commande, ou null s'il n'y a rien à proposer.
 *  - Abidjan : l'acompte seulement (le solde se règle à la livraison, comme le disent les textes validés) ;
 *  - ailleurs : le reste à payer (paiement intégral, ou solde si un paiement partiel a déjà été saisi).
 * Le registre a le dernier mot : une offre que `checkNewPayment` refuserait n'est jamais proposée, donc jamais encaissée pour rien.
 */
export function onlinePaymentOffer(context: OnlinePaymentContext): OnlinePaymentOffer | null {
  // International (Afrique comme reste du monde, 8 déc. 2026) : les frais sont confirmés par la vendeuse sur WhatsApp, qui propose elle-même le moyen de paiement
  // (SasPay s'arrête pour toute l'international) : jamais de bouton « Payer en ligne », même une fois le total saisi.
  if (context.zoneType === 'INTERNATIONAL') return null;
  if (context.total === null) return null; // jamais de total inventé : « à confirmer » ne se paie pas
  const live = context.payments.filter((payment) => !payment.voidedAt);
  const paid = netPaid(live);
  const remaining = remainingToPay(context.total, paid);
  if (remaining === null || remaining <= 0) return null;

  let offer: OnlinePaymentOffer;
  if (context.zoneType === 'ABIDJAN') {
    if (context.upfrontAmount === null) return null;
    if (live.some((payment) => payment.kind === 'DEPOSIT' || payment.kind === 'FULL')) return null; // acompte déjà pris : solde à la livraison
    offer = { kind: 'DEPOSIT', amount: Math.min(context.upfrontAmount, remaining) };
  } else {
    offer = { kind: paid > 0 ? 'BALANCE' : 'FULL', amount: remaining };
  }
  if (!Number.isInteger(offer.amount) || offer.amount <= 0) return null;
  const check = checkNewPayment({ deliveryStatus: context.deliveryStatus, zoneType: context.zoneType, total: context.total, payments: context.payments }, offer);
  return check.ok ? offer : null;
}

/** Montant tel que l'attend l'API : chaîne décimale (« 2000.00 »), jamais un nombre à virgule flottante. */
export function toDecimalAmount(amount: number): string {
  if (!Number.isInteger(amount) || amount <= 0) throw new RangeError('Montant invalide : entier positif attendu.');
  return `${amount}.00`;
}

/**
 * Lit un montant renvoyé par l'API (« 2000.00 », « 2000 », 2000) en FCFA entier. Une partie décimale non nulle, un signe, un format
 * inattendu → null : on ne devine pas un montant.
 */
export function parseProviderAmount(value: unknown): number | null {
  const text = typeof value === 'number' ? (Number.isFinite(value) ? String(value) : '') : typeof value === 'string' ? value.trim() : '';
  const match = /^(\d{1,12})(?:\.(\d{1,4}))?$/.exec(text);
  if (!match) return null;
  if (match[2] !== undefined && /[1-9]/.test(match[2])) return null;
  return Number(match[1]);
}

export interface PaidAmountCheck {
  /** Montant attendu pour la tentative (FCFA). */
  expected: number;
  feeMode: SaspayFeeMode;
  /** Montant du paiement si l'API le renvoie (champ `amount`) ; absent sinon. */
  amount?: unknown;
  /** Montant net revenu au marchand (champ `net_amount`). */
  netAmount?: unknown;
}

/**
 * Le montant confirmé par le prestataire est-il celui qu'on attendait ?
 *  - `amount` fourni : il doit être exactement le montant attendu, quel que soit le mode des frais ;
 *  - sinon on se fie à `net_amount` : égal au montant attendu si les frais s'AJOUTENT (ADD_ON), compris entre 0 (exclu) et le montant
 *    attendu s'ils sont PRÉLEVÉS (DEDUCTED) puisque les frais exacts ne sont pas connus ici.
 * Rien d'exploitable → faux : on ne crédite jamais « au hasard ».
 */
export function paidAmountAcceptable(check: PaidAmountCheck): boolean {
  if (check.amount !== undefined && check.amount !== null) return parseProviderAmount(check.amount) === check.expected;
  const net = parseProviderAmount(check.netAmount);
  if (net === null || net <= 0) return false;
  return check.feeMode === 'ADD_ON' ? net === check.expected : net <= check.expected;
}

// ---------------------------------------------------------------------------
// Rattacher un événement du prestataire à une tentative
// ---------------------------------------------------------------------------

export interface WebhookHints {
  /** Identifiant de la transaction (celui qu'on vérifie et qui deviendra `providerRef`). */
  paymentId: string | null;
  /** Nos propres identifiants renvoyés dans `metadata` (le plus fiable). */
  attemptIds: string[];
  /** Identifiants de session de paiement vus dans les données. */
  sessionIds: string[];
  /** Références de commande (CMD-XXXXXXXX) lues dans `metadata` ou dans le libellé. */
  references: string[];
}

const REFERENCE_IN_TEXT = /\bCMD-[0-9A-HJKMNP-TV-Z]{8}\b/g;
const SESSION_KEYS = ['checkout_session', 'checkout_session_id', 'session_id', 'checkout_id', 'checkout'] as const;
const TEXT_KEYS = ['description', 'reference', 'merchant_reference', 'external_reference', 'order_reference'] as const;
const MAX_HINT_LENGTH = 120;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const asId = (value: unknown): string | null => (typeof value === 'string' && value.trim() !== '' && value.length <= MAX_HINT_LENGTH ? value.trim() : null);
const unique = (values: (string | null)[]): string[] => [...new Set(values.filter((value): value is string => value !== null))];

/**
 * Lit, avec indulgence, ce que contiennent les `data` d'un événement ou d'une vérification. La forme exacte de `data` n'est pas
 * garantie par la spécification : on cherche nos identifiants à plusieurs endroits plausibles, et RIEN n'est crédité sans que le
 * montant attendu de la tentative corresponde (voir `paidAmountAcceptable`). Seuls des identifiants courts sont retenus.
 */
export function extractHints(...sources: unknown[]): WebhookHints {
  const attemptIds: (string | null)[] = [];
  const sessionIds: (string | null)[] = [];
  const references: (string | null)[] = [];
  let paymentId: string | null = null;

  for (const source of sources) {
    if (!isRecord(source)) continue;
    paymentId ??= asId(source['payment_id']) ?? asId(source['id']);

    const metadata = source['metadata'];
    if (isRecord(metadata)) {
      attemptIds.push(asId(metadata['attempt_id']));
      references.push(asId(metadata['order_reference']));
    }
    for (const key of SESSION_KEYS) {
      const value = source[key];
      sessionIds.push(asId(value));
      if (isRecord(value)) sessionIds.push(asId(value['id']), asId(value['slug']));
    }
    for (const key of TEXT_KEYS) {
      const value = source[key];
      if (typeof value === 'string') for (const found of value.match(REFERENCE_IN_TEXT) ?? []) references.push(found);
    }
  }
  return { paymentId, attemptIds: unique(attemptIds), sessionIds: unique(sessionIds), references: unique(references) };
}
