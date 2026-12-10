import { describe, expect, it } from 'vitest';
import { IDEMPOTENCY_KEY_PATTERN } from '@/lib/constants/order';
import {
  buildOrderPayload,
  controlIdFor,
  createIdempotencyKey,
  emptyCheckoutValues,
  estimateCheckoutAmounts,
  firstInvalidField,
  stripAutofilledTrap,
  toFieldErrors,
} from '@/lib/shop/checkout-form';
import { orderInputSchema } from '@/lib/validation/order.schema';

describe('valeurs initiales', () => {
  it('commence à Abidjan avec l’indicatif ivoirien et le champ piège vide', () => {
    const values = emptyCheckoutValues();
    expect(values.zoneType).toBe('ABIDJAN');
    expect(values.dialCode).toBe('225');
    expect(values.companyFax).toBe('');
  });
});

describe('createIdempotencyKey', () => {
  it('produit des clés valides et uniques', () => {
    const keys = new Set(Array.from({ length: 200 }, () => createIdempotencyKey()));
    expect(keys.size).toBe(200);
    for (const key of keys) expect(key).toMatch(IDEMPOTENCY_KEY_PATTERN);
  });
});

describe('buildOrderPayload', () => {
  const values = { ...emptyCheckoutValues(), fullName: 'Awa Koné', phone: '07 00 00 00 00', email: 'awa@example.com', placeName: 'Cocody', address: 'Riviera Palmeraie', infoConfirmed: true };
  const items = [{ productId: 'prod_a', quantity: 2, name: 'ne doit pas partir', unitPrice: 1 }];

  it('n’envoie que des identifiants et des quantités : jamais de prix, de nom de produit ni de total (D-10)', () => {
    const payload = buildOrderPayload(values, items, 'cle-de-test-0123456789');
    expect(payload.items).toEqual([{ productId: 'prod_a', quantity: 2 }]);
    const serialized = JSON.stringify(payload);
    for (const forbidden of ['unitPrice', 'price', 'total', 'subtotal', 'ne doit pas partir']) expect(serialized).not.toContain(forbidden);
  });

  it('la case « recevoir les offres » : jamais cochée d’avance, transmise seulement avec une adresse e-mail', () => {
    expect(emptyCheckoutValues().newsletterOptIn).toBe(false);
    expect(buildOrderPayload({ ...values, newsletterOptIn: true }, items, createIdempotencyKey()).newsletterOptIn).toBe(true);
    expect(buildOrderPayload({ ...values, email: '', newsletterOptIn: true }, items, createIdempotencyKey()).newsletterOptIn).toBe(false);
    expect(buildOrderPayload({ ...values, email: '   ', newsletterOptIn: true }, items, createIdempotencyKey()).newsletterOptIn).toBe(false);
    expect(buildOrderPayload({ ...values, newsletterOptIn: false }, items, createIdempotencyKey()).newsletterOptIn).toBe(false);
    expect(orderInputSchema.safeParse(buildOrderPayload({ ...values, newsletterOptIn: true }, items, createIdempotencyKey())).success).toBe(true);
  });

  it('produit une charge utile que le schéma accepte', () => {
    expect(orderInputSchema.safeParse(buildOrderPayload(values, items, createIdempotencyKey())).success).toBe(true);
  });

  it('transmet la case de vérification : décochée, le schéma refuse la commande', () => {
    expect(buildOrderPayload(values, items, createIdempotencyKey()).infoConfirmed).toBe(true);
    expect(emptyCheckoutValues().infoConfirmed).toBe(false); // jamais cochée d’avance
    const unchecked = orderInputSchema.safeParse(buildOrderPayload({ ...values, infoConfirmed: false }, items, createIdempotencyKey()));
    expect(unchecked.success).toBe(false);
  });

  it('WhatsApp ET e-mail : les deux coordonnées partent au serveur, et il n’y a plus de « moyen de contact » à choisir', () => {
    const payload = buildOrderPayload(values, items, createIdempotencyKey());
    expect(payload.phone).toBe('07 00 00 00 00');
    expect(payload.email).toBe('awa@example.com');
    expect(Object.keys(payload)).not.toContain('contactChannel');
    expect(Object.keys(emptyCheckoutValues())).not.toContain('contactChannel');
    expect(orderInputSchema.safeParse(payload).success).toBe(true);
  });

  it('un champ vide n’est pas « complété » par l’autre : le schéma refuse la commande, champ par champ', () => {
    const noEmail = orderInputSchema.safeParse(buildOrderPayload({ ...values, email: '' }, items, createIdempotencyKey()));
    expect(noEmail.success).toBe(false);
    if (!noEmail.success) expect(Object.keys(noEmail.error.flatten().fieldErrors)).toEqual(['email']);
    const noPhone = orderInputSchema.safeParse(buildOrderPayload({ ...values, phone: '' }, items, createIdempotencyKey()));
    expect(noPhone.success).toBe(false);
    if (!noPhone.success) expect(Object.keys(noPhone.error.flatten().fieldErrors)).toEqual(['phone']);
  });

  it('utilise tel quel l’indicatif tapé par le client, même absent de la liste', () => {
    const payload = buildOrderPayload({ ...values, dialCode: '971', phone: '50 123 4567' }, items, createIdempotencyKey());
    expect(payload.phoneDialCode).toBe('971');
    expect(orderInputSchema.parse(payload).phoneE164).toBe('+971501234567');
  });
});

