import { describe, expect, it } from 'vitest';
import { LANDING } from '@/content/landing';
import { SmashAudio, planLevelUp, planMilestone, planMode } from '@/lib/smash/audio';
import { Effects, MAX_SPARKS, QUALITY } from '@/lib/smash/effects';
import { ENVIRONMENTS, POT_KINDS, SMASH, STREAK, SmashEngine, TRAP_KIND, TRAP_PALETTE_INDEX, VARIETY, environmentAt, mulberry32, streakMilestone, levelAt, type Pot } from '@/lib/smash/engine';

const make = (overrides: Partial<ConstructorParameters<typeof SmashEngine>[0]> = {}) =>
  new SmashEngine({ width: 640, height: 400, paletteCount: 4, random: mulberry32(11), ...overrides });
const pot = (overrides: Partial<Pot> = {}): Pot => ({ id: 99, kind: 'jar', size: 'large', paletteIndex: 0, x: 300, y: 200, vx: 0, vy: 0, angle: 0, spin: 0, radius: 46, ...overrides });
const started = () => {
  const engine = make();
  engine.start();
  return engine;
};
/** Tranche `count` pots un par un (un toucher chacun) et rend leurs événements. */
const smashRow = (engine: SmashEngine, count: number, firstId = 1) => {
  const events = [];
  for (let index = 0; index < count; index += 1) {
    engine.pots.push(pot({ id: firstId + index }));
    events.push(...engine.slash(300, 200, 300, 200));
  }
  return events;
};

