import { describe, expect, it } from 'vitest';
import { ORDER_MESSAGE_ASK, ORDER_MESSAGE_ASK_INTERNATIONAL } from '@/content/livraison';
import { isAfricanCountry, isOutsideAfrica, normalizePlaceName } from '@/lib/shop/destination-region';
import { buildOrderMessage, type OrderMessageInput } from '@/lib/shop/order-message';
import { onlinePaymentOffer, type OnlinePaymentContext } from '@/lib/shop/online-payment';
import { shouldHandOffToWhatsapp } from '@/lib/shop/whatsapp';

describe('pays africain ou non', () => {
  it('reconnaît les pays d’Afrique, avec ou sans accents, majuscules, ponctuation, en français ou en anglais', () => {
    for (const country of ['Sénégal', 'senegal', 'SÉNÉGAL', 'Côte d’Ivoire', "cote d'ivoire", 'Cote d Ivoire', 'Burkina Faso', 'Bénin', 'RDC', 'République démocratique du Congo', 'Afrique du Sud', 'South Africa', 'Ivory Coast', 'Maroc', 'Egypt', 'Guinée-Bissau', 'Dakar, Sénégal']) {
      expect(isAfricanCountry(country), country).toBe(true);
    }
  });

  it('un pays hors d’Afrique n’est pas africain', () => {
    for (const country of ['France', 'Canada', 'États-Unis', 'Belgique', 'Chine', 'Royaume-Uni', 'Brésil', 'Papouasie-Nouvelle-Guinée', 'Amérique du Sud']) {
      expect(isAfricanCountry(country), country).toBe(false);
    }
  });

  it('compare par mots entiers : « Nigeria » n’est pas « Niger » mais les deux sont africains ; « Somalie » ne contient pas « Mali » par accident', () => {
    expect(isAfricanCountry('Nigeria')).toBe(true);
    expect(isAfricanCountry('Niger')).toBe(true);
    expect(isAfricanCountry('Somalie')).toBe(true);
    expect(isAfricanCountry('Malte')).toBe(false);
    expect(isAfricanCountry('Oman')).toBe(false);
    expect(normalizePlaceName('Côte d’Ivoire')).toBe(' cote d ivoire ');
  });

  it('prudence : un pays inconnu ou mal écrit compte comme hors d’Afrique (la vendeuse sera consultée), jamais l’inverse', () => {
    expect(isAfricanCountry('Sénégall')).toBe(false);
    expect(isAfricanCountry('')).toBe(false);
    expect(isAfricanCountry('   ')).toBe(false);
    expect(isAfricanCountry(null)).toBe(false);
    expect(isAfricanCountry(undefined)).toBe(false);
  });
});

describe('livraison hors d’Afrique (repère conservé ; la remise WhatsApp ne dépend plus du pays)', () => {
  it('ne concerne que la zone « international » avec un pays saisi', () => {
    expect(isOutsideAfrica('INTERNATIONAL', 'France')).toBe(true);
    expect(isOutsideAfrica('INTERNATIONAL', 'Sénégal')).toBe(false);
    expect(isOutsideAfrica('INTERNATIONAL', '')).toBe(false);
    expect(isOutsideAfrica('INTERNATIONAL', undefined)).toBe(false);
    expect(isOutsideAfrica('ABIDJAN', 'France')).toBe(false);
    expect(isOutsideAfrica('INTERIOR', 'France')).toBe(false);
  });

  // 8 déc. 2026 : TOUTE commande internationale, Afrique comprise, ouvre WhatsApp vers l'équipe (le pays ne change plus rien).
  it('WhatsApp s’ouvre vers l’équipe pour toute commande internationale (Afrique comprise), sauf client « e-mail seulement »', () => {
    expect(shouldHandOffToWhatsapp({ zoneType: 'INTERNATIONAL', emailOnly: false })).toBe(true);
    expect(shouldHandOffToWhatsapp({ zoneType: 'INTERNATIONAL', emailOnly: true })).toBe(false);
    expect(shouldHandOffToWhatsapp({ zoneType: 'ABIDJAN', emailOnly: false })).toBe(false);
    expect(shouldHandOffToWhatsapp({ zoneType: 'INTERIOR', emailOnly: false })).toBe(false);
  });
});

