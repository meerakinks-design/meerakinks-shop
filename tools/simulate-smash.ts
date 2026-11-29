// Simulation d'équilibrage du mode « durer » : des joueurs-robots de quatre niveaux jouent chacun 120 parties sur le vrai moteur
// (src/lib/smash/engine.ts), sans écran, et on lit la durée tenue (10e centile, médiane, 90e centile).
//   npx tsx tools/simulate-smash.ts
// Sert à régler les constantes de `SMASH` (vitesse, rythme des lancers, pièges) : après un changement, relancez-la.
// Cibles actuelles : débutant ≈ 45 s, moyen ≈ 80 s, bon ≈ 2 min, expert ≈ 2 min 30 — personne ne tient indéfiniment.
// Un robot est un modèle simple (délai de réaction, taux de réussite qui baisse avec la vitesse, balayages par seconde, étourderie
// face au piège) : il donne des ordres de grandeur, pas la vérité d'une vraie partie.
import { SmashEngine, SMASH, speedAt, isTrapKind, mulberry32 } from '@/lib/smash/engine';

interface Bot { name: string; reactionMs: number; hitStart: number; hitEnd: number; careless: number; swipesPerSecond: number }
const bots: Bot[] = [
  { name: 'débutant ', reactionMs: 600, hitStart: 0.8, hitEnd: 0.2, careless: 0.5, swipesPerSecond: 1.6 },
  { name: 'moyen    ', reactionMs: 380, hitStart: 0.92, hitEnd: 0.35, careless: 0.3, swipesPerSecond: 2.4 },
  { name: 'bon      ', reactionMs: 240, hitStart: 0.96, hitEnd: 0.5, careless: 0.2, swipesPerSecond: 3 },
  { name: 'expert   ', reactionMs: 150, hitStart: 0.98, hitEnd: 0.5, careless: 0.1, swipesPerSecond: 3.6 },
];

function run(bot: Bot, seed: number): { duration: number; traps: number } {
  const random = mulberry32(seed);
  const engine = new SmashEngine({ width: 800, height: 420, paletteCount: 4, random });
  engine.start();
  const seen = new Map<number, number>(); // id -> instant où le bot l'a vu
  let swipeBudget = 0;
  let t = 0;
  while (engine.status === 'running' && t < 600_000) {
    engine.step(16);
    t += 16;
    swipeBudget += (bot.swipesPerSecond * 16) / 1000;
    for (const pot of engine.pots) if (pot.y < engine.height && !seen.has(pot.id)) seen.set(pot.id, t);
    const speed = speedAt(engine.elapsedMs);
    const hit = bot.hitStart + (bot.hitEnd - bot.hitStart) * Math.min(1, (speed - SMASH.speedStart) / (SMASH.speedMax - SMASH.speedStart));
    while (swipeBudget >= 1) {
      swipeBudget -= 1;
      const reactive = engine.pots.filter((p) => !isTrapKind(p.kind) && p.y < engine.height && t - (seen.get(p.id) ?? t) >= bot.reactionMs * (0.7 + 0.6 * random()));
      if (reactive.length === 0) break;
      const target = reactive.reduce((a, b) => (b.y > a.y ? b : a));
      if (random() > hit) continue; // coup manqué
      // Le balayage passe près d'un piège ?
      const nearTrap = engine.pots.find((p) => isTrapKind(p.kind) && Math.hypot(p.x - target.x, p.y - target.y) < 150);
      if (nearTrap && random() < bot.careless) engine.slash(nearTrap.x - 5, nearTrap.y, nearTrap.x + 5, nearTrap.y);
      engine.slash(target.x - 8, target.y, target.x + 8, target.y);
    }
  }
  return { duration: engine.elapsedMs / 1000, traps: engine.trapsHit };
}

for (const bot of bots) {
  const results = Array.from({ length: 120 }, (_, i) => run(bot, i + 1)).sort((a, b) => a.duration - b.duration);
  const q = (p: number) => results[Math.floor(p * (results.length - 1))]!.duration.toFixed(0);
  console.log(bot.name, 'p10', q(0.1), 's | médiane', q(0.5), 's | p90', q(0.9), 's | pièges touchés (moy.)', (results.reduce((s, r) => s + r.traps, 0) / results.length).toFixed(1));
}
