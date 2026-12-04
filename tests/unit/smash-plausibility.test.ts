import { describe, expect, it } from 'vitest';
import { SMASH_SESSION } from '@/lib/constants/smash-board';
import { SMASH, SmashEngine, isTrapKind, mulberry32, speedAt } from '@/lib/smash/engine';
import { MAX_POINTS_PER_POT, MIN_POINTS_PER_POT, checkPlausible, maxDurationFor, maxSpawns, type SmashResultInput } from '@/lib/smash/plausibility';

// Le contrôle serveur doit refuser ce que le jeu ne peut PAS produire, et n'écarter JAMAIS une vraie partie. Ces tests font jouer le vrai
// moteur (sans écran) à des robots de plusieurs niveaux, joueur parfait compris, puis soumettent chaque résultat au contrôle.

interface Bot {
  name: string;
  reactionMs: number;
  hitStart: number;
  hitEnd: number;
  careless: number;
  swipesPerSecond: number;
  /** Pas de temps de la simulation : le jeu avance par pas de 50 ms au plus (onglet lent) ; 16 ms = écran à 60 images/s. */
  stepMs: number;
  /** Un joueur parfait ne perd jamais : on arrête la simulation à cette durée de jeu et on prend l'état à cet instant (toute étape d'une partie doit déjà être plausible). */
  capMs?: number;
  games?: number;
}

const BOTS: Bot[] = [
  { name: 'débutant', reactionMs: 600, hitStart: 0.8, hitEnd: 0.2, careless: 0.5, swipesPerSecond: 1.6, stepMs: 16 },
  { name: 'moyen', reactionMs: 380, hitStart: 0.92, hitEnd: 0.35, careless: 0.3, swipesPerSecond: 2.4, stepMs: 16 },
  { name: 'bon, écran lent', reactionMs: 240, hitStart: 0.96, hitEnd: 0.5, careless: 0.2, swipesPerSecond: 3, stepMs: 50 },
  { name: 'expert', reactionMs: 150, hitStart: 0.98, hitEnd: 0.5, careless: 0.1, swipesPerSecond: 3.6, stepMs: 16 },
  // Le pire cas pour le contrôle : ne rate rien, réagit tout de suite, ne touche jamais le piège, balaie sans arrêt, écran fluide.
  { name: 'parfait', reactionMs: 0, hitStart: 1, hitEnd: 1, careless: 0, swipesPerSecond: 12, stepMs: 8, capMs: 4 * 60_000, games: 12 },
  // Un joueur qui fonce dans le piège : finit vite, avec des pièges touchés.
  { name: 'étourdi', reactionMs: 200, hitStart: 0.9, hitEnd: 0.5, careless: 1, swipesPerSecond: 3, stepMs: 16 },
];

function play(bot: Bot, seed: number): SmashResultInput {
  const random = mulberry32(seed);
  const engine = new SmashEngine({ width: 800, height: 420, paletteCount: 4, random });
  engine.start();
  const seen = new Map<number, number>();
  let budget = 0;
  let t = 0;
  while (engine.status === 'running' && t < (bot.capMs ?? 20 * 60_000)) {
    engine.step(bot.stepMs);
    t += bot.stepMs;
    budget += (bot.swipesPerSecond * bot.stepMs) / 1000;
    for (const pot of engine.pots) if (pot.y < engine.height && !seen.has(pot.id)) seen.set(pot.id, t);
    const speed = speedAt(engine.elapsedMs);
    const hit = bot.hitStart + (bot.hitEnd - bot.hitStart) * Math.min(1, (speed - SMASH.speedStart) / (SMASH.speedMax - SMASH.speedStart));
    while (budget >= 1) {
      budget -= 1;
      const reactive = engine.pots.filter((pot) => !isTrapKind(pot.kind) && pot.y < engine.height && t - (seen.get(pot.id) ?? t) >= bot.reactionMs * (0.7 + 0.6 * random()));
      if (reactive.length === 0) break;
      const target = reactive.reduce((a, b) => (b.y > a.y ? b : a));
      if (random() > hit) continue;
      const nearTrap = engine.pots.find((pot) => isTrapKind(pot.kind) && Math.hypot(pot.x - target.x, pot.y - target.y) < 150);
      if (nearTrap && random() < bot.careless) engine.slash(nearTrap.x - 5, nearTrap.y, nearTrap.x + 5, nearTrap.y);
      engine.slash(target.x - 8, target.y, target.x + 8, target.y);
    }
  }
  if (bot.capMs === undefined) expect(engine.status).toBe('over'); // un joueur humain finit toujours par perdre
  // Exactement ce que `createSmash` envoie à la fin d'une partie.
  return { durationMs: Math.round(engine.elapsedMs), score: engine.score, smashed: engine.smashed, trapsHit: engine.trapsHit, bestStreak: engine.bestStreak };
}

