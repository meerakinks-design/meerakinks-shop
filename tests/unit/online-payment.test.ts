import { describe, expect, it } from 'vitest';
import { extractHints, onlinePaymentOffer, paidAmountAcceptable, parseProviderAmount, toDecimalAmount, type OnlinePaymentContext } from '@/lib/shop/online-payment';
import type { PaymentLine } from '@/lib/shop/payments';

const line = (kind: PaymentLine['kind'], amount: number, voidedAt: Date | null = null): PaymentLine => ({ kind, amount, voidedAt });
const order = (overrides: Partial<OnlinePaymentContext> = {}): OnlinePaymentContext => ({
  deliveryStatus: 'PENDING',
  zoneType: 'ABIDJAN',
  total: 17000,
  upfrontAmount: 2000,
  payments: [],
  ...overrides,
});

describe('onlinePaymentOffer', () => {
  it('Abidjan : propose l’acompte, jamais le total', () => {
    expect(onlinePaymentOffer(order())).toEqual({ kind: 'DEPOSIT', amount: 2000 });
  });
  it('Abidjan : plus rien à payer en ligne une fois l’acompte pris (le solde se règle à la livraison)', () => {
    expect(onlinePaymentOffer(order({ payments: [line('DEPOSIT', 2000)] }))).toBeNull();
  });
  it('Abidjan : un acompte annulé se repropose', () => {
    expect(onlinePaymentOffer(order({ payments: [line('DEPOSIT', 2000, new Date())] }))).toEqual({ kind: 'DEPOSIT', amount: 2000 });
  });
  it('Abidjan : l’acompte ne dépasse jamais le reste à payer', () => {
    expect(onlinePaymentOffer(order({ total: 1500, upfrontAmount: 2000 }))).toEqual({ kind: 'DEPOSIT', amount: 1500 });
  });
  it('Abidjan sans acompte fixé : rien', () => {
    expect(onlinePaymentOffer(order({ upfrontAmount: null }))).toBeNull();
  });
  it('intérieur : le paiement intégral, frais compris', () => {
    expect(onlinePaymentOffer(order({ zoneType: 'INTERIOR', total: 12500, upfrontAmount: 12500 }))).toEqual({ kind: 'FULL', amount: 12500 });
  });
  it('international (Afrique comprise, 8 déc. 2026) : jamais de paiement en ligne, même avec un total saisi', () => {
    expect(onlinePaymentOffer(order({ zoneType: 'INTERNATIONAL', total: 31000, upfrontAmount: 31000 }))).toBeNull();
    expect(onlinePaymentOffer(order({ zoneType: 'INTERNATIONAL', total: null, upfrontAmount: null }))).toBeNull();
  });
  it('ailleurs qu’à Abidjan, après un paiement partiel : le solde restant', () => {
    expect(onlinePaymentOffer(order({ zoneType: 'INTERIOR', total: 12500, upfrontAmount: 12500, payments: [line('BALANCE', 5000)] }))).toEqual({ kind: 'BALANCE', amount: 7500 });
  });
  it('commande annulée, déjà payée ou sans total : rien', () => {
    expect(onlinePaymentOffer(order({ deliveryStatus: 'CANCELLED' }))).toBeNull();
    expect(onlinePaymentOffer(order({ zoneType: 'INTERIOR', total: 12500, upfrontAmount: 12500, payments: [line('FULL', 12500)] }))).toBeNull();
    expect(onlinePaymentOffer(order({ total: null }))).toBeNull();
  });
});

describe('toDecimalAmount', () => {
  it('écrit un montant en chaîne décimale', () => {
    expect(toDecimalAmount(2000)).toBe('2000.00');
    expect(toDecimalAmount(31000)).toBe('31000.00');
  });
  it('refuse un montant nul, négatif ou à virgule', () => {
    for (const bad of [0, -5, 1.5, Number.NaN]) expect(() => toDecimalAmount(bad)).toThrow(RangeError);
  });
});

describe('parseProviderAmount', () => {
  it('lit les formats de l’API', () => {
    expect(parseProviderAmount('2000.00')).toBe(2000);
    expect(parseProviderAmount('2000')).toBe(2000);
    expect(parseProviderAmount(2000)).toBe(2000);
    expect(parseProviderAmount(' 2000.0 ')).toBe(2000);
  });
  it('ne devine jamais : fraction, signe, texte, vide → null', () => {
    for (const bad of ['2000.50', '-5', 'abc', '', '1e3', '2 000', null, undefined, Number.NaN, {}]) expect(parseProviderAmount(bad)).toBeNull();
  });
});

