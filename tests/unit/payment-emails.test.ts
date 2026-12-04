import { describe, expect, it } from 'vitest';
import { formatFcfa } from '@/lib/money';
import { paymentIdFromDedupeKey } from '@/server/services/notifications.service';
import { buildPaymentAlertEmail, buildPaymentReceivedEmail } from '@/server/services/email-templates';

const receipt = { customer: { fullName: 'Awa <b>Koné</b>', phone: '+2250700000000', email: 'awa@example.com' }, delivery: { zoneType: 'ABIDJAN' }, amounts: { currency: 'XOF', subtotal: 15000, deliveryFee: 2000, total: 17000, upfrontAmount: 2000 }, items: [] } as never;

describe('email « paiement reçu » (client)', () => {
  it('annonce le montant enregistré et le reste à régler, sans rien inventer', () => {
    const email = buildPaymentReceivedEmail({ reference: 'CMD-7K3M9QXP', receipt, storeName: 'Meëra Kinks', amount: 2000, remaining: 15000 });
    expect(email.subject).toContain('CMD-7K3M9QXP');
    expect(email.text).toContain(`paiement de ${formatFcfa(2000)}`);
    expect(email.text).toContain(`Reste à régler : ${formatFcfa(15000)}`);
    expect(email.html).toContain('Paiement reçu');
  });
  it('commande réglée en totalité', () => {
    const email = buildPaymentReceivedEmail({ reference: 'CMD-7K3M9QXP', receipt, storeName: 'Meëra Kinks', amount: 17000, remaining: 0 });
    expect(email.text).toContain('réglée en totalité');
    expect(email.text).not.toContain('Reste à régler');
  });
  it('total non fixé : aucun reste annoncé', () => {
    const email = buildPaymentReceivedEmail({ reference: 'CMD-7K3M9QXP', receipt, storeName: 'Meëra Kinks', amount: 2000, remaining: null });
    expect(email.text).not.toContain('Reste à régler');
    expect(email.text).not.toContain('réglée en totalité');
  });
  it('échappe le nom du client dans le HTML', () => {
    const email = buildPaymentReceivedEmail({ reference: 'CMD-7K3M9QXP', receipt, storeName: 'Meëra Kinks', amount: 2000, remaining: 0 });
    expect(email.html).not.toContain('<b>Koné</b>');
    expect(email.html).toContain('&lt;b&gt;');
  });
});

describe('email d’alerte à la vendeuse', () => {
  const base = { reference: 'CMD-7K3M9QXP', storeName: 'Meëra Kinks', customerName: 'Awa <i>Koné</i>', amount: 2000, adminUrl: 'https://boutique.example/admin/commandes/o1' };

  it('paiement reçu : annonce l’enregistrement, avec le lien vers la commande', () => {
    const email = buildPaymentAlertEmail({ ...base, outcome: 'RECEIVED', reason: null });
    expect(email.subject).toContain('Paiement en ligne reçu');
    expect(email.text).toContain(`Montant enregistré : ${formatFcfa(2000)}`);
    expect(email.html).toContain('https://boutique.example/admin/commandes/o1');
    expect(email.text).not.toContain('À faire');
  });
  it('à vérifier : dit clairement que RIEN n’a été enregistré, pourquoi, et quoi faire', () => {
    const email = buildPaymentAlertEmail({ ...base, outcome: 'REVIEW', reason: 'La commande est annulée.' });
    expect(email.subject).toContain('à vérifier');
    expect(email.text).toContain('PAS été enregistré');
    expect(email.text).toContain('Pourquoi : La commande est annulée.');
    expect(email.text).toContain('À faire');
    expect(email.text).toContain(`Montant attendu : ${formatFcfa(2000)}`);
  });
  it('échappe le nom du client et le motif dans le HTML', () => {
    const email = buildPaymentAlertEmail({ ...base, outcome: 'REVIEW', reason: '<script>x</script>' });
    expect(email.html).not.toContain('<script>');
    expect(email.html).not.toContain('<i>Koné</i>');
  });
});

describe('paymentIdFromDedupeKey', () => {
  it('lit l’identifiant de transaction après le type', () => {
    expect(paymentIdFromDedupeKey('CMD-7K3M9QXP:PAYMENT_RECEIVED_CUSTOMER:pay_1')).toBe('pay_1');
  });
  it('conserve un identifiant qui contiendrait « : »', () => {
    expect(paymentIdFromDedupeKey('CMD-7K3M9QXP:PAYMENT_ALERT_SELLER:pay:1')).toBe('pay:1');
  });
  it('clé sans identifiant : null', () => {
    expect(paymentIdFromDedupeKey('CMD-7K3M9QXP:NEW_ORDER_SELLER')).toBeNull();
  });
});
