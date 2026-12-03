// Moteur du mini-jeu « Cosmetic Smash » (cahier §4.6, D-19, P-42) : toute la LOGIQUE, aucun dessin, aucun accès au navigateur.
// Il avance par pas de temps (`step`) et reçoit des gestes (`slash`) : on le teste donc sans écran ni horloge réelle.
//
// Mode « durer » (28 nov. 2026) : on part avec 4 s au chronomètre, chaque pot cassé en rapporte 2, le POT PIÈGE (rempli
// de bêtes) en retire 4. Au début les pots montent lentement ; plus la partie dure, plus le jeu accélère. La partie
// s'arrête quand le chronomètre tombe à zéro : le score qui compte, c'est le temps tenu.
// Séries (déc. 2026) : chaque pot tranché d'affilée allonge la SÉRIE ; un pot piège ou un pot qui retombe sans être tranché
// la remet à zéro. Les paliers (5, 8, puis tous les 4) ne changent PAS le chronomètre ni le score : ils déclenchent seulement des
// effets (voir effects.ts), pour que le classement reste celui de la durée tenue. Le niveau, lui, fait changer de décor (Crystal,
// Galaxy, Legendary) : voir ENVIRONMENTS.
// Les valeurs marquées 🟡 sont des réglages de jeu : elles tiennent toutes dans SMASH, faciles à ajuster.

export const SMASH = {
  /** Chronomètre au départ : 4 s. */
  startTimeMs: 4_000,
  /** Temps gagné par pot cassé : +2 s. */
  bonusMs: 2_000,
  /** Temps perdu en cassant le pot piège : −4 s. */
  trapPenaltyMs: 4_000,
  /** Plafond du chronomètre 🟡 : sans lui, les premières minutes (lentes) permettraient d'épargner assez de temps pour ne plus jamais être inquiété. */
  maxTimeMs: 12_000,
  /** Gravité, en hauteurs de terrain par seconde² : la même sensation sur tous les écrans. */
  gravity: 2.1,
  /** Pots affichés en même temps, au plus. */
  maxPots: 8,
  /** Trois tailles de pots, les plus petits rapportant le plus 🟡. `radius` : rayon en pixels à l'échelle 1. */
  sizes: {
    large: { radius: 46, points: 10, weight: 0.4 },
    medium: { radius: 36, points: 20, weight: 0.35 },
    small: { radius: 27, points: 30, weight: 0.25 },
  },
  /**
   * Vitesse du jeu 🟡 : 1 = le rythme de l'ancienne version de 30 s. On part lentement (0,55), puis la vitesse monte avec la
   * durée de la partie jusqu'à un plafond : les pots montent et retombent de plus en plus vite, donc restent de moins en moins
   * longtemps à l'écran. C'est ELLE qui finit par avoir raison du joueur : gagner 2 s par pot ne suffit plus quand on n'a plus
   * le temps d'en trancher un sur deux.
   */
  speedStart: 0.55,
  speedPerSecond: 0.024,
  speedMax: 3.4,
  /** Un niveau = 10 s de partie (affiché au joueur ; la vitesse, elle, monte en continu). */
  levelMs: 10_000,
  /**
   * Délai entre deux lancers, en temps RÉEL 🟡 : 1,3 s au départ (le temps d'apprendre), 0,65 s après 90 s. Il ne suit PAS la
   * vitesse du jeu : sinon, plus on va vite, plus il y aurait de pots à gagner, et les bons joueurs ne perdraient jamais.
   */
  spawnStartMs: 1_300,
  spawnEndMs: 650,
  spawnRampMs: 90_000,
  /** Premier pot : presque tout de suite. */
  firstSpawnMs: 300,
  /** Pot piège 🟡. */
  trap: {
    /** Aucun piège avant cet instant : le joueur commence par prendre du temps d'avance. */
    firstAfterMs: 8_000,
    /** Si aucun piège n'est venu avant cet instant, le prochain lancer en est un : on apprend à le reconnaître tôt, à vitesse lente. */
    forceBeforeMs: 14_000,
    chanceStart: 0.12,
    chancePerSecond: 0.0025,
    chanceMax: 0.3,
    /** Pièges visibles en même temps, au plus. */
    maxOnScreen: 2,
    /** Le piège est toujours un grand ou un moyen pot (lisible), jamais un petit. */
    sizes: ['large', 'medium'] as const,
    largeWeight: 0.6,
  },
  /** Un pas de temps plus long (onglet resté en arrière-plan) est ramené à cette valeur : jamais de pot qui « saute » l'écran. */
  maxStepMs: 50,
  /** Marge de toucher : un doigt est moins précis qu'une souris. */
  touchPad: 10,
  /** Un geste plus court que cela est un simple toucher (un seul pot) ; plus long, c'est un balayage (tous les pots croisés). */
  slashMinLength: 6,
} as const;

