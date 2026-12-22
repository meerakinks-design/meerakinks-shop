import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { AUDIT_ACTIONS } from '@/lib/constants/audit';
import { WALK_IN_PLACE_LABEL } from '@/lib/constants/walk-in';
import { formatPhoneDisplay, isEmailOnlyPhone, walkInPhone } from '@/lib/shop/phone';
import type { OrderRecap } from '@/lib/shop/order-types';
import { recapFromAdminOrder } from '@/lib/shop/receipt-download';
import { buildTicketModel } from '@/lib/shop/receipt-ticket';
import { buildWalkInTicketModel, isPickupRecap, paymentKindFor } from '@/lib/shop/walk-in-ticket';
import { walkInSaleSchema } from '@/lib/validation/walk-in-sale.schema';
import { renderReceiptPng } from '@/server/integrations/receipt-image';

// Vente sur place (onglet « Reçu ») : validation, ticket, fiche client sans numéro, navigation du téléphone.

const read = (file: string) => readFileSync(path.join(process.cwd(), file), 'utf8');
const ISSUED = new Date('2026-12-09T10:30:00.000Z');

const pickup: OrderRecap = {
  reference: 'CMD-7K3M9QXA',
  zoneType: 'ABIDJAN',
  placeLabel: WALK_IN_PLACE_LABEL,
  lines: [{ name: 'Beurre de karité fouetté — Vanille 250 ml', quantity: 2, unitPrice: 6500, lineTotal: 13000 }],
  subtotal: 13000,
  deliveryFee: 0,
  total: 13000,
  upfrontAmount: 13000,
};
const delivered: OrderRecap = { ...pickup, placeLabel: 'Cocody (Abidjan)', deliveryFee: 1000, total: 14000, upfrontAmount: 2000 };

const body = {
  idempotencyKey: 'vente-sur-place-0123456789',
  items: [{ productId: 'prod-1', variantId: null, quantity: 2 }],
  fullName: ' Awa Koné ',
  paidAmount: 13000,
  paymentMethod: 'CASH',
};

describe('validation de la vente sur place', () => {
  it('accepte une vente simple : nom nettoyé, aucun numéro, remise en main propre', () => {
    const parsed = walkInSaleSchema.parse(body);
    expect(parsed.fullName).toBe('Awa Koné');
    expect(parsed.phoneE164).toBeNull();
    expect(parsed.deliveryZoneId).toBeUndefined();
    expect(parsed.paidAmount).toBe(13000);
  });

  it('normalise le numéro s’il est donné, le refuse s’il est faux', () => {
    expect(walkInSaleSchema.parse({ ...body, phone: '07 00 00 00 00' }).phoneE164).toBe('+2250700000000');
    expect(walkInSaleSchema.safeParse({ ...body, phone: '123' }).success).toBe(false);
  });

  it('refuse : aucun produit, nom trop court, produit en double, montant négatif ou décimal, mode inconnu', () => {
    expect(walkInSaleSchema.safeParse({ ...body, items: [] }).success).toBe(false);
    expect(walkInSaleSchema.safeParse({ ...body, fullName: 'A' }).success).toBe(false);
    const twice = [{ productId: 'prod-1', quantity: 1 }, { productId: 'prod-1', quantity: 2 }];
    expect(walkInSaleSchema.safeParse({ ...body, items: twice }).success).toBe(false);
    expect(walkInSaleSchema.safeParse({ ...body, paidAmount: -1 }).success).toBe(false);
    expect(walkInSaleSchema.safeParse({ ...body, paidAmount: 10.5 }).success).toBe(false);
    expect(walkInSaleSchema.safeParse({ ...body, paymentMethod: 'ONLINE' }).success).toBe(false); // « En ligne » est réservé au système
  });

  it('n’accepte aucun prix : une clé « price » envoyée à la main est ignorée', () => {
    const parsed = walkInSaleSchema.parse({ ...body, items: [{ productId: 'prod-1', quantity: 1, price: 1 }], total: 1 });
    expect(JSON.stringify(parsed)).not.toContain('"price"');
    expect(JSON.stringify(parsed)).not.toContain('"total"');
  });
});

