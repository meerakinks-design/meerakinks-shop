import { describe, expect, it } from 'vitest';
import {
  EASE_SECONDS,
  IDLE_SPEED,
  MAX_SPEED,
  SCROLL_GAIN,
  approach,
  copiesNeeded,
  laneSign,
  splitLanes,
  targetSpeed,
  wrap,
} from '@/lib/shop/kinetic-loop';

// 8 déc. 2026 : section Témoignages, boucle cinétique (2 colonnes sur ordinateur autour de l'affiche fixe, 3 lignes sur téléphone) pilotée par le défilement de la page (Lenis).
describe('boucle cinétique : sens des pistes selon le défilement', () => {
  it('téléphone (3 pistes), page défilée vers le HAUT : les lignes du haut et du bas vont vers la gauche (+1), celle du milieu vers la droite (-1)', () => {
    expect([0, 1, 2].map((lane) => laneSign(lane, -1))).toEqual([1, -1, 1]);
  });

  it('téléphone (3 pistes), page défilée vers le BAS : les trois pistes font l’inverse', () => {
    expect([0, 1, 2].map((lane) => laneSign(lane, 1))).toEqual([-1, 1, -1]);
  });

  it('à chaque instant la piste du milieu va à l’opposé de ses deux voisines, et un changement de sens inverse les trois', () => {
    for (const scroll of [1, -1] as const) {
      expect(laneSign(1, scroll)).toBe(-laneSign(0, scroll));
      expect(laneSign(2, scroll)).toBe(laneSign(0, scroll));
    }
    for (const lane of [0, 1, 2]) expect(laneSign(lane, 1)).toBe(-laneSign(lane, -1));
  });

  it('ordinateur (2 colonnes), page défilée vers le HAUT : la colonne de droite monte (+1), celle de gauche descend (-1)', () => {
    expect([0, 1].map((lane) => laneSign(lane, -1, 2))).toEqual([-1, 1]);
  });

  it('ordinateur (2 colonnes), page défilée vers le BAS : l’inverse, la colonne de gauche monte (+1), celle de droite descend (-1)', () => {
    expect([0, 1].map((lane) => laneSign(lane, 1, 2))).toEqual([1, -1]);
  });

  it('ordinateur : à chaque instant les deux colonnes vont en sens contraires, et un changement de sens inverse les deux', () => {
    for (const scroll of [1, -1] as const) expect(laneSign(0, scroll, 2)).toBe(-laneSign(1, scroll, 2));
    for (const lane of [0, 1]) expect(laneSign(lane, 1, 2)).toBe(-laneSign(lane, -1, 2));
  });

  it('le nombre de pistes ne change rien à trois pistes (valeur par défaut) : le téléphone garde son comportement', () => {
    for (const scroll of [1, -1] as const) for (const lane of [0, 1, 2]) expect(laneSign(lane, scroll)).toBe(laneSign(lane, scroll, 3));
  });
});

describe('boucle cinétique : vitesse', () => {
  it('au repos, la piste avance quand même (défilement continu) dans son sens', () => {
    expect(targetSpeed(1, 0)).toBe(IDLE_SPEED);
    expect(targetSpeed(-1, 0)).toBe(-IDLE_SPEED);
  });

  it('elle accélère avec la vitesse de la page, sans jamais dépasser le maximum', () => {
    expect(targetSpeed(1, 400)).toBeCloseTo(IDLE_SPEED + SCROLL_GAIN * 400, 6);
    expect(targetSpeed(-1, -400)).toBeCloseTo(-(IDLE_SPEED + SCROLL_GAIN * 400), 6);
    expect(targetSpeed(1, 1e9)).toBe(MAX_SPEED);
    expect(targetSpeed(-1, 1e9)).toBe(-MAX_SPEED);
  });

  it('changer de sens ralentit d’abord (jamais de saut) : la vitesse passe par zéro avant de repartir', () => {
    let speed = IDLE_SPEED;
    const seen: number[] = [];
    for (let frame = 0; frame < 120; frame += 1) {
      speed = approach(speed, -IDLE_SPEED, 1 / 60);
      seen.push(speed);
    }
    expect(seen[0]).toBeLessThan(IDLE_SPEED);
    expect(seen[0]).toBeGreaterThan(0);
    expect(seen.some((value) => Math.abs(value) < 2)).toBe(true);
    expect(seen.at(-1)).toBeCloseTo(-IDLE_SPEED, 0);
    expect(seen.every((value, index) => index === 0 || value <= seen[index - 1]!)).toBe(true);
  });

  it('l’adoucissement ne dépend pas du nombre d’images par seconde', () => {
    let a = 0;
    let b = 0;
    for (let i = 0; i < 60; i += 1) a = approach(a, 100, 1 / 60);
    for (let i = 0; i < 30; i += 1) b = approach(b, 100, 1 / 30);
    expect(a).toBeCloseTo(b, 6);
    expect(a).toBeCloseTo(100 * (1 - Math.exp(-1 / EASE_SECONDS)), 6);
  });

  it('un temps nul ne change rien', () => {
    expect(approach(5, 100, 0)).toBe(5);
    expect(approach(5, 100, -1)).toBe(5);
  });
});