/** Variété des lancers 🟡 : un même modèle de pot ne revient pas avant que ce nombre d'autres modèles soient passés, ni la même couleur deux fois de suite. */
export const VARIETY = { avoidRecentKinds: 2 } as const;

/** Séries 🟡 : à 5 pots d'affilée, explosion de particules ; à 8, annonce « COMBO ! », puis de nouveau tous les 4 pots (12, 16, 20…). */
export const STREAK = { burstAt: 5, comboAt: 8, comboEvery: 4 } as const;
export type StreakMilestone = 'burst' | 'combo';

/** Palier atteint EXACTEMENT par cette série, sinon null : la série ne fait que monter de 1 en 1, donc chaque palier ne sonne qu'une fois. */
export function streakMilestone(streak: number): StreakMilestone | null {
  if (streak === STREAK.burstAt) return 'burst';
  if (streak >= STREAK.comboAt && (streak - STREAK.comboAt) % STREAK.comboEvery === 0) return 'combo';
  return null;
}

/** Décors 🟡 : un décor de plus à chaque seuil de niveau (niveau 6 ≈ 50 s de partie, 10 ≈ 1 min 30, 15 ≈ 2 min 20). */
export const ENVIRONMENTS = [
  { id: 'classic', fromLevel: 1 },
  { id: 'crystal', fromLevel: 6 },
  { id: 'galaxy', fromLevel: 10 },
  { id: 'legendary', fromLevel: 15 },
] as const;
export type EnvironmentId = (typeof ENVIRONMENTS)[number]['id'];

/** Décor du niveau donné : le dernier dont le seuil est atteint. */
export function environmentAt(level: number): EnvironmentId {
  let current: EnvironmentId = 'classic';
  for (const environment of ENVIRONMENTS) if (level >= environment.fromLevel) current = environment.id;
  return current;
}

export type PotSize = keyof typeof SMASH.sizes;
export const POT_SIZES = Object.keys(SMASH.sizes) as PotSize[];

/**
 * Les contenants cosmétiques lancés : pot de crème (Fluffy Kinks), flacon « élixir » (Elixir Wunter), flacon de brume (Brume),
 * puis tube souple, spray et flacon à pompe, enfin trois produits ajoutés le 3 décembre 2026 : le pot de Velvet (250 ml), le pot
 * de Fluffy Kinks (120 g, nouveau modèle) et le flacon de SLIK (250 ml). Les six premiers sont des contenants génériques de soin.
 */
export const POT_KINDS = ['jar', 'dropper', 'bottle', 'tube', 'spray', 'pump', 'velvet', 'fluffy', 'slik'] as const;
/** Le pot piège : un bocal sombre rempli de bêtes (punaises, poux, cafards), mauvaises pour les cheveux. Il n'est JAMAIS un produit. */
export const TRAP_KIND = 'trap' as const;
export type PotKind = (typeof POT_KINDS)[number] | typeof TRAP_KIND;
/** Tous les contenants dessinés ou modélisés, produits puis piège. */
export const ALL_KINDS: readonly PotKind[] = [...POT_KINDS, TRAP_KIND];
/** Le piège n'a pas de couleur de catégorie : cet indice de palette désigne sa palette sombre fixe. */
export const TRAP_PALETTE_INDEX = -1;

export const isTrapKind = (kind: PotKind): boolean => kind === TRAP_KIND;