describe('montant de la livraison en champ libre', () => {
  it('accepte un montant libre, y compris 0 (livraison offerte) ; absent = tarif de la destination', () => {
    const withZone = { ...body, deliveryZoneId: 'zone-1' };
    expect(walkInSaleSchema.parse(withZone).deliveryFee).toBeUndefined();
    expect(walkInSaleSchema.parse({ ...withZone, deliveryFee: 2500 }).deliveryFee).toBe(2500);
    expect(walkInSaleSchema.parse({ ...withZone, deliveryFee: 0 }).deliveryFee).toBe(0);
  });

  it('refuse un montant négatif, décimal, absurde ou qui n’est pas un nombre', () => {
    for (const deliveryFee of [-1, 10.5, 10_000_001, '1000', null]) {
      expect(walkInSaleSchema.safeParse({ ...body, deliveryZoneId: 'zone-1', deliveryFee }).success).toBe(false);
    }
  });

  it('les prix des produits et le total restent relus en base (seule la livraison est libre)', () => {
    const parsed = walkInSaleSchema.parse({ ...body, deliveryZoneId: 'zone-1', deliveryFee: 500, total: 1, subtotal: 1 });
    expect(JSON.stringify(parsed)).not.toContain('"total"');
    expect(JSON.stringify(parsed)).not.toContain('"subtotal"');
  });

  it('le service applique le montant saisi à la place du tarif de la zone, seulement quand il y a livraison', () => {
    const service = readFileSync(path.join(process.cwd(), 'src/server/services/walk-in-sale.service.ts'), 'utf8');
    expect(service).toContain('const fee = delivery && input.deliveryFee !== undefined ? input.deliveryFee : gridFee;');
    expect(service).toContain('deliveryFeeEdited');
  });

  it('le formulaire propose un champ libre prérempli avec le tarif de la destination et l’envoie', () => {
    const form = readFileSync(path.join(process.cwd(), 'src/components/admin/WalkInReceipt.tsx'), 'utf8');
    expect(form).toContain('id="sale-fee"');
    expect(form).toContain('value={feeTouched ? feeInput : String(zone.fee)}');
    expect(form).toContain('deliveryFee: fee');
    expect(form).toContain('Champ libre');
  });
});

describe('type de l’encaissement', () => {
  it('intégral s’il couvre le total ; sinon acompte à Abidjan, solde ailleurs', () => {
    expect(paymentKindFor('ABIDJAN', 14000, 14000)).toBe('FULL');
    expect(paymentKindFor('ABIDJAN', 5000, 14000)).toBe('DEPOSIT');
    expect(paymentKindFor('INTERIOR', 5000, 14000)).toBe('BALANCE');
    expect(paymentKindFor('INTERNATIONAL', 5000, 14000)).toBe('BALANCE');
  });
});

