import { describe, expect, it } from 'vitest';
import { ORDER_MESSAGE_ASK, ORDER_MESSAGE_ASK_OUTSIDE_AFRICA } from '@/content/livraison';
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

describe('livraison hors d’Afrique', () => {
  it('ne concerne que la zone « international » avec un pays saisi', () => {
    expect(isOutsideAfrica('INTERNATIONAL', 'France')).toBe(true);
    expect(isOutsideAfrica('INTERNATIONAL', 'Sénégal')).toBe(false);
    expect(isOutsideAfrica('INTERNATIONAL', '')).toBe(false);
    expect(isOutsideAfrica('INTERNATIONAL', undefined)).toBe(false);
    expect(isOutsideAfrica('ABIDJAN', 'France')).toBe(false);
    expect(isOutsideAfrica('INTERIOR', 'France')).toBe(false);
  });

  it('WhatsApp s’ouvre vers l’équipe uniquement pour un pays non africain ET un client qui n’a pas choisi l’e-mail', () => {
    expect(shouldHandOffToWhatsapp({ zoneType: 'INTERNATIONAL', country: 'France', emailOnly: false })).toBe(true);
    expect(shouldHandOffToWhatsapp({ zoneType: 'INTERNATIONAL', country: 'France', emailOnly: true })).toBe(false);
    expect(shouldHandOffToWhatsapp({ zoneType: 'INTERNATIONAL', country: 'Ghana', emailOnly: false })).toBe(false);
    expect(shouldHandOffToWhatsapp({ zoneType: 'ABIDJAN', country: 'Côte d’Ivoire', emailOnly: false })).toBe(false);
    expect(shouldHandOffToWhatsapp({ zoneType: 'INTERIOR', country: 'Côte d’Ivoire', emailOnly: false })).toBe(false);
  });
});

const MESSAGE_INPUT: OrderMessageInput = {
  reference: 'CMD-7K3M9QXP',
  zoneType: 'INTERNATIONAL',
  placeLabel: 'Lyon, France',
  lines: [{ name: 'Sérum éclat', quantity: 1, unitPrice: 12000, lineTotal: 12000 }],
  subtotal: 12000,
  deliveryFee: 6000,
  total: 18000,
  upfrontAmount: 18000,
  storeName: 'Meëra Kinks',
  customerName: 'Awa Koné',
  phone: '+33 6 12 34 56 78',
  address: '12 rue des Fleurs',
  note: null,
  depositAmount: 2000,
};

describe('message WhatsApp prérempli', () => {
  it('hors d’Afrique : demande à l’équipe de proposer les moyens de paiement disponibles', () => {
    const message = buildOrderMessage({ ...MESSAGE_INPUT, outsideAfrica: true });
    expect(message).toContain(ORDER_MESSAGE_ASK_OUTSIDE_AFRICA);
    expect(message).toContain('proposer les moyens de paiement disponibles');
    expect(message).not.toContain(ORDER_MESSAGE_ASK);
    expect(message).toContain('- Destination : Lyon, France');
    expect(message).toContain('CMD-7K3M9QXP');
  });

  it('autres cas : la phrase habituelle, inchangée', () => {
    const message = buildOrderMessage(MESSAGE_INPUT);
    expect(message).toContain(ORDER_MESSAGE_ASK);
    expect(message).not.toContain(ORDER_MESSAGE_ASK_OUTSIDE_AFRICA);
  });

  it('ne contient jamais le mot « vendeuse » (texte vu par la cliente)', () => {
    expect(buildOrderMessage({ ...MESSAGE_INPUT, outsideAfrica: true })).not.toMatch(/vendeuse/i);
  });
});

describe('paiement en ligne', () => {
  const context: OnlinePaymentContext = { deliveryStatus: 'NEW' as never, zoneType: 'INTERNATIONAL', total: 18000, upfrontAmount: 18000, payments: [] };

  it('n’est jamais proposé pour une livraison hors d’Afrique (le prestataire n’encaisse pas ces paiements)', () => {
    expect(onlinePaymentOffer({ ...context, outsideAfrica: true })).toBeNull();
  });

  it('reste proposé pour une destination africaine : le montant intégral est demandé', () => {
    expect(onlinePaymentOffer({ ...context, outsideAfrica: false })).toEqual({ kind: 'FULL', amount: 18000 });
  });
});