export type EngineStatus = 'ready' | 'running' | 'paused' | 'over';

export interface Pot {
  id: number;
  kind: PotKind;
  size: PotSize;
  /** Indice dans la liste de palettes (couleurs des catégories). */
  paletteIndex: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  /** Rayon courant en pixels (taille × échelle de l'écran). */
  radius: number;
}

export interface SmashEvent {
  potId: number;
  kind: PotKind;
  size: PotSize;
  paletteIndex: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  radius: number;
  /** Points de score (0 pour le pot piège). */
  points: number;
  /** Le pot cassé était le pot piège. */
  trap: boolean;
  /** Variation du chronomètre en ms : +2 000 pour un pot, −4 000 pour le piège (avant plafonnement). */
  timeDeltaMs: number;
  /** Série en cours APRÈS cette coupe (0 si c'était le piège). */
  streak: number;
  /** Palier de série franchi par cette coupe, ou null. */
  milestone: StreakMilestone | null;
}

export interface EngineOptions {
  width: number;
  height: number;
  /** Nombre de palettes (couleurs de catégories) parmi lesquelles tirer la couleur d'un pot. */
  paletteCount: number;
  random?: () => number;
  /** Chronomètre de départ (tests). */
  startTimeMs?: number;
}

/** Générateur pseudo-aléatoire à graine : mêmes pots, même ordre (tests). */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Échelle des pots selon la largeur du terrain : plus petits sur un téléphone, jamais démesurés sur un grand écran. */
export const unitForWidth = (width: number): number => Math.min(1.15, Math.max(0.78, width / 640));

/** Secondes restantes, arrondies au-dessus : « 30 s » au départ, « 1 s » jusqu'à la toute fin. */
export const secondsLeft = (ms: number): number => Math.max(0, Math.ceil(ms / 1000));

/** Durée de la partie en « m:ss » (0:07, 1:25) : pour la barre de jeu. */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** Durée de la partie en toutes lettres courtes (« 47 s », « 1 min 12 s », « 2 min ») : pour l'écran de fin. */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  if (minutes === 0) return `${seconds} s`;
  return seconds === 0 ? `${minutes} min` : `${minutes} min ${seconds} s`;
}

/** Vitesse du jeu après `elapsedMs` de partie : lente au départ, de plus en plus vive, plafonnée. */
export const speedAt = (elapsedMs: number): number => Math.min(SMASH.speedMax, SMASH.speedStart + (Math.max(0, elapsedMs) / 1000) * SMASH.speedPerSecond);

/** Niveau affiché (1, 2, 3…) : un de plus toutes les 10 s de partie. */
export const levelAt = (elapsedMs: number): number => 1 + Math.floor(Math.max(0, elapsedMs) / SMASH.levelMs);

/** Délai avant le prochain lancer après `elapsedMs` de partie, en ms réelles (avant la variation aléatoire de ±25 %). */
export function spawnDelayAt(elapsedMs: number): number {
  const ratio = Math.min(1, Math.max(0, elapsedMs) / SMASH.spawnRampMs);
  return SMASH.spawnStartMs + (SMASH.spawnEndMs - SMASH.spawnStartMs) * ratio;
}

/** Probabilité qu'un lancer soit le pot piège : nulle au début, puis croissante jusqu'à un plafond. */
export function trapChanceAt(elapsedMs: number): number {
  if (elapsedMs < SMASH.trap.firstAfterMs) return 0;
  return Math.min(SMASH.trap.chanceMax, SMASH.trap.chanceStart + (elapsedMs / 1000) * SMASH.trap.chancePerSecond);
}

/** Distance entre le point (px, py) et le segment [(x0, y0), (x1, y1)]. */
export function distanceToSegment(px: number, py: number, x0: number, y0: number, x1: number, y1: number): number {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return Math.hypot(px - x0, py - y0);
  const ratio = Math.min(1, Math.max(0, ((px - x0) * dx + (py - y0) * dy) / lengthSquared));
  return Math.hypot(px - (x0 + ratio * dx), py - (y0 + ratio * dy));
}