describe('séries : 5 pots d’affilée, puis COMBO à 8', () => {
  it('les paliers : 5 = explosion, 8 = COMBO, puis tous les 4 pots (12, 16, 20…) ; aucun autre', () => {
    expect([STREAK.burstAt, STREAK.comboAt, STREAK.comboEvery]).toEqual([5, 8, 4]);
    const milestones = Array.from({ length: 21 }, (_, index) => [index, streakMilestone(index)] as const).filter(([, milestone]) => milestone !== null);
    expect(milestones).toEqual([
      [5, 'burst'],
      [8, 'combo'],
      [12, 'combo'],
      [16, 'combo'],
      [20, 'combo'],
    ]);
  });

  it('la série monte de 1 à chaque pot tranché, et chaque palier n’est annoncé qu’une seule fois', () => {
    const engine = started();
    const events = smashRow(engine, 9);
    expect(events.map((event) => event.streak)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(events.map((event) => event.milestone)).toEqual([null, null, null, null, 'burst', null, null, 'combo', null]);
    expect(engine.streak).toBe(9);
    expect(engine.bestStreak).toBe(9);
  });

  it('les séries ne changent ni le score ni le chronomètre : +2 s et les points de la taille, comme avant', () => {
    const engine = started();
    engine.timeLeftMs = 4_000;
    const events = smashRow(engine, 8);
    const points = SMASH.sizes.large.points;
    expect(events.every((event) => event.timeDeltaMs === 2_000 && event.points === points)).toBe(true);
    expect(engine.score).toBe(8 * points);
    expect(engine.timeLeftMs).toBe(12_000); // plafonné à 12 s, comme avant
  });

  it('le pot piège casse la série (la meilleure série est gardée) et n’annonce jamais de palier', () => {
    const engine = started();
    smashRow(engine, 4);
    engine.pots.push(pot({ id: 50, kind: TRAP_KIND, paletteIndex: TRAP_PALETTE_INDEX }));
    const [trapEvent] = engine.slash(300, 200, 300, 200);
    expect(trapEvent).toMatchObject({ trap: true, streak: 0, milestone: null });
    expect(engine.streak).toBe(0);
    expect(engine.bestStreak).toBe(4);
    // Reprise : la série repart de 1, le palier de 5 se mérite de nouveau.
    const next = smashRow(engine, 5, 60);
    expect(next.map((event) => event.milestone)).toEqual([null, null, null, null, 'burst']);
  });

  it('un pot qui retombe sans être tranché casse la série ; un piège qui s’en va, non', () => {
    const engine = started();
    smashRow(engine, 3);
    // Un pot qui sort par le bas : raté.
    engine.pots.push(pot({ id: 70, y: 400 + 46 * 2 + 5, vy: 200 }));
    engine.step(16);
    expect(engine.missed).toBe(1);
    expect(engine.streak).toBe(0);
    expect(engine.bestStreak).toBe(3);
    // Un piège évité (il sort de l'écran) : on a bien fait, la série continue.
    smashRow(engine, 2, 80);
    engine.pots.push(pot({ id: 71, kind: TRAP_KIND, paletteIndex: TRAP_PALETTE_INDEX, y: 400 + 46 * 2 + 5, vy: 200 }));
    engine.step(16);
    expect(engine.missed).toBe(1);
    expect(engine.streak).toBe(2);
  });

  it('une nouvelle partie remet la série et les pots ratés à zéro', () => {
    const engine = started();
    smashRow(engine, 6);
    engine.start();
    expect([engine.streak, engine.bestStreak, engine.missed]).toEqual([0, 0, 0]);
  });

  it('les textes disent les vrais seuils (5 et 8), tels que réglés dans le moteur', () => {
    const text = LANDING.smash;
    expect(text.streakRules).toContain(`${STREAK.burstAt} d’affilée`);
    expect(text.streakRules).toContain(`${STREAK.comboAt} déclenchent un COMBO`);
    for (const key of ['streakRules', 'streak', 'streakMax', 'streakLabel', 'combo', 'liveStreak', 'liveCombo', 'liveMode'] as const) {
      expect(text[key].trim().length, key).toBeGreaterThan(2);
      expect(text[key], key).not.toMatch(/[{}]/);
    }
    expect(text.combo).toBe('COMBO !');
  });
});

describe('variété : pas de doublons de pots', () => {
  it('jamais le même modèle dans les derniers lancers, jamais la même couleur deux fois de suite (partie de 4 minutes)', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const engine = make({ random: mulberry32(seed) });
      engine.start();
      const seen = new Map<number, Pot>();
      const order: Pot[] = [];
      for (let elapsed = 0; elapsed < 240_000; elapsed += 16) {
        engine.timeLeftMs = 12_000; // la partie ne s'arrête pas : on étudie seulement la suite des lancers
        engine.step(16);
        for (const current of engine.pots) {
          if (!seen.has(current.id)) {
            seen.set(current.id, current);
            order.push({ ...current });
          }
        }
      }
      const products = order.filter((current) => current.kind !== TRAP_KIND);
      expect(products.length).toBeGreaterThan(200);
      const window = Math.min(VARIETY.avoidRecentKinds, POT_KINDS.length - 1);
      products.forEach((current, index) => {
        for (let back = 1; back <= window; back += 1) expect(products[index - back]?.kind, `lancer ${index}`).not.toBe(current.kind);
        if (index > 0) expect(products[index - 1]?.paletteIndex, `couleur du lancer ${index}`).not.toBe(current.paletteIndex);
      });
      // Les neuf modèles servent tous.
      expect(new Set(products.map((current) => current.kind))).toEqual(new Set(POT_KINDS));
    }
  });

  it('un même pot ne rapporte qu’une fois, même sous un balayage qui le recoupe', () => {
    const engine = started();
    engine.pots.push(pot({ id: 1 }));
    const first = engine.slash(250, 200, 350, 200);
    const second = engine.slash(250, 200, 350, 200);
    expect(first).toHaveLength(1);
    expect(second).toHaveLength(0);
    expect(engine.smashed).toBe(1);
  });
});

