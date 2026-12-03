import { describe, expect, it } from 'vitest';
import { Effects, MAX_BUGS, bugAlpha } from '@/lib/smash/effects';
import { TRAP_KIND, TRAP_PALETTE_INDEX, mulberry32, type SmashEvent } from '@/lib/smash/engine';

const event = (overrides: Partial<SmashEvent> = {}): SmashEvent => ({ potId: 1, kind: 'jar', size: 'medium', paletteIndex: 0, x: 200, y: 150, vx: 0, vy: 0, angle: 0, radius: 36, points: 20, trap: false, timeDeltaMs: 2_000, streak: 1, milestone: null, ...overrides });
const trapEvent = (overrides: Partial<SmashEvent> = {}): SmashEvent => event({ kind: TRAP_KIND, paletteIndex: TRAP_PALETTE_INDEX, size: 'large', radius: 46, points: 0, trap: true, timeDeltaMs: -4_000, streak: 0, milestone: null, ...overrides });

describe('éclatement : éclats, crème, onde, points', () => {
  it('le verre donne beaucoup d’éclats, le plastique moins', () => {
    const glass = new Effects(mulberry32(1));
    const plastic = new Effects(mulberry32(1));
    glass.burst(event(), 'glass');
    plastic.burst(event(), 'plastic');
    expect(glass.shards.length).toBeGreaterThanOrEqual(12);
    expect(plastic.shards.length).toBeLessThan(glass.shards.length);
    expect(glass.shards.every((shard) => shard.material === 'glass' && shard.points.length >= 3)).toBe(true);
  });

  it('chaque éclatement produit des gouttes de crème, une éclaboussure, une onde et les points gagnés', () => {
    const effects = new Effects(mulberry32(2));
    effects.burst(event({ points: 30 }), 'glass');
    expect(effects.drops.length).toBeGreaterThanOrEqual(11);
    expect(effects.splats).toHaveLength(1);
    expect(effects.splats[0]!.petals.length).toBeGreaterThanOrEqual(9);
    expect(effects.rings).toHaveLength(1);
    // Le temps gagné d'abord (+2 s), les points en petit dessous.
    expect(effects.popups.map((popup) => ({ text: popup.text, sub: popup.sub, tone: popup.tone }))).toEqual([{ text: '+2 s', sub: '+30', tone: 'gain' }]);
    expect(effects.bugs).toHaveLength(0);
    expect(effects.alarm).toBe(0);
    expect(effects.active).toBe(true);
  });

  it('un petit pot éclate en plus petit qu’un gros', () => {
    const small = new Effects(mulberry32(3));
    const large = new Effects(mulberry32(3));
    small.burst(event({ radius: 27 }), 'glass');
    large.burst(event({ radius: 46 }), 'glass');
    expect(small.splats[0]!.radius).toBeLessThan(large.splats[0]!.radius);
  });

  it('les éclats retombent (gravité), ralentissent et disparaissent : rien ne reste à l’écran', () => {
    const effects = new Effects(mulberry32(4));
    effects.burst(event(), 'glass');
    const first = effects.shards[0]!;
    const startVy = first.vy;
    effects.update(100, 400);
    expect(first.vy).toBeGreaterThan(startVy);
    for (let elapsed = 0; elapsed < 2_000; elapsed += 16) effects.update(16, 400);
    expect(effects.active).toBe(false);
  });

  it('les points montent pendant qu’ils s’effacent', () => {
    const effects = new Effects(mulberry32(5));
    effects.burst(event(), 'glass');
    const popup = effects.popups[0]!;
    const startY = popup.y;
    effects.update(200, 400);
    expect(popup.y).toBeLessThan(startY);
  });

  it('même graine, mêmes éclats ; clear() vide tout', () => {
    const one = new Effects(mulberry32(9));
    const two = new Effects(mulberry32(9));
    one.burst(event(), 'glass');
    two.burst(event(), 'glass');
    expect(JSON.stringify(one.shards)).toBe(JSON.stringify(two.shards));
    one.clear();
    expect(one.active).toBe(false);
  });

  it('un très long pas de temps ne projette pas les éclats hors du terrain', () => {
    const effects = new Effects(mulberry32(6));
    effects.burst(event(), 'glass');
    const first = effects.shards[0]!;
    const startY = first.y;
    effects.update(60_000, 400);
    expect(Math.abs(first.y - startY)).toBeLessThan(400);
  });
});


