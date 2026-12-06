import { describe, expect, it } from 'vitest';
import { buildOrderMessage, type OrderMessageInput } from '@/lib/shop/order-message';
import { formatFcfa } from '@/lib/money';
import { buildReceiptData, type ReceiptInput } from '@/server/services/receipt.service';

const message = (overrides: Partial<OrderMessageInput> = {}): string =>
  buildOrderMessage({
    reference: 'CMD-7K3M9QXP',
    zoneType: 'ABIDJAN',
    placeLabel: 'Cocody (Abidjan)',
    lines: [
      { name: 'Sérum éclat', quantity: 2, unitPrice: 10000, lineTotal: 20000 },
      { name: 'Savon noir', quantity: 1, unitPrice: 4000, lineTotal: 4000 },
    ],
    subtotal: 24000,
    deliveryFee: null,
    total: null,
    upfrontAmount: 2000,
    storeName: 'Awa Beauty',
    customerName: 'Awa Koné',
    phone: '+225 07 00 00 00 00',
    address: 'Riviera Palmeraie\nPortail bleu',
    note: null,
    depositAmount: 2000,
    ...overrides,
  });

describe('message WhatsApp', () => {
  const full = (overrides: Partial<OrderMessageInput> = {}) => message({ deliveryFee: 1000, total: 25000, ...overrides });

  it('suit exactement le format demandé : salutation, informations client, commande, récapitulatif, paiement, formule de fin', () => {
    const text = full();
    expect(text).toBe(
      [
        'Bonjour l’équipe Awa Beauty,',
        '',
        'Je viens de passer ma commande CMD-7K3M9QXP.',
        '',
        '*INFORMATIONS CLIENT*',
        '',
        '- Nom : Awa Koné',
        '- Téléphone : +225 07 00 00 00 00',
        '- Destination : Cocody (Abidjan)',
        '- Adresse : Riviera Palmeraie, Portail bleu',
        '',
        '*MA COMMANDE*',
        '',
        `- Sérum éclat (× 2) : ${formatFcfa(20000)}`,
        `- Savon noir : ${formatFcfa(4000)}`,
        '',
        '*RÉCAPITULATIF*',
        '',
        `- Sous-total : ${formatFcfa(24000)}`,
        `- Livraison : de ${new Intl.NumberFormat('fr-FR').format(1000)} à ${formatFcfa(2500)}`, // Abidjan : fourchette selon la commune
        `- Total : ${formatFcfa(25000)}`,
        '',
        '*PAIEMENT*',
        '',
        `- Acompte à verser pour confirmer : ${formatFcfa(2000)}`,
        `- Solde à régler à la livraison : ${formatFcfa(23000)}`,
        '',
        'Je souhaite recevoir les modalités de paiement ainsi que les informations concernant la livraison.',
        '',
        'Merci !',
      ].join('\n'),
    );
  });

  it('hors d’Abidjan : paiement intégral avant expédition, ni acompte ni solde (RM-05, RM-06)', () => {
    const outside = full({ zoneType: 'INTERIOR', placeLabel: 'Bouaké, Côte d’Ivoire', deliveryFee: 2500, total: 26500, upfrontAmount: 26500 });
    expect(outside).toContain(`- Paiement intégral à régler avant l’expédition : ${formatFcfa(26500)}`);
    expect(outside).not.toContain('Acompte');
    expect(outside).not.toContain('Solde');
    expect(outside).toContain(`- Livraison : ${formatFcfa(2500)}`); // tarif fixe : pas de « à partir de » hors d’Abidjan
  });

  it('ajoute la note du client sur une seule ligne, sinon rien', () => {
    expect(full()).not.toContain('Note :');
    expect(full({ note: 'Appelez avant\nde passer' })).toContain('- Note : Appelez avant de passer');
  });

  it('frais inconnus (ancienne commande) : « à confirmer », jamais un chiffre inventé (RM-03)', () => {
    const text = message({ deliveryFee: null, total: null });
    expect(text).toContain('- Livraison : à confirmer');
    expect(text).toContain('- Total : à confirmer');
  });

  it('ne contient jamais de numéro de paiement (RM-08)', () => {
    expect(full()).not.toMatch(/wave\s*:?\s*\+?\d/i);
  });
});

const receiptInput = (): ReceiptInput => ({
  issuedAt: new Date('2026-11-17T10:00:00.000Z'),
  shop: { name: 'Awa Beauty', legalName: 'Awa Beauty SARL', address: 'Abidjan', contactPhone: null, contactEmail: null },
  depositAmount: 2000,
  customer: { fullName: 'Awa Koné', phone: '+2250700000000', email: null },
  delivery: { zoneType: 'ABIDJAN', country: 'Côte d’Ivoire', city: 'Cocody', address: 'Riviera Palmeraie' },
  lines: [{ name: 'Sérum éclat', unitPrice: 10000, quantity: 2, lineTotal: 20000 }],
  subtotal: 20000,
  deliveryFee: null,
  total: null,
  upfrontAmount: 2000,
});

describe('données du reçu (RM-24)', () => {
  it('fige la boutique, le client, la livraison, les lignes et les montants', () => {
    const receipt = buildReceiptData(receiptInput());
    expect(receipt.version).toBe(1);
    expect(receipt.issuedAt).toBe('2026-11-17T10:00:00.000Z');
    expect(receipt.amounts).toEqual({ currency: 'XOF', subtotal: 20000, deliveryFee: null, total: null, upfrontAmount: 2000 });
    expect(receipt.paymentTerms).toContain('acompte');
  });

  it('est une copie : modifier ensuite les données sources ne change pas le reçu', () => {
    const input = receiptInput();
    const receipt = buildReceiptData(input);
    input.customer.fullName = 'Autre';
    input.lines[0]!.name = 'Produit renommé';
    input.shop.name = 'Autre boutique';
    expect(receipt.customer.fullName).toBe('Awa Koné');
    expect(receipt.lines[0]?.name).toBe('Sérum éclat');
    expect(receipt.shop.name).toBe('Awa Beauty');
  });

  it('est du JSON pur (stockable tel quel) et ne contient aucun numéro de paiement', () => {
    const receipt = buildReceiptData(receiptInput());
    expect(JSON.parse(JSON.stringify(receipt))).toEqual(receipt);
    expect(JSON.stringify(receipt).toLowerCase()).not.toContain('wave');
  });
});