export class SmashEngine {
  status: EngineStatus = 'ready';
  score = 0;
  timeLeftMs: number;
  /** Durée de la partie en cours (ms de jeu réellement écoulées) : c'est LE résultat du mode « durer ». */
  elapsedMs = 0;
  /** Pots (hors piège) cassés pendant la partie. */
  smashed = 0;
  /** Fois où le pot piège a été cassé. */
  trapsHit = 0;
  /** Pots tranchés d'affilée : remis à zéro par le piège et par un pot qui retombe sans être tranché. */
  streak = 0;
  /** Plus longue série de la partie. */
  bestStreak = 0;
  /** Pots (hors piège) sortis de l'écran sans être tranchés. */
  missed = 0;
  pots: Pot[] = [];
  width: number;
  height: number;
  unit: number;

  private readonly random: () => number;
  private readonly paletteCount: number;
  private readonly startTimeMs: number;
  private nextId = 1;
  /** Délai avant le prochain lancer, en ms réelles. */
  private spawnInMs = 0;
  private trapSpawned = false;
  /** Derniers modèles de pot lancés (hors piège) et dernière couleur : pour ne pas se répéter. */
  private recentKinds: (typeof POT_KINDS)[number][] = [];
  private lastPaletteIndex = -2;

  constructor(options: EngineOptions) {
    this.width = options.width;
    this.height = options.height;
    this.unit = unitForWidth(options.width);
    this.paletteCount = Math.max(1, options.paletteCount);
    this.random = options.random ?? Math.random;
    this.startTimeMs = options.startTimeMs ?? SMASH.startTimeMs;
    this.timeLeftMs = this.startTimeMs;
  }

  /** Vitesse actuelle du jeu (fige à la fin : les pots encore en l'air retombent à ce rythme). */
  get speed(): number {
    return speedAt(this.elapsedMs);
  }

  get level(): number {
    return levelAt(this.elapsedMs);
  }

  /** Décor courant (classic, crystal, galaxy, legendary). */
  get environment(): EnvironmentId {
    return environmentAt(this.level);
  }

  /** Nouvelle partie (depuis « Jouer », « Recommencer » ou « Rejouer ») : 4 s au chronomètre, score à zéro, terrain vide. */
  start(): void {
    this.status = 'running';
    this.score = 0;
    this.timeLeftMs = this.startTimeMs;
    this.elapsedMs = 0;
    this.smashed = 0;
    this.trapsHit = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.missed = 0;
    this.pots = [];
    this.spawnInMs = SMASH.firstSpawnMs;
    this.trapSpawned = false;
    this.recentKinds = [];
    this.lastPaletteIndex = -2;
  }

  pause(): void {
    if (this.status === 'running') this.status = 'paused';
  }

  resume(): void {
    if (this.status === 'paused') this.status = 'running';
  }

  /** Le terrain change de taille (rotation du téléphone, fenêtre redimensionnée) : les pots restent dedans. */
  resize(width: number, height: number): void {
    const ratioX = this.width > 0 ? width / this.width : 1;
    const ratioY = this.height > 0 ? height / this.height : 1;
    this.width = width;
    this.height = height;
    const unit = unitForWidth(width);
    const change = unit / this.unit;
    this.unit = unit;
    for (const pot of this.pots) {
      pot.x *= ratioX;
      pot.y *= ratioY;
      pot.vx *= ratioX;
      pot.vy *= ratioY;
      pot.radius *= change;
    }
  }