describe('pot piège : les bêtes, le voile rouge, le temps perdu', () => {
  const FIELD = { width: 640, height: 400 };
  const burst = (seed = 3, overrides: Partial<SmashEvent> = {}) => {
    const effects = new Effects(mulberry32(seed));
    effects.setField(FIELD.width, FIELD.height);
    effects.burst(trapEvent(overrides), 'glass');
    return effects;
  };
  const tick = (effects: Effects, ms: number) => {
    for (let elapsed = 0; elapsed < ms; elapsed += 16) effects.update(16, FIELD.height, FIELD.width);
  };

  it('il jaillit une vingtaine à une quarantaine de bêtes, des trois espèces, lancées en l’air', () => {
    const effects = burst();
    expect(effects.bugs.length).toBeGreaterThanOrEqual(20);
    expect(effects.bugs.length).toBeLessThanOrEqual(60);
    expect(new Set(effects.bugs.map((bug) => bug.species)).size).toBe(3);
    expect(effects.bugs.every((bug) => bug.state === 'air' && bug.size > 5)).toBe(true);
  });

  it('un petit bocal lâche moins de bêtes qu’un grand', () => {
    const small = burst(4, { size: 'medium', radius: 36 });
    const large = burst(4, { radius: 46 });
    expect(small.bugs.length).toBeLessThan(large.bugs.length);
  });

  it('le piège ne laisse pas de crème : liquide trouble, onde rouge, voile rouge, popup « −4 s » en rouge, secousse forte', () => {
    const effects = burst();
    expect(effects.splats[0]!.goo).toBe(true);
    expect(effects.drops.every((drop) => drop.goo === true)).toBe(true);
    expect(effects.rings[0]!.danger).toBe(true);
    expect(effects.alarm).toBe(1);
    expect(effects.popups).toHaveLength(1);
    expect(effects.popups[0]).toMatchObject({ text: '−4 s', tone: 'penalty' });
    expect(effects.popups[0]!.sub).toBeUndefined();
    expect(effects.shake).toBeGreaterThan(8);
  });

  it('un pot ordinaire ne lâche aucune bête et ne rougit pas l’écran', () => {
    const effects = new Effects(mulberry32(3));
    effects.burst(event(), 'glass');
    expect(effects.bugs).toHaveLength(0);
    expect(effects.alarm).toBe(0);
    expect(effects.splats[0]!.goo).toBeUndefined();
    expect(effects.rings[0]!.danger).toBeUndefined();
  });

  it('les bêtes retombent sur la table (bas du plateau) puis courent en s’éloignant du point d’impact', () => {
    const effects = burst(8);
    const origin = 200;
    tick(effects, 900);
    const crawling = effects.bugs.filter((bug) => bug.state === 'crawl');
    expect(crawling.length).toBeGreaterThan(effects.bugs.length / 2);
    for (const bug of crawling) {
      expect(bug.y).toBeGreaterThanOrEqual(FIELD.height * 0.82);
      expect(bug.y).toBeLessThanOrEqual(FIELD.height);
    }
    const spread = () => effects.bugs.filter((bug) => bug.state === 'crawl').reduce((total, bug) => total + Math.abs(bug.x - origin), 0) / Math.max(1, effects.bugs.filter((bug) => bug.state === 'crawl').length);
    const before = spread();
    tick(effects, 600);
    expect(spread()).toBeGreaterThan(before);
  });

  it('une bête qui court alterne courses et pauses, et sa marche avance', () => {
    const effects = burst(9);
    tick(effects, 800);
    const walker = effects.bugs.find((bug) => bug.state === 'crawl')!;
    const phases = new Set<boolean>();
    const startPhase = walker.phase;
    for (let elapsed = 0; elapsed < 1_500 && effects.bugs.includes(walker); elapsed += 16) {
      effects.update(16, FIELD.height, FIELD.width);
      phases.add(walker.running);
    }
    expect(phases.size).toBe(2);
    expect(walker.phase).not.toBe(startPhase);
  });

  it('toutes les bêtes finissent par disparaître, en fondu ; rien ne reste à l’écran', () => {
    const effects = burst(10);
    expect(effects.active).toBe(true);
    tick(effects, 8_000);
    expect(effects.bugs).toHaveLength(0);
    expect(effects.alarm).toBe(0);
    expect(effects.active).toBe(false);
    expect(bugAlpha(0, 3_000)).toBe(1);
    expect(bugAlpha(2_900, 3_000)).toBeLessThan(0.5);
    expect(bugAlpha(3_000, 3_000)).toBe(0);
  });

  it('une bête qui sort du plateau est retirée', () => {
    const effects = burst(11);
    tick(effects, 700);
    effects.bugs[0]!.x = FIELD.width + 500;
    effects.update(16, FIELD.height, FIELD.width);
    expect(effects.bugs.some((bug) => bug.x > FIELD.width + 200)).toBe(false);
  });

  it('le voile rouge s’éteint de lui-même', () => {
    const effects = burst();
    tick(effects, 300);
    expect(effects.alarm).toBeGreaterThan(0);
    expect(effects.alarm).toBeLessThan(1);
    tick(effects, 1_000);
    expect(effects.alarm).toBe(0);
  });

  it('le nombre de bêtes à l’écran est plafonné, même quand les pièges s’enchaînent', () => {
    const effects = new Effects(mulberry32(12));
    effects.setField(FIELD.width, FIELD.height);
    for (let index = 0; index < 8; index += 1) effects.burst(trapEvent({ potId: index + 1 }), 'glass');
    expect(effects.bugs.length).toBeLessThanOrEqual(MAX_BUGS);
  });

  it('même graine, mêmes bêtes ; clear() les retire', () => {
    const a = burst(5);
    const b = burst(5);
    expect(JSON.stringify(a.bugs)).toBe(JSON.stringify(b.bugs));
    a.clear();
    expect(a.bugs).toHaveLength(0);
    expect(a.alarm).toBe(0);
  });

  it('une annonce (nouveau niveau) est un popup centré, sans bête ni voile', () => {
    const effects = new Effects(mulberry32(1));
    effects.announce('Niveau 3', 320, 120);
    expect(effects.popups).toEqual([expect.objectContaining({ text: 'Niveau 3', tone: 'info', x: 320, y: 120 })]);
    expect(effects.bugs).toHaveLength(0);
  });
});
