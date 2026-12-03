import { describe, expect, it } from 'vitest';
import { clamp01, countAt, easeInOutCubic, easeOutCubic, quadraticPoint, ringFill } from '@/lib/shop/count-up';

// Chiffres clés de la section guide : compteurs 50+ et 99 %, itinéraire du globe.
describe('compteurs animés', () => {
  it('partent de 0 et arrivent EXACTEMENT au chiffre visé, sans jamais le dépasser', () => {
    expect(countAt(50, 0)).toBe(0);
    expect(countAt(50, 1)).toBe(50);
    expect(countAt(99, 1)).toBe(99);
    for (let step = 0; step <= 100; step += 1) {
      const value = countAt(99, step / 100);
      expect(Number.isInteger(value)).toBe(true);
      expect(value).toBeLessThanOrEqual(99);
    }
  });

  it('progressent sans jamais reculer', () => {
    let previous = -1;
    for (let step = 0; step <= 200; step += 1) {
      const value = countAt(99, step / 200);
      expect(value).toBeGreaterThanOrEqual(previous);
      previous = value;
    }
  });

  it('un temps hors de 0 à 1 est ramené dans la course (aucun nombre négatif ni au-dessus du chiffre final)', () => {
    expect(clamp01(-3)).toBe(0);
    expect(clamp01(7)).toBe(1);
    expect(countAt(50, -1)).toBe(0);
    expect(countAt(50, 5)).toBe(50);
  });

  it('l’anneau se remplit au rythme du compteur et s’arrête à 99 %, pas à 100 %', () => {
    expect(ringFill(99, 0)).toBe(0);
    expect(ringFill(99, 1)).toBeCloseTo(0.99, 5);
    expect(ringFill(99, 0.5)).toBeCloseTo(0.99 * easeOutCubic(0.5), 5);
  });
});

describe('itinéraire du globe', () => {
  it('l’adoucissement va de 0 à 1 et passe par 0,5 au milieu', () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(1)).toBe(1);
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5, 5);
  });

  it('le point part du départ et arrive à la destination', () => {
    const from = { x: 50, y: 78 };
    const control = { x: 56, y: 20 };
    const to = { x: 96, y: 38 };
    expect(quadraticPoint(from, control, to, 0)).toEqual(from);
    expect(quadraticPoint(from, control, to, 1)).toEqual(to);
    const middle = quadraticPoint(from, control, to, 0.5);
    expect(middle.y).toBeLessThan(from.y); // la courbe monte : le point ne suit pas la ligne droite
  });
});