  /**
   * Avance le jeu de `dtMs` millisecondes. Ne fait rien en pause. Les pots encore en l'air continuent de tomber après la fin.
   * Le chronomètre, la durée et le rythme des lancers avancent en temps RÉEL ; les pots avancent en temps de JEU
   * (temps réel × vitesse) : c'est ce qui fait accélérer la partie sans changer la trajectoire des pots.
   */
  step(dtMs: number): void {
    if (this.status === 'paused' || this.status === 'ready') return;
    const dt = Math.min(Math.max(dtMs, 0), SMASH.maxStepMs);
    const gameDt = dt * this.speed;
    const seconds = gameDt / 1000;
    const gravityPx = SMASH.gravity * this.height;

    for (const pot of this.pots) {
      pot.vy += gravityPx * seconds;
      pot.x += pot.vx * seconds;
      pot.y += pot.vy * seconds;
      pot.angle += pot.spin * seconds;
    }
    const staying: Pot[] = [];
    let escaped = 0;
    for (const pot of this.pots) {
      if ((pot.vy > 0 && pot.y > this.height + pot.radius * 2) || pot.x <= -pot.radius * 3 || pot.x >= this.width + pot.radius * 3) {
        if (!isTrapKind(pot.kind)) escaped += 1;
      } else staying.push(pot);
    }
    this.pots = staying;
    // Un pot qui retombe sans avoir été tranché casse la série (le piège, lui, peut très bien s'en aller : on a bien fait de l'éviter).
    if (escaped > 0 && this.status === 'running') {
      this.missed += escaped;
      this.streak = 0;
    }

    if (this.status !== 'running') return;
    this.elapsedMs += dt;
    this.timeLeftMs -= dt;
    if (this.timeLeftMs <= 0) {
      this.timeLeftMs = 0;
      this.status = 'over';
      return;
    }
    this.spawnInMs -= dt;
    if (this.spawnInMs <= 0) {
      if (this.pots.length < SMASH.maxPots) this.spawn();
      this.spawnInMs = spawnDelayAt(this.elapsedMs) * (0.75 + 0.5 * this.random());
    }
  }

  /**
   * Un geste du doigt ou de la souris, du point (x0, y0) au point (x1, y1), en pixels du terrain.
   * Un simple toucher casse UN pot (le plus proche du doigt) ; un balayage casse tous les pots qu'il traverse, pièges compris.
   */
  slash(x0: number, y0: number, x1: number, y1: number, pad = 0): SmashEvent[] {
    if (this.status !== 'running') return [];
    const isTap = Math.hypot(x1 - x0, y1 - y0) < SMASH.slashMinLength;
    const reached = this.pots
      .filter((pot) => pot.y > -pot.radius && pot.y < this.height + pot.radius)
      .map((pot) => ({ pot, distance: distanceToSegment(pot.x, pot.y, x0, y0, x1, y1) }))
      .filter(({ pot, distance }) => distance <= pot.radius * 1.15 + pad);
    if (reached.length === 0) return [];
    if (isTap) {
      const nearest = reached.reduce((best, current) => (current.distance < best.distance ? current : best));
      return [this.smash(nearest.pot)];
    }
    const events: SmashEvent[] = [];
    for (const { pot } of reached) {
      // Un piège cassé en tout début de balayage peut déjà avoir terminé la partie : les pots suivants ne comptent plus.
      if (this.status !== 'running') break;
      events.push(this.smash(pot));
    }
    return events;
  }

  /**
   * Au clavier : casse le pot visible le plus bas, celui qui va sortir de l'écran (en priorité ceux qui retombent).
   * Le pot piège n'est JAMAIS choisi : au clavier, on ne le voit pas forcément, et on ne doit pas être puni pour cela.
   */
  smashLowest(): SmashEvent[] {
    if (this.status !== 'running') return [];
    const visible = this.pots.filter((pot) => !isTrapKind(pot.kind) && pot.y > -pot.radius && pot.y < this.height);
    if (visible.length === 0) return [];
    const falling = visible.filter((pot) => pot.vy > 0);
    const pool = falling.length > 0 ? falling : visible;
    const lowest = pool.reduce((best, current) => (current.y > best.y ? current : best));
    return [this.smash(lowest)];
  }

