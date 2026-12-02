import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { RECEIPT_TEXT } from '@/content/receipt';
import { CONFIRMED_RECEIPT_STATUSES, hasReceipt, isConfirmedStatus, recapFromAdminOrder } from '@/lib/shop/receipt-download';
import { buildTicketModel, receiptFilename } from '@/lib/shop/receipt-ticket';

const read = (file: string) => readFileSync(path.join(__dirname, '..', '..', file), 'utf8');

const ORDER = {
  reference: 'CMD-AB12CD34',
  zoneType: 'ABIDJAN' as const,
  shippingCity: 'Cocody',
  shippingCountry: 'Côte d’Ivoire',
  subtotal: 21_500,
  deliveryFee: 1_000,
  total: 22_500,
  upfrontAmount: 2_000,
  items: [
    { productNameSnapshot: 'Duo orange', variantLabelSnapshot: null, unitPriceSnapshot: 11_500, quantity: 1, lineTotal: 11_500 },
    { productNameSnapshot: 'Mousse Kinky', variantLabelSnapshot: '250 ml', unitPriceSnapshot: 5_000, quantity: 2, lineTotal: 10_000 },
  ],
};
const ISSUED = new Date('2026-12-01T09:30:00Z');

describe('reçu téléchargeable depuis l’admin', () => {
  it('le récapitulatif vient de la commande : lignes, frais et total à jour', () => {
    const recap = recapFromAdminOrder(ORDER);
    expect(recap.reference).toBe('CMD-AB12CD34');
    expect(recap.placeLabel).toBe('Cocody (Abidjan)');
    expect(recap.lines.map((line) => line.name)).toEqual(['Duo orange', 'Mousse Kinky — 250 ml']);
    expect(recap.total).toBe(22_500);
    expect(recapFromAdminOrder({ ...ORDER, zoneType: 'INTERNATIONAL', shippingCity: 'Paris', shippingCountry: 'France' }).placeLabel).toBe('Paris, France');
  });

  it('avant confirmation : le même ticket que la cliente (paiement non reçu) ; après : « commande confirmée »', () => {
    const recap = recapFromAdminOrder(ORDER);
    const pending = buildTicketModel(recap, { shopName: 'Meëra Kinks', issuedAt: ISSUED });
    expect(pending.stamp).toBe('PAIEMENT EN ATTENTE');
    expect(pending.stampTone).toBe('pending');
    const confirmed = buildTicketModel(recap, { shopName: 'Meëra Kinks', issuedAt: ISSUED, confirmed: true });
    expect(confirmed.stamp).toBe('COMMANDE CONFIRMÉE');
    expect(confirmed.stampNote).toBe('Commande prise en charge par notre équipe.');
    expect(confirmed.stampTone).toBe('confirmed');
    // Mêmes lignes, mêmes montants, même référence : seul le tampon et les étapes changent.
    expect(confirmed.lines).toEqual(pending.lines);
    expect(confirmed.totals).toEqual(pending.totals);
    expect(confirmed.reference).toBe(pending.reference);
    expect(confirmed.steps).toEqual([...RECEIPT_TEXT.confirmedSteps]);
  });

  it('le reçu confirmé ne dit jamais qu’un paiement est reçu (RM-10)', () => {
    const confirmed = buildTicketModel(recapFromAdminOrder(ORDER), { issuedAt: ISSUED, confirmed: true });
    const text = [confirmed.stamp, confirmed.stampNote, confirmed.stepsIntro, ...confirmed.steps].join(' ');
    expect(text).not.toMatch(/paiement reçu|payé|réglé|encaiss/i);
    expect(text).not.toMatch(/vendeuse/i);
  });

  it('frais et total « à confirmer » tant que non fixés, même après confirmation', () => {
    const model = buildTicketModel(recapFromAdminOrder({ ...ORDER, deliveryFee: null, total: null }), { issuedAt: ISSUED, confirmed: true });
    expect(model.totals.find((row) => row.emphasis)?.value).toBe('à confirmer');
  });

  it('statuts : en attente = version d’attente ; confirmée et suivantes = confirmé ; annulée = pas de reçu', () => {
    expect(CONFIRMED_RECEIPT_STATUSES).toEqual(['CONFIRMED', 'PREPARING', 'SHIPPED', 'DELIVERED']);
    expect(isConfirmedStatus('PENDING')).toBe(false);
    for (const status of CONFIRMED_RECEIPT_STATUSES) expect(isConfirmedStatus(status)).toBe(true);
    expect(hasReceipt('CANCELLED')).toBe(false);
    expect(hasReceipt('PENDING')).toBe(true);
  });

  it('nom de fichier : le reçu confirmé se distingue', () => {
    expect(receiptFilename('CMD-AB12CD34')).toBe('recu-CMD-AB12CD34.png');
    expect(receiptFilename('CMD-AB12CD34', true)).toBe('recu-CMD-AB12CD34-confirme.png');
  });

  it('la fiche commande propose le bouton, et la confirmation télécharge le reçu tout de suite', () => {
    const page = read('src/app/admin/(protege)/commandes/[id]/page.tsx');
    expect(page).toContain('<OrderReceipt');
    expect(page).toContain('receipt={{ recap');
    const actions = read('src/components/admin/OrderActions.tsx');
    expect(actions).toContain('downloadAdminReceipt(receipt.recap');
    expect(actions).toContain('confirmed: true');
    expect(actions).toMatch(/Le reçu n’a pas pu être téléchargé/);
    expect(read('src/components/admin/OrderReceipt.tsx')).toContain('role="alert"');
  });
});