describe('toFieldErrors', () => {
  it('garde le premier message de chaque champ du formulaire', () => {
    const { errors, general } = toFieldErrors({ fullName: ['Indiquez votre nom et prénom.', 'autre'], phone: ['Numéro invalide'], email: undefined });
    expect(errors).toEqual({ fullName: 'Indiquez votre nom et prénom.', phone: 'Numéro invalide' });
    expect(general).toBeNull();
  });
  it('transforme ce qui n’est pas un champ (panier, clé) en message général', () => {
    const { errors, general } = toFieldErrors({ items: ['Votre panier est vide.'], idempotencyKey: ['Clé invalide'] });
    expect(errors).toEqual({});
    expect(general).toBe('Votre panier est vide.');
  });
  it('accepte l’absence d’erreurs', () => {
    expect(toFieldErrors(undefined)).toEqual({ errors: {}, general: null });
  });
});

describe('focus sur le premier champ invalide', () => {
  it('suit l’ordre de la page, pas l’ordre des erreurs', () => {
    expect(firstInvalidField({ address: 'x', infoConfirmed: 'y', phone: 'z' })).toBe('phone'); // ordre de la page : nom, téléphone… puis la case de vérification en dernier
    expect(firstInvalidField({ email: 'x', address: 'y' })).toBe('email'); // le numéro WhatsApp, puis l’e-mail, puis l’adresse
    expect(controlIdFor('p', 'phone')).toBe('p-phone');
    expect(controlIdFor('p', 'email')).toBe('p-email');
    expect(firstInvalidField({})).toBeNull();
  });
  it('la destination (liste ou champ libre) partage un seul identifiant', () => {
    expect(controlIdFor('p', 'deliveryZoneId')).toBe(controlIdFor('p', 'placeName'));
    expect(controlIdFor('p', 'address')).toBe('p-address');
  });
});

describe('estimateCheckoutAmounts', () => {
  it('Abidjan : 1 000 FCFA de livraison (le minimum de la fourchette 1 000 à 2 500), total estimé, acompte annoncé', () => {
    expect(estimateCheckoutAmounts({ subtotal: 24000, zoneType: 'ABIDJAN', depositAmount: 2000 })).toEqual({ deliveryFee: 1000, total: 25000, upfrontAmount: 2000, parcelWeightGrams: null });
  });
  it('intérieur : 2 500 FCFA, paiement intégral = total', () => {
    expect(estimateCheckoutAmounts({ subtotal: 24000, zoneType: 'INTERIOR', depositAmount: 2000 })).toEqual({ deliveryFee: 2500, total: 26500, upfrontAmount: 26500, parcelWeightGrams: null });
  });
  it('international : frais, total et montant à régler « à confirmer » (null) ; le poids estimé du colis est repris pour annoncer la fourchette', () => {
    expect(estimateCheckoutAmounts({ subtotal: 24000, zoneType: 'INTERNATIONAL', depositAmount: 2000 })).toEqual({ deliveryFee: null, total: null, upfrontAmount: null, parcelWeightGrams: null });
    expect(estimateCheckoutAmounts({ subtotal: 24000, zoneType: 'INTERNATIONAL', depositAmount: 2000, parcelWeightGrams: 1300 })).toEqual({ deliveryFee: null, total: null, upfrontAmount: null, parcelWeightGrams: 1300 });
  });
  it('le poids du colis est ignoré hors international', () => {
    expect(estimateCheckoutAmounts({ subtotal: 24000, zoneType: 'ABIDJAN', depositAmount: 2000, parcelWeightGrams: 1300 }).parcelWeightGrams).toBeNull();
  });
});

describe('stripAutofilledTrap : le remplissage automatique ne fait pas passer un client pour un robot', () => {
  const filled = { ...emptyCheckoutValues(), fullName: 'Awa Koné', phone: '0142507750', dialCode: '225', email: 'awa@example.com' };

  it('vide le champ piège quand il ne contient que la copie du téléphone, de l’e-mail ou du nom saisis', () => {
    for (const echo of ['0142507750', '+225 01 42 50 77 50', '2250142507750', 'awa@example.com', 'AWA KONÉ']) {
      expect(stripAutofilledTrap({ ...filled, companyFax: echo }).companyFax, echo).toBe('');
    }
  });

  it('laisse le champ piège d’un robot : une valeur sans rapport avec la saisie', () => {
    expect(stripAutofilledTrap({ ...filled, companyFax: 'http://spam.example' }).companyFax).toBe('http://spam.example');
    expect(stripAutofilledTrap({ ...filled, companyFax: '1234' }).companyFax).toBe('1234');
  });

  it('ne change rien quand le champ piège est vide', () => {
    expect(stripAutofilledTrap(filled)).toBe(filled);
  });
});