describe('ticket d’une vente sur place', () => {
  it('remise en main propre : seulement TOTAL et paiement reçu, pas de livraison ni d’étapes, tampon « paiement confirmé »', () => {
    expect(isPickupRecap(pickup)).toBe(true);
    const model = buildWalkInTicketModel(pickup, { shopName: 'Meëra Kinks', issuedAt: ISSUED, paidAmount: 13000 });
    expect(model.placeLabel).toBe(WALK_IN_PLACE_LABEL);
    expect(model.totals.map((row) => row.label)).toEqual(['TOTAL', 'Paiement reçu', 'Reste à régler']);
    expect(model.totals.find((row) => row.label === 'Reste à régler')!.value).toBe('0 FCFA');
    expect(model.steps).toEqual([]);
    expect(model.stepsIntro).toBe('');
    expect(model.stamp).toBe('PAIEMENT CONFIRMÉ');
    expect(model.barcodeText).toBe('CMD-7K3M9QXA');
  });

  it('paiement partiel : le reste à régler est affiché', () => {
    const model = buildWalkInTicketModel(pickup, { issuedAt: ISSUED, paidAmount: 5000 });
    expect(model.totals.find((row) => row.label === 'Reste à régler')!.value).toBe('8 000 FCFA');
    expect(model.stampNote).toContain('Reste à régler');
  });

  it('avec livraison : sous-total, frais, TOTAL et paiement ; plus d’acompte « pour confirmer »', () => {
    expect(isPickupRecap(delivered)).toBe(false);
    const model = buildWalkInTicketModel(delivered, { issuedAt: ISSUED, paidAmount: 14000 });
    const labels = model.totals.map((row) => row.label);
    expect(labels).toEqual(['Sous-total', 'Frais de livraison', 'TOTAL', 'Paiement reçu', 'Reste à régler']);
    expect(model.steps.length).toBeGreaterThan(0);
    expect(model.placeLabel).toBe('Cocody (Abidjan)');
  });

  it('le ticket n’a aucune donnée personnelle', () => {
    const model = buildWalkInTicketModel(pickup, { issuedAt: ISSUED, paidAmount: 13000 });
    const flat = JSON.stringify(model);
    for (const secret of ['Awa', 'Koné', '0700000000', 'sur-place:']) expect(flat).not.toContain(secret);
  });

  it('une commande du site garde son ticket habituel (rien n’a changé pour elle)', () => {
    const site = buildTicketModel(delivered, { issuedAt: ISSUED });
    expect(site.totals.map((row) => row.label)).toContain('Acompte pour confirmer');
    expect(site.steps.length).toBeGreaterThan(0);
  });

  it('le téléchargement depuis la fiche commande reconnaît une vente remise en main propre', () => {
    const recap = recapFromAdminOrder({ reference: 'CMD-7K3M9QXA', zoneType: 'ABIDJAN', shippingCity: WALK_IN_PLACE_LABEL, shippingCountry: 'Côte d’Ivoire', subtotal: 13000, deliveryFee: 0, total: 13000, upfrontAmount: 13000, items: [{ productNameSnapshot: 'Beurre', variantLabelSnapshot: null, unitPriceSnapshot: 6500, quantity: 2, lineTotal: 13000 }] });
    expect(recap.placeLabel).toBe(WALK_IN_PLACE_LABEL);
    expect(isPickupRecap(recap)).toBe(true);
  });

  it('se dessine en PNG (serveur) sans « étapes suivantes », sans plantage', async () => {
    const png = await renderReceiptPng(buildWalkInTicketModel(pickup, { shopName: 'Meëra Kinks', issuedAt: ISSUED, paidAmount: 13000 }));
    expect([...png.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
    expect(png.length).toBeGreaterThan(10_000);
  });
});

describe('fiche client sans numéro', () => {
  it('une cliente venue en boutique sans numéro n’a ni numéro affiché ni lien WhatsApp', () => {
    const phone = walkInPhone('ABCD123456');
    expect(isEmailOnlyPhone(phone)).toBe(true);
    expect(formatPhoneDisplay(phone)).toBe('Non communiqué');
    expect(formatPhoneDisplay('email:awa@example.com')).toBe('Non communiqué (e-mail)');
    expect(isEmailOnlyPhone('+2250700000000')).toBe(false);
  });
});

describe('navigation du téléphone : Vente, Catalogue, Boutique', () => {
  const nav = read('src/components/admin/AdminNav.tsx');

  it('l’onglet « Reçu » est dans le groupe Catalogue', () => {
    expect(nav).toMatch(/href: '\/admin\/recu', label: 'Reçu'[^}]*group: 'Catalogue'/);
    expect(read('src/lib/constants/walk-in.ts')).toContain("'/admin/recu'");
  });

  it('trois onglets en bas, la seconde barre s’ouvre au-dessus et se referme au second appui', () => {
    expect(nav).toMatch(/label: 'Vente'/);
    expect(nav).toMatch(/label: 'Catalogue'/);
    expect(nav).toMatch(/label: 'Boutique'/);
    expect(nav).toContain('setOpen(expanded ? null : tab.group)');
    expect(nav).toContain('aria-expanded={expanded}');
    expect(nav).toContain("key !== 'Escape'");
  });

  it('l’ordinateur garde sa barre latérale : les entrées réservées au téléphone n’y figurent pas', () => {
    expect(nav).toContain('!item.mobileOnly &&');
    expect(nav).toMatch(/href: '\/', label: 'Voir la boutique'[^}]*mobileOnly: true/);
    expect(nav).not.toContain("href: '/admin/parametres'");
  });

  it('la feuille de style place la seconde barre au-dessus de la première et ne touche pas à l’ordinateur', () => {
    const css = read('src/styles/admin.css');
    expect(css).toMatch(/\.admin-subnav \{[^}]*bottom: calc\(100% \+ 0\.5rem\)/);
    expect(css).toContain('.admin-root .admin-nav-tabs, .admin-root .admin-header-brand'); // masquée à partir de 900 px, comme avant
  });
});

describe('journal d’audit', () => {
  it('la vente sur place a son action', () => {
    expect(AUDIT_ACTIONS).toContain('ORDER_WALK_IN_CREATED');
  });
});