describe('boucle cinétique : raccord sans saut', () => {
  it('wrap ramène toute position dans [0, tour[ (négatives comprises) : la piste boucle dans les deux sens', () => {
    expect(wrap(0, 100)).toBe(0);
    expect(wrap(99.5, 100)).toBe(99.5);
    expect(wrap(100, 100)).toBe(0);
    expect(wrap(250, 100)).toBe(50);
    expect(wrap(-1, 100)).toBe(99);
    expect(wrap(-250, 100)).toBe(50);
  });

  it('une longueur nulle, négative ou invalide ne produit ni NaN ni boucle infinie', () => {
    expect(wrap(10, 0)).toBe(0);
    expect(wrap(10, -5)).toBe(0);
    expect(wrap(10, Number.NaN)).toBe(0);
  });

  it('après un tour complet la piste revient exactement au même endroit (la copie suivante prend la place de la première)', () => {
    const length = 842.5;
    let position = 0;
    for (let i = 0; i < 100; i += 1) position = wrap(position + length / 100, length);
    // Retour au point de départ : 0, ou tout juste sous la longueur (arrondi des décimales), c'est la même place sur le cercle.
    expect(Math.min(position, length - position)).toBeCloseTo(0, 6);
  });

  it('copiesNeeded : au moins deux copies, assez pour remplir la fenêtre quel que soit le sens', () => {
    expect(copiesNeeded(800, 2000)).toBe(2);
    expect(copiesNeeded(800, 800)).toBe(2);
    expect(copiesNeeded(2000, 800)).toBe(4);
    expect(copiesNeeded(0, 800)).toBe(2);
    expect(copiesNeeded(800, 0)).toBe(2);
    for (const [windowSize, length] of [[756, 600], [343, 1200], [1000, 333]] as const) {
      expect((copiesNeeded(windowSize, length) - 1) * length).toBeGreaterThanOrEqual(windowSize);
    }
  });
});

describe('boucle cinétique : répartition des retours', () => {
  it('trois pistes, un retour après l’autre, dans l’ordre (les plus récents en haut ou à gauche)', () => {
    expect(splitLanes([1, 2, 3, 4, 5, 6, 7])).toEqual([[1, 4, 7], [2, 5], [3, 6]]);
  });

  it('aucun retour n’est perdu ni dupliqué', () => {
    const items = Array.from({ length: 11 }, (_, i) => i);
    expect(splitLanes(items).flat().sort((a, b) => a - b)).toEqual(items);
  });

  it('ordinateur : deux colonnes, un retour après l’autre (gauche, droite, gauche…), sans rien perdre', () => {
    expect(splitLanes([1, 2, 3, 4, 5, 6, 7], 2)).toEqual([[1, 3, 5, 7], [2, 4, 6]]);
    const items = Array.from({ length: 10 }, (_, i) => i);
    expect(splitLanes(items, 2).flat().sort((a, b) => a - b)).toEqual(items);
  });

  it('peu de retours : les pistes restent au nombre demandé (certaines peuvent être vides)', () => {
    expect(splitLanes(['a'])).toEqual([['a'], [], []]);
    expect(splitLanes([])).toEqual([[], [], []]);
  });
});