describe('paidAmountAcceptable', () => {
  it('`amount` fourni : doit être exactement le montant attendu, quel que soit le mode des frais', () => {
    expect(paidAmountAcceptable({ expected: 2000, feeMode: 'DEDUCTED', amount: '2000.00', netAmount: '1950.00' })).toBe(true);
    expect(paidAmountAcceptable({ expected: 2000, feeMode: 'ADD_ON', amount: '2000.00' })).toBe(true);
    expect(paidAmountAcceptable({ expected: 2000, feeMode: 'DEDUCTED', amount: '1000.00', netAmount: '1000.00' })).toBe(false);
  });
  it('sans `amount`, frais AJOUTÉS : le net doit être égal au montant attendu', () => {
    expect(paidAmountAcceptable({ expected: 2000, feeMode: 'ADD_ON', netAmount: '2000.00' })).toBe(true);
    expect(paidAmountAcceptable({ expected: 2000, feeMode: 'ADD_ON', netAmount: '1950.00' })).toBe(false);
  });
  it('sans `amount`, frais PRÉLEVÉS : le net est positif et ne dépasse pas le montant attendu', () => {
    expect(paidAmountAcceptable({ expected: 2000, feeMode: 'DEDUCTED', netAmount: '1950.00' })).toBe(true);
    expect(paidAmountAcceptable({ expected: 2000, feeMode: 'DEDUCTED', netAmount: '2000.00' })).toBe(true);
    expect(paidAmountAcceptable({ expected: 2000, feeMode: 'DEDUCTED', netAmount: '2500.00' })).toBe(false);
    expect(paidAmountAcceptable({ expected: 2000, feeMode: 'DEDUCTED', netAmount: '0.00' })).toBe(false);
  });
  it('rien d’exploitable : on ne crédite pas', () => {
    expect(paidAmountAcceptable({ expected: 2000, feeMode: 'DEDUCTED' })).toBe(false);
    expect(paidAmountAcceptable({ expected: 2000, feeMode: 'DEDUCTED', netAmount: 'beaucoup' })).toBe(false);
  });
});

describe('extractHints', () => {
  it('retrouve l’identifiant de transaction et nos identifiants dans `metadata`', () => {
    const hints = extractHints({ id: 'pay_1', metadata: { attempt_id: 'att_9', order_reference: 'CMD-7K3M9QXP' } });
    expect(hints).toEqual({ paymentId: 'pay_1', attemptIds: ['att_9'], sessionIds: [], references: ['CMD-7K3M9QXP'] });
  });
  it('`payment_id` passe avant `id`', () => {
    expect(extractHints({ id: 'sess_1', payment_id: 'pay_2' }).paymentId).toBe('pay_2');
  });
  it('lit la référence de commande dans le libellé', () => {
    expect(extractHints({ id: 'p', description: 'Commande CMD-7K3M9QXP — Meëra Kinks' }).references).toEqual(['CMD-7K3M9QXP']);
  });
  it('lit la session à plusieurs endroits plausibles (texte ou objet)', () => {
    expect(extractHints({ id: 'p', checkout_session: 'cs_1' }).sessionIds).toEqual(['cs_1']);
    expect(extractHints({ id: 'p', checkout: { id: 'cs_2', slug: 'abc' } }).sessionIds).toEqual(['cs_2', 'abc']);
  });
  it('fusionne plusieurs sources sans écraser le premier identifiant de transaction', () => {
    const hints = extractHints({ id: 'pay_1' }, { id: 'pay_other', metadata: { attempt_id: 'att_1' } });
    expect(hints.paymentId).toBe('pay_1');
    expect(hints.attemptIds).toEqual(['att_1']);
  });
  it('ignore ce qui n’est pas un identifiant court et propre', () => {
    const hints = extractHints({ id: 'x'.repeat(500), metadata: { attempt_id: 42, order_reference: '' }, description: 'sans référence' }, 'pas un objet', null, [1, 2]);
    expect(hints).toEqual({ paymentId: null, attemptIds: [], sessionIds: [], references: [] });
  });
});
