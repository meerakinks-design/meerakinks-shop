import { describe, expect, it } from 'vitest';
import { DELIVERY_STATUSES, PAYMENT_STATUSES, PAYMENT_STATUS_EMOJI, PAYMENT_STATUS_LABELS } from '@/lib/constants/order-status';
import { nextMove } from '@/lib/shop/order-next-move';

describe('prochain mouvement de la vendeuse', () => {
  it('En attente (acompte attendu) → confirmer la commande', () => {
    expect(nextMove('PENDING', 'DEPOSIT_DUE')?.label).toBe('Confirmer la commande');
    expect(nextMove('PENDING', 'TO_CONFIRM')?.label).toBe('Confirmer la commande');
    expect(nextMove('PENDING', 'DEPOSIT_PAID')?.label).toBe('Confirmer la commande');
  });
  it('Confirmée → expédition ou livraison', () => {
    expect(nextMove('CONFIRMED', 'DEPOSIT_PAID')?.label).toMatch(/expédier ou livrer/i);
    expect(nextMove('PREPARING', 'DEPOSIT_PAID')?.label).toBe('Expédier ou livrer');
  });
  it('commande partie → confirmer la livraison, après avoir demandé au client (e-mail ou WhatsApp)', () => {
    const move = nextMove('SHIPPED', 'PAID');
    expect(move?.label).toBe('Confirmer la livraison ou l’expédition');
    expect(move?.hint).toMatch(/e-mail ou WhatsApp/);
    expect(move?.hint).toMatch(/confirme la livraison sur le site/);
  });
  it('livrée et réglée : plus rien à faire ; livrée avec un solde dû : encaisser', () => {
    expect(nextMove('DELIVERED', 'PAID')).toBeNull();
    expect(nextMove('DELIVERED', 'DEPOSIT_PAID')?.label).toBe('Encaisser le solde');
  });
  it('annulée : rembourser seulement s’il y a de l’argent encaissé', () => {
    expect(nextMove('CANCELLED', 'CANCELLED')).toBeNull();
    expect(nextMove('CANCELLED', 'DEPOSIT_DUE')).toBeNull();
    expect(nextMove('CANCELLED', 'DEPOSIT_PAID')?.label).toBe('Rembourser le client');
    expect(nextMove('CANCELLED', 'REFUNDED')).toBeNull();
  });
  it('chaque combinaison de statuts répond sans erreur, avec un libellé et une aide non vides', () => {
    for (const delivery of DELIVERY_STATUSES) {
      for (const payment of PAYMENT_STATUSES) {
        const move = nextMove(delivery, payment);
        if (move) {
          expect(move.label.length).toBeGreaterThan(3);
          expect(move.hint.length).toBeGreaterThan(10);
        }
      }
    }
  });
});

describe('emoji du statut de paiement', () => {
  it('⏳ en attente, 💰 argent reçu, ❌ annulé', () => {
    expect(PAYMENT_STATUS_EMOJI.DEPOSIT_DUE).toBe('⏳');
    expect(PAYMENT_STATUS_EMOJI.TO_CONFIRM).toBe('⏳');
    expect(PAYMENT_STATUS_EMOJI.DEPOSIT_PAID).toBe('💰');
    expect(PAYMENT_STATUS_EMOJI.PARTIALLY_PAID).toBe('💰');
    expect(PAYMENT_STATUS_EMOJI.PAID).toBe('💰');
    expect(PAYMENT_STATUS_EMOJI.CANCELLED).toBe('❌');
  });
  it('aucun statut de paiement n’est oublié', () => {
    expect(Object.keys(PAYMENT_STATUS_EMOJI).sort()).toEqual(Object.keys(PAYMENT_STATUS_LABELS).sort());
  });
});