describe('contrôle de plausibilité : jamais de faux refus sur une vraie partie', () => {
  for (const bot of BOTS) {
    it(`accepte ${bot.games ?? 60} parties du robot « ${bot.name} »`, () => {
      const rejected: string[] = [];
      const results: SmashResultInput[] = [];
      for (let seed = 1; seed <= (bot.games ?? 60); seed += 1) {
        const result = play(bot, seed * 7919);
        results.push(result);
        // Le serveur a noté le départ AU PLUS TARD au moment où le jeu a démarré : l'horloge réelle est au moins la durée de jeu.
        const verdict = checkPlausible(result, result.durationMs);
        if (!verdict.ok) rejected.push(`seed ${seed * 7919} : ${verdict.reason} ${JSON.stringify(result)}`);
      }
      expect(rejected).toEqual([]);
      // Garde-fou du test lui-même : les robots jouent de vraies parties (pas des parties vides qui passeraient tout).
      expect(Math.max(...results.map((result) => result.durationMs))).toBeGreaterThan(bot.name === 'parfait' ? 200_000 : 15_000);
      expect(results.some((result) => result.smashed >= 10)).toBe(true);
      if (bot.name === 'étourdi') expect(results.some((result) => result.trapsHit >= 1)).toBe(true);
    });
  }

  it('accepte aussi une partie dont le départ a été enregistré en retard (mauvaise 4G) dans la tolérance prévue', () => {
    const result = play(BOTS[1]!, 3);
    expect(checkPlausible(result, result.durationMs - SMASH_SESSION.clockToleranceMs + 1).ok).toBe(true);
  });
});

describe('contrôle de plausibilité : refuse ce que le jeu ne peut pas produire', () => {
  const good: SmashResultInput = { durationMs: 20_000, score: 240, smashed: 12, trapsHit: 1, bestStreak: 6 };
  const verdict = (patch: Partial<SmashResultInput>, wallClockMs = 60_000) => checkPlausible({ ...good, ...patch }, wallClockMs);

  it('accepte un résultat ordinaire', () => {
    expect(verdict({}).ok).toBe(true);
  });

  it('refuse un format impossible', () => {
    for (const patch of [{ durationMs: -1 }, { score: 1.5 }, { smashed: Number.NaN }, { trapsHit: -2 }, { bestStreak: Number.POSITIVE_INFINITY }, { durationMs: 1e12 }]) {
      expect(verdict(patch)).toEqual({ ok: false, reason: 'FORMAT' });
    }
  });

  it('refuse une partie plus courte que les 4 s de départ', () => {
    expect(verdict({ durationMs: 3_000, score: 0, smashed: 0, trapsHit: 0, bestStreak: 0 })).toEqual({ ok: false, reason: 'TOO_SHORT' });
    expect(verdict({ durationMs: 4_000, score: 0, smashed: 0, trapsHit: 0, bestStreak: 0 }).ok).toBe(true);
  });

  it('refuse une partie plus longue que la durée maximale crédible', () => {
    expect(checkPlausible({ durationMs: SMASH_SESSION.maxDurationMs + 1, score: 0, smashed: 0, trapsHit: 0, bestStreak: 0 }, 1e9)).toEqual({ ok: false, reason: 'TOO_LONG' });
  });

  it('refuse une durée plus longue que le temps réellement écoulé depuis le départ enregistré par le serveur', () => {
    expect(verdict({}, 5_000)).toEqual({ ok: false, reason: 'CLOCK' });
    expect(verdict({}, 20_000 - SMASH_SESSION.clockToleranceMs).ok).toBe(true);
    expect(verdict({}, 20_000 - SMASH_SESSION.clockToleranceMs - 1)).toEqual({ ok: false, reason: 'CLOCK' });
  });

  it('refuse une durée que le chronomètre ne permet pas (4 s + 2 s par pot, − 4 s par piège sauf le dernier)', () => {
    expect(verdict({ durationMs: 40_000, smashed: 5, score: 100, bestStreak: 5, trapsHit: 0 })).toEqual({ ok: false, reason: 'BUDGET' });
    expect(maxDurationFor(5, 0)).toBeGreaterThanOrEqual(4_000 + 5 * 2_000);
    expect(maxDurationFor(5, 3)).toBeLessThan(maxDurationFor(5, 0));
    // un piège qui termine la partie n'a pas eu le temps de retirer ses 4 s
    expect(maxDurationFor(5, 1)).toBe(maxDurationFor(5, 0));
  });

  it('refuse plus de lancers que le jeu n’en produit', () => {
    // Beaucoup de pots en peu de temps : le budget de temps est respecté (20 pots = 44 s) mais pas la cadence de lancers.
    const smashed = Math.ceil(20_000 / 487.5 + 50);
    expect(checkPlausible({ durationMs: 20_000, score: smashed * 10, smashed, trapsHit: 0, bestStreak: 5 }, 1e6)).toEqual({ ok: false, reason: 'RATE' });
    expect(maxSpawns(20_000)).toBeLessThan(60);
  });

  it('refuse un score impossible pour le nombre de pots (10 à 30 points par pot)', () => {
    expect(verdict({ score: MIN_POINTS_PER_POT * good.smashed - 1 })).toEqual({ ok: false, reason: 'SCORE' });
    expect(verdict({ score: MAX_POINTS_PER_POT * good.smashed + 1 })).toEqual({ ok: false, reason: 'SCORE' });
    expect(verdict({ score: 99_999 })).toEqual({ ok: false, reason: 'SCORE' });
    expect(verdict({ score: MAX_POINTS_PER_POT * good.smashed }).ok).toBe(true);
  });

  it('refuse une série plus longue que le nombre de pots, ou nulle alors que des pots ont été tranchés', () => {
    expect(verdict({ bestStreak: good.smashed + 1 })).toEqual({ ok: false, reason: 'STREAK' });
    expect(verdict({ bestStreak: 0 })).toEqual({ ok: false, reason: 'STREAK' });
  });

  it('les bornes sont déduites des réglages du moteur (si on change le jeu, le contrôle suit)', () => {
    expect(MIN_POINTS_PER_POT).toBe(Math.min(...Object.values(SMASH.sizes).map((size) => size.points)));
    expect(MAX_POINTS_PER_POT).toBe(Math.max(...Object.values(SMASH.sizes).map((size) => size.points)));
  });
});