describe('décors : Crystal au niveau 6, Galaxy au 10, Legendary au 15', () => {
  it('le décor suit le niveau', () => {
    expect(ENVIRONMENTS.map((environment) => [environment.id, environment.fromLevel])).toEqual([
      ['classic', 1],
      ['crystal', 6],
      ['galaxy', 10],
      ['legendary', 15],
    ]);
    const byLevel = Array.from({ length: 20 }, (_, index) => environmentAt(index + 1));
    expect(byLevel.slice(0, 5)).toEqual(Array(5).fill('classic'));
    expect(byLevel.slice(5, 9)).toEqual(Array(4).fill('crystal'));
    expect(byLevel.slice(9, 14)).toEqual(Array(5).fill('galaxy'));
    expect(byLevel.slice(14)).toEqual(Array(6).fill('legendary'));
  });

  it('le moteur annonce le décor du niveau en cours (un niveau toutes les 10 s : niveau 6 à 50 s)', () => {
    const engine = started();
    expect(engine.environment).toBe('classic');
    engine.elapsedMs = 49_000;
    expect(levelAt(engine.elapsedMs)).toBe(5);
    expect(engine.environment).toBe('classic');
    engine.elapsedMs = 50_000;
    expect(engine.environment).toBe('crystal');
    engine.elapsedMs = 90_000;
    expect(engine.environment).toBe('galaxy');
    engine.elapsedMs = 140_000;
    expect(engine.environment).toBe('legendary');
  });

  it('les noms des décors sont ceux demandés', () => {
    expect(LANDING.smash.modes).toEqual({ crystal: 'Crystal Mode', galaxy: 'Galaxy Mode', legendary: 'Legendary Smash' });
  });
});

describe('effets de série : explosion de particules et COMBO', () => {
  const field = (random = mulberry32(3)) => {
    const effects = new Effects(random);
    effects.setField(640, 400);
    return effects;
  };

  it('à 5 pots : une gerbe d’étincelles, un halo, une onde et l’annonce « SÉRIE ×5 » à l’endroit de la coupe', () => {
    const effects = field();
    effects.celebrate('burst', 200, 150, 2, 'SÉRIE ×5');
    expect(effects.sparks.length).toBeGreaterThanOrEqual(40);
    expect(effects.glows).toHaveLength(1);
    expect(effects.rings).toHaveLength(1);
    expect(effects.popups).toHaveLength(1);
    expect(effects.popups[0]).toMatchObject({ text: 'SÉRIE ×5', tone: 'streak', x: 200 });
    expect(effects.sparks.every((spark) => spark.x === 200 && spark.y === 150 && spark.paletteIndex === 2)).toBe(true);
    expect(new Set(effects.sparks.map((spark) => spark.tint))).toEqual(new Set(['palette', 'gold', 'white']));
    expect(effects.active).toBe(true);
  });

  it('à 8 pots : « COMBO ! » au centre du plateau, avec sa série dessous, et trois ondes', () => {
    const effects = field();
    effects.celebrate('combo', 90, 300, 1, 'COMBO !', '×8');
    expect(effects.popups[0]).toMatchObject({ text: 'COMBO !', sub: '×8', tone: 'combo', x: 320 });
    expect(effects.popups[0]?.y).toBeCloseTo(400 * 0.46, 5);
    expect(effects.rings).toHaveLength(3);
    expect(effects.glows[0]?.tint).toBe('gold');
    expect(effects.shake).toBeGreaterThan(5);
  });

  it('les étincelles partent dans toutes les directions, retombent doucement, et tout s’éteint en moins de 1,5 s', () => {
    const effects = field();
    effects.celebrate('burst', 320, 200, 0, 'SÉRIE ×5');
    const angles = effects.sparks.map((spark) => Math.atan2(spark.vy, spark.vx));
    expect(Math.max(...angles) - Math.min(...angles)).toBeGreaterThan(Math.PI * 1.5);
    for (let elapsed = 0; elapsed < 1_500; elapsed += 16) effects.update(16, 400, 640);
    expect(effects.sparks).toHaveLength(0);
    expect(effects.glows).toHaveLength(0);
    expect(effects.popups).toHaveLength(0);
  });

  it('plafond dur : jamais plus d’étincelles que MAX_SPARKS, quoi qu’il arrive', () => {
    const effects = field();
    for (let index = 0; index < 20; index += 1) effects.celebrate(index % 2 === 0 ? 'burst' : 'combo', 100, 100, 0, 'x');
    expect(effects.sparks.length).toBeLessThanOrEqual(MAX_SPARKS);
  });

  it('qualité réduite : environ 30 % d’étincelles et d’éclats en moins, mais la coupe reste là', () => {
    const full = field(mulberry32(5));
    const low = field(mulberry32(5));
    low.setQuality(0);
    expect(low.quality).toBe(QUALITY.min);
    full.celebrate('burst', 200, 150, 0, 'x');
    low.celebrate('burst', 200, 150, 0, 'x');
    expect(low.sparks.length).toBeLessThan(full.sparks.length * 0.8);
    expect(low.sparks.length).toBeGreaterThan(20);
    const burstFull = field(mulberry32(6));
    const burstLow = field(mulberry32(6));
    burstLow.setQuality(0);
    const event = { potId: 1, kind: 'jar', size: 'medium', paletteIndex: 0, x: 200, y: 150, vx: 0, vy: 0, angle: 0, radius: 36, points: 20, trap: false, timeDeltaMs: 2_000, streak: 1, milestone: null } as const;
    burstFull.burst(event, 'glass');
    burstLow.burst(event, 'glass');
    expect(burstLow.shards.length).toBeLessThan(burstFull.shards.length);
    expect(burstLow.shards.length).toBeGreaterThanOrEqual(8);
    expect(burstLow.cutHalves).toHaveLength(2);
    expect(burstLow.popups).toHaveLength(1);
    low.setQuality(5);
    expect(low.quality).toBe(QUALITY.max);
  });

  it('les annonces de décor et de niveau ont leur ton et leur durée ; « clear » vide aussi les étincelles', () => {
    const effects = field();
    effects.announce('Niveau 3', 320, 120);
    effects.announce('Crystal Mode', 320, 120, 'mode', 'Niveau 6');
    expect(effects.popups.map((popup) => popup.tone)).toEqual(['info', 'mode']);
    expect(effects.popups[1]).toMatchObject({ text: 'Crystal Mode', sub: 'Niveau 6' });
    expect((effects.popups[1]?.maxLife ?? 0)).toBeGreaterThan(effects.popups[0]?.maxLife ?? 0);
    effects.celebrate('burst', 100, 100, 0, 'x');
    effects.clear();
    expect(effects.sparks).toHaveLength(0);
    expect(effects.glows).toHaveLength(0);
    expect(effects.active).toBe(false);
  });
});