const MESSAGE_INPUT: OrderMessageInput = {
  reference: 'CMD-7K3M9QXP',
  zoneType: 'INTERNATIONAL',
  placeLabel: 'Lyon, France',
  lines: [{ name: 'Sérum éclat', quantity: 1, unitPrice: 12000, lineTotal: 12000 }],
  subtotal: 12000,
  deliveryFee: null,
  total: null,
  upfrontAmount: null,
  parcelWeightGrams: 1300,
  storeName: 'Meëra Kinks',
  customerName: 'Awa Koné',
  phone: '+33 6 12 34 56 78',
  address: '12 rue des Fleurs',
  note: null,
  depositAmount: 2000,
};

describe('message WhatsApp prérempli', () => {
  const flat = (text: string) => text.replace(/[\u202f\u00a0]/g, ' ');

  it('international : poids du colis, fourchette indicative, frais et total « à confirmer », demande des frais exacts puis des moyens de paiement', () => {
    const message = flat(buildOrderMessage(MESSAGE_INPUT));
    expect(message).toContain(ORDER_MESSAGE_ASK_INTERNATIONAL);
    expect(message).toContain('confirmer les frais d’expédition exacts');
    expect(message).toContain('proposer les moyens de paiement disponibles');
    expect(message).not.toContain(ORDER_MESSAGE_ASK);
    expect(message).toContain('- Destination : Lyon, France');
    expect(message).toContain('CMD-7K3M9QXP');
    expect(message).toContain('- Poids estimé du colis : 1,30 kg');
    expect(message).toContain('- Frais d’expédition indicatifs : à partir de 12 000 FCFA (à confirmer)');
    expect(message).toContain('- Livraison : à partir de 12 000 FCFA, à confirmer');
    expect(message).toMatch(/- Total : à confirmer \(/);
    expect(message).toContain('- Paiement intégral avant l’expédition, frais d’expédition compris : montant à confirmer');
  });

  it('colis léger : la fourchette « de 6 500 à 12 000 FCFA » ; poids inconnu : « à peser »', () => {
    expect(flat(buildOrderMessage({ ...MESSAGE_INPUT, parcelWeightGrams: 800 }))).toContain('- Frais d’expédition indicatifs : de 6 500 à 12 000 FCFA (à confirmer)');
    expect(flat(buildOrderMessage({ ...MESSAGE_INPUT, parcelWeightGrams: null }))).toContain('- Poids estimé du colis : à peser');
  });

  it('autres zones : la phrase habituelle, sans bloc « colis »', () => {
    const message = buildOrderMessage({ ...MESSAGE_INPUT, zoneType: 'ABIDJAN', placeLabel: 'Cocody (Abidjan)', deliveryFee: 1000, total: 13000, upfrontAmount: 2000, parcelWeightGrams: undefined });
    expect(message).toContain(ORDER_MESSAGE_ASK);
    expect(message).not.toContain(ORDER_MESSAGE_ASK_INTERNATIONAL);
    expect(message).not.toContain('COLIS ET EXPÉDITION');
  });

  it('ne contient jamais le mot « vendeuse » (texte vu par la cliente)', () => {
    expect(buildOrderMessage(MESSAGE_INPUT)).not.toMatch(/vendeuse/i);
  });
});

describe('paiement en ligne', () => {
  const context: OnlinePaymentContext = { deliveryStatus: 'NEW' as never, zoneType: 'INTERNATIONAL', total: 18000, upfrontAmount: 18000, payments: [] };

  it('n’est jamais proposé à l’international, Afrique comprise, même une fois le total saisi (la vendeuse propose elle-même le moyen de paiement)', () => {
    expect(onlinePaymentOffer(context)).toBeNull();
    expect(onlinePaymentOffer({ ...context, total: null, upfrontAmount: null })).toBeNull();
  });

  it('reste proposé en Côte d’Ivoire : l’intérieur du pays paie le montant intégral', () => {
    expect(onlinePaymentOffer({ ...context, zoneType: 'INTERIOR' })).toEqual({ kind: 'FULL', amount: 18000 });
  });
});