  private smash(pot: Pot): SmashEvent {
    this.pots = this.pots.filter((other) => other.id !== pot.id);
    const trap = isTrapKind(pot.kind);
    const points = trap ? 0 : SMASH.sizes[pot.size].points;
    const timeDeltaMs = trap ? -SMASH.trapPenaltyMs : SMASH.bonusMs;
    this.score += points;
    if (trap) {
      this.trapsHit += 1;
      this.streak = 0;
      this.timeLeftMs -= SMASH.trapPenaltyMs;
      if (this.timeLeftMs <= 0) {
        this.timeLeftMs = 0;
        this.status = 'over';
      }
    } else {
      this.smashed += 1;
      this.streak += 1;
      this.bestStreak = Math.max(this.bestStreak, this.streak);
      this.timeLeftMs = Math.min(SMASH.maxTimeMs, this.timeLeftMs + SMASH.bonusMs);
    }
    return {
      potId: pot.id,
      kind: pot.kind,
      size: pot.size,
      paletteIndex: pot.paletteIndex,
      x: pot.x,
      y: pot.y,
      vx: pot.vx,
      vy: pot.vy,
      angle: pot.angle,
      radius: pot.radius,
      points,
      trap,
      timeDeltaMs,
      streak: this.streak,
      milestone: trap ? null : streakMilestone(this.streak),
    };
  }

  private pickSize(): PotSize {
    let roll = this.random();
    for (const size of POT_SIZES) {
      roll -= SMASH.sizes[size].weight;
      if (roll < 0) return size;
    }
    return 'large';
  }

  /** Ce lancer est-il le pot piège ? Jamais avant 5 s, plus souvent avec le temps, au plus deux à l'écran, et un premier piège garanti tôt. */
  private shouldSpawnTrap(): boolean {
    const { trap } = SMASH;
    if (this.elapsedMs < trap.firstAfterMs) return false;
    if (this.pots.filter((pot) => isTrapKind(pot.kind)).length >= trap.maxOnScreen) return false;
    if (!this.trapSpawned && this.elapsedMs >= trap.forceBeforeMs) return true;
    return this.random() < trapChanceAt(this.elapsedMs);
  }

  /** Modèle du prochain pot : jamais l'un des derniers lancés, donc jamais deux fois le même d'affilée. */
  private pickKind(): (typeof POT_KINDS)[number] {
    const candidates = POT_KINDS.filter((kind) => !this.recentKinds.includes(kind));
    const kind = candidates[Math.floor(this.random() * candidates.length)] ?? POT_KINDS[0];
    this.recentKinds = [...this.recentKinds, kind].slice(-Math.min(VARIETY.avoidRecentKinds, POT_KINDS.length - 1));
    return kind;
  }

  /** Couleur du prochain pot : jamais la même que le précédent (s'il existe au moins deux palettes). */
  private pickPalette(): number {
    if (this.paletteCount < 2 || this.lastPaletteIndex < 0) {
      this.lastPaletteIndex = Math.floor(this.random() * this.paletteCount);
      return this.lastPaletteIndex;
    }
    const pick = Math.floor(this.random() * (this.paletteCount - 1));
    this.lastPaletteIndex = pick >= this.lastPaletteIndex ? pick + 1 : pick;
    return this.lastPaletteIndex;
  }

  /** Un pot est lancé depuis le bas du terrain : il monte, atteint son sommet, puis retombe. */
  private spawn(): void {
    const isTrap = this.shouldSpawnTrap();
    if (isTrap) this.trapSpawned = true;
    const size: PotSize = isTrap ? (this.random() < SMASH.trap.largeWeight ? 'large' : 'medium') : this.pickSize();
    const radius = SMASH.sizes[size].radius * this.unit;
    const gravityPx = SMASH.gravity * this.height;
    const x = this.width * (0.1 + 0.8 * this.random());
    const apex = this.height * (0.5 + 0.38 * this.random());
    const vy = -Math.sqrt(2 * gravityPx * apex);
    const flightSeconds = (2 * -vy) / gravityPx;
    const targetX = this.width * (0.25 + 0.5 * this.random());
    this.pots.push({
      id: this.nextId++,
      kind: isTrap ? TRAP_KIND : this.pickKind(),
      size,
      paletteIndex: isTrap ? TRAP_PALETTE_INDEX : this.pickPalette(),
      x,
      y: this.height + radius * 1.4,
      vx: (targetX - x) / flightSeconds,
      vy,
      angle: (this.random() - 0.5) * 0.8,
      spin: (this.random() - 0.5) * 3.2,
      radius,
    });
  }
}