describe('sons des paliers et des décors', () => {
  const sequence = (values: number[]) => {
    let index = 0;
    return () => values[index++ % values.length] as number;
  };

  it('les deux paliers ont leur son, le COMBO plus riche et plus fort que le palier de 5', () => {
    const burst = planMilestone('burst', sequence([0.2, 0.5, 0.8]));
    const combo = planMilestone('combo', sequence([0.2, 0.5, 0.8]));
    expect(burst.length).toBeGreaterThanOrEqual(8);
    expect(combo.length).toBeGreaterThan(burst.length);
    for (const voice of [...burst, ...combo]) {
      expect(voice.gain).toBeGreaterThan(0);
      expect(voice.gain).toBeLessThanOrEqual(0.3);
      expect(voice.at).toBeGreaterThanOrEqual(0);
      expect(voice.duration).toBeGreaterThan(0);
      expect(voice.at + voice.duration).toBeLessThan(1.2);
    }
    // Le COMBO commence par un coup sourd grave.
    expect(combo.some((voice) => voice.kind === 'tone' && voice.wave === 'sine' && voice.from < 200 && voice.gain >= 0.25)).toBe(true);
  });

  it('un nouveau décor sonne différemment d’un simple nouveau niveau', () => {
    const mode = planMode();
    expect(mode.length).toBeGreaterThan(planLevelUp().length);
    expect(JSON.stringify(mode)).not.toBe(JSON.stringify(planLevelUp()));
  });

  it('le lecteur sait jouer les deux paliers et le décor sans son disponible (aucune erreur)', () => {
    const audio = new SmashAudio(Math.random, () => null);
    audio.unlock();
    expect(() => {
      audio.milestone('burst');
      audio.milestone('combo');
      audio.mode();
    }).not.toThrow();
  });
});
