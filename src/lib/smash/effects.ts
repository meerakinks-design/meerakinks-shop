import { BUG_VARIANTS, type BugSpecies } from './bugs';
import type { SmashEvent, StreakMilestone } from './engine';
import { CUT, potYaw } from './pose';

// Effets visuels de l'éclatement (D-19) : éclats, gouttes de crème, éclaboussure, onde de choc, points qui montent.
// Ils n'ont AUCUNE incidence sur le score ni sur les pots : le moteur ne les connaît pas. Aléatoire injectable (tests).

export interface Shard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  spin: number;
  size: number;
  /** Sommets du morceau, autour de (0, 0). */
  points: ReadonlyArray<readonly [number, number]>;
  life: number;
  maxLife: number;
  paletteIndex: number;
  material: 'glass' | 'plastic';
}

export interface Drop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  life: number;
  maxLife: number;
  paletteIndex: number;
  /** Goutte du pot piège : un liquide sombre et trouble, pas de la crème. */
  goo?: boolean;
}

export interface Splat {
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
  paletteIndex: number;
  petals: ReadonlyArray<{ angle: number; length: number; width: number }>;
  /** Éclaboussure du pot piège : sombre et trouble. */
  goo?: boolean;
}

export interface Ring {
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
  /** Onde du pot piège : rouge au lieu de blanche. */
  danger?: boolean;
}

/**
 * `gain` : temps gagné ; `penalty` : temps perdu (pot piège) ; `info` : annonce (nouveau niveau) ;
 * `streak` : série de 5 pots ; `combo` : « COMBO ! » (8 pots et plus) ; `mode` : entrée dans un nouveau décor.
 */
export type PopupTone = 'gain' | 'penalty' | 'info' | 'streak' | 'combo' | 'mode';

/** Couleur d'une étincelle : celle de la catégorie du pot, or, ou blanc. */
export type SparkTint = 'palette' | 'gold' | 'white';

/** Étincelle des explosions de série (5 pots) et du COMBO : un trait lumineux qui file, dessiné en lumière additive. */
export interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  paletteIndex: number;
  tint: SparkTint;
}

/** Halo qui s'épanouit au cœur d'une explosion de série, puis s'éteint. */
export interface Glow {
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
  paletteIndex: number;
  tint: SparkTint;
}

export interface Popup {
  x: number;
  y: number;
  text: string;
  /** Deuxième ligne, plus petite (les points du pot). */
  sub?: string;
  tone: PopupTone;
  life: number;
  maxLife: number;
}

/**
 * Une bête échappée du pot piège. Elle est d'abord LANCÉE (elle culbute en l'air, pattes agitées), puis retombe sur la
 * table et DÉTALE : elle court par à-coups (courses et pauses), s'éloigne du point d'impact, et finit par disparaître.
 */
export interface Bug {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Rotation à l'écran en radians (0 = tête vers le haut). En l'air elle culbute ; au sol elle suit son cap. */
  angle: number;
  spin: number;
  /** Direction de la course au sol (0 = vers la droite, π/2 = vers le bas). */
  heading: number;
  /** Longueur du corps en pixels. */
  size: number;
  species: BugSpecies;
  variant: number;
  /** Phase du cycle de marche (radians). */
  phase: number;
  state: 'air' | 'crawl';
  /** Ordonnée où elle atterrit (la table, en bas du plateau). */
  floorY: number;
  /** Abscisse de l'éclatement : elle s'en éloigne. */
  originX: number;
  /** Vitesse de course au sol, en pixels par seconde. */
  speed: number;
  /** Temps restant de la course ou de la pause en cours (ms) ; `running` dit laquelle. */
  phaseMs: number;
  running: boolean;
  life: number;
  maxLife: number;
}

export interface CutHalf {
  x: number; y: number; vx: number; vy: number; angle: number; spin: number;
  life: number; maxLife: number; radius: number; paletteIndex: number;
  kind: SmashEvent['kind']; side: 'left' | 'right';
  /** Rotation propre du pot (3D) au moment de la coupe : la moitié part de là pour s'ouvrir. */
  yaw0: number;
}

/** Disque de crème qui apparaît au cœur de la coupe (3D) : il fait face à l'observateur le temps de la révélation. */
export interface CutCore {
  x: number; y: number; vx: number; vy: number; angle: number;
  life: number; maxLife: number; radius: number; paletteIndex: number;
  kind: SmashEvent['kind'];
}

/** Éclair le long de la coupe (axe vertical du pot, tourné de `angle`). */
export interface Flash {
  x: number; y: number; angle: number; radius: number;
  life: number; maxLife: number;
}

export type Material = 'glass' | 'plastic';

/** Opacité d'une bête : pleine presque tout du long, fondue sur la dernière demi-seconde. */
export const bugAlpha = (life: number, maxLife: number): number => Math.max(0, Math.min(1, (maxLife - life) / BUG_FADE_MS));

/** Gravité des éclats, en multiples de la hauteur du terrain par seconde² (un peu plus forte que celle des pots : ils sont petits). */
const SHARD_GRAVITY = 2.6;

/** Bêtes à l'écran au plus (deux pièges au maximum à la fois, un peu plus quand les précédentes s'enfuient encore). */
export const MAX_BUGS = 110;
/** Durée du fondu final d'une bête, en ms. */
const BUG_FADE_MS = 450;

/** Étincelles à l'écran au plus : un plafond dur, quoi qu'il arrive (téléphones d'entrée de gamme). */
export const MAX_SPARKS = 240;
/** Qualité des effets : 1 = tout, 0,4 = environ 30 % de particules en moins. Le jeu la baisse seul si l'écran rame. */
export const QUALITY = { min: 0.4, max: 1 } as const;
/** Durée de vie (ms) des annonces selon leur ton. */
const POPUP_LIFE: Record<PopupTone, number> = { gain: 800, penalty: 1100, info: 1200, streak: 1100, combo: 1500, mode: 1900 };

export class Effects {
  shards: Shard[] = [];
  drops: Drop[] = [];
  splats: Splat[] = [];
  rings: Ring[] = [];
  popups: Popup[] = [];
  cutHalves: CutHalf[] = [];
  cores: CutCore[] = [];
  flashes: Flash[] = [];
  bugs: Bug[] = [];
  sparks: Spark[] = [];
  glows: Glow[] = [];
  /** Amplitude (px) de la secousse de l'écran, qui décroît seule. Décor : sans effet sur le jeu. */
  shake = 0;
  /** Voile rouge sur les bords du plateau après le pot piège (1 → 0). Décor : sans effet sur le jeu. */
  alarm = 0;
  /** Taille du terrain, pour faire atterrir les bêtes sur la table (renseignée par `setField`, puis par `update`). */
  private field = { width: 0, height: 0 };
  /** Densité des particules (voir QUALITY). Décor : sans effet sur le jeu. */
  private density = 1;

  constructor(private readonly random: () => number = Math.random) {}

  get active(): boolean {
    return this.shards.length + this.drops.length + this.splats.length + this.rings.length + this.popups.length + this.cutHalves.length + this.cores.length + this.flashes.length + this.bugs.length + this.sparks.length + this.glows.length > 0 || this.shake > 0.05 || this.alarm > 0.01;
  }

  /** Taille du terrain en pixels (à appeler au démarrage et à chaque redimensionnement). */
  setField(width: number, height: number): void {
    this.field = { width, height };
  }

  get quality(): number {
    return this.density;
  }

  /** Règle la densité des particules (entre QUALITY.min et QUALITY.max). */
  setQuality(value: number): void {
    this.density = Math.min(QUALITY.max, Math.max(QUALITY.min, value));
  }

  /** Éclatement d'un pot : le verre donne beaucoup d'éclats fins et brillants, le plastique peu de gros morceaux mats. */
  burst(event: SmashEvent, material: Material): void {
    const { x, y, radius, paletteIndex } = event;
    const trap = event.trap;
    const yaw0 = potYaw(event.potId, event.angle);
    for (const side of ['left', 'right'] as const) {
      const direction = side === 'left' ? -1 : 1;
      this.cutHalves.push({ x: x + direction * radius * 0.18, y, vx: event.vx * 0.25 + direction * (55 + this.random() * 35), vy: event.vy * 0.2 - 35 - this.random() * 40, angle: event.angle, spin: direction * (1.2 + this.random() * 2), life: 0, maxLife: CUT.totalMs, radius, paletteIndex, kind: event.kind, side, yaw0 });
    }
    this.cores.push({ x, y, vx: event.vx * 0.25, vy: event.vy * 0.2 - 20, angle: event.angle, life: 0, maxLife: CUT.coreOutMs, radius, paletteIndex, kind: event.kind });
    this.flashes.push({ x, y, angle: event.angle, radius, life: 0, maxLife: CUT.flashMs });
    // Un petit coup à l'écran, plus fort pour les petits pots (qui rapportent le plus) et bien plus fort pour le piège.
    this.shake = Math.max(this.shake, trap ? 9 : 2 + 36 / Math.max(20, radius) * 1.6);
    const scale = radius / 36;
    // Qualité réduite : moins d'éclats et de gouttes (jamais moins de la moitié, la coupe doit rester lisible).
    const thin = 0.55 + 0.45 * this.density;
    const shardCount = Math.round((material === 'glass' ? 18 : 10) * (0.8 + 0.4 * this.random()) * thin);
    for (let index = 0; index < shardCount; index += 1) {
      const angle = this.random() * Math.PI * 2;
      const speed = (120 + this.random() * 360) * scale;
      const size = (material === 'glass' ? 6 + this.random() * 11 : 8 + this.random() * 12) * scale;
      this.shards.push({
        x: x + Math.cos(angle) * radius * 0.3,
        y: y + Math.sin(angle) * radius * 0.3,
        vx: Math.cos(angle) * speed + event.vx * 0.3,
        vy: Math.sin(angle) * speed - 140 * scale + event.vy * 0.3,
        rot: this.random() * Math.PI * 2,
        spin: (this.random() - 0.5) * 14,
        size,
        points: this.polygon(size),
        life: 0,
        maxLife: 900 + this.random() * 500,
        paletteIndex,
        material,
      });
    }
    const dropCount = Math.round((11 + this.random() * 6) * thin);
    for (let index = 0; index < dropCount; index += 1) {
      const angle = this.random() * Math.PI * 2;
      const speed = (90 + this.random() * 300) * scale;
      this.drops.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 90 * scale,
        radius: (2.2 + this.random() * 4.6) * scale,
        life: 0,
        maxLife: 700 + this.random() * 500,
        paletteIndex,
        ...(trap ? { goo: true } : {}),
      });
    }
    const petalCount = 9 + Math.floor(this.random() * 4);
    this.splats.push({
      x,
      y,
      radius: radius * 0.95,
      life: 0,
      maxLife: trap ? 1400 : 700,
      paletteIndex,
      ...(trap ? { goo: true } : {}),
      petals: Array.from({ length: petalCount }, (_, index) => ({
        angle: (index / petalCount) * Math.PI * 2 + (this.random() - 0.5) * 0.4,
        length: radius * (0.6 + this.random() * 0.7),
        width: radius * (0.17 + this.random() * 0.15),
      })),
    });
    this.rings.push({ x, y, radius: radius * (trap ? 2.1 : 1.5), life: 0, maxLife: trap ? 460 : 320, ...(trap ? { danger: true } : {}) });
    const seconds = Math.abs(event.timeDeltaMs) / 1000;
    this.popups.push({
      x,
      y: y - radius * 0.4,
      text: `${event.timeDeltaMs < 0 ? '−' : '+'}${seconds} s`,
      ...(event.points > 0 ? { sub: `+${event.points}` } : {}),
      tone: trap ? 'penalty' : 'gain',
      life: 0,
      maxLife: trap ? 1100 : 800,
    });
    if (trap) {
      this.alarm = 1;
      this.spillBugs(event);
    }
  }

  /** Annonce centrée (nouveau niveau, nouveau décor) : un grand texte qui monte et s'efface. */
  announce(text: string, x: number, y: number, tone: Extract<PopupTone, 'info' | 'mode'> = 'info', sub?: string): void {
    this.popups.push({ x, y, text, ...(sub ? { sub } : {}), tone, life: 0, maxLife: POPUP_LIFE[tone] });
  }

  /**
   * Un palier de série. 5 pots d'affilée : une grande explosion d'étincelles à l'endroit de la coupe. 8 pots (puis tous les
   * 4) : « COMBO ! » au centre du plateau, une gerbe dorée et trois ondes. Décor pur : aucune incidence sur le score.
   */
  celebrate(milestone: StreakMilestone, x: number, y: number, paletteIndex: number, text: string, sub?: string): void {
    const combo = milestone === 'combo';
    const width = this.field.width > 0 ? this.field.width : 640;
    const height = this.field.height > 0 ? this.field.height : 400;
    // Les vitesses suivent la taille du plateau : la même explosion sur un téléphone et sur un grand écran.
    const reach = Math.min(width, height) / 400;
    const count = Math.round((combo ? 46 : 64) * (0.5 + 0.5 * this.density));
    for (let index = 0; index < count; index += 1) {
      const angle = (index / count) * Math.PI * 2 + (this.random() - 0.5) * 0.4;
      const speed = (combo ? 200 + this.random() * 320 : 260 + this.random() * 480) * reach;
      const roll = this.random();
      this.sparks.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 40 * reach,
        size: (combo ? 3 : 2.6) + this.random() * 3.8,
        life: 0,
        maxLife: 650 + this.random() * 650,
        paletteIndex,
        tint: roll < 0.4 ? 'palette' : roll < 0.78 ? 'gold' : 'white',
      });
    }
    if (this.sparks.length > MAX_SPARKS) this.sparks.splice(0, this.sparks.length - MAX_SPARKS);
    this.glows.push({ x, y, radius: (combo ? 170 : 130) * reach, life: 0, maxLife: combo ? 560 : 440, paletteIndex, tint: combo ? 'gold' : 'white' });
    this.rings.push({ x, y, radius: 120 * reach, life: 0, maxLife: 520 });
    if (combo) {
      this.rings.push({ x, y, radius: 190 * reach, life: 0, maxLife: 680 });
      this.rings.push({ x, y, radius: 70 * reach, life: 0, maxLife: 380 });
    }
    this.shake = Math.max(this.shake, combo ? 7 : 5);
    const tone: PopupTone = combo ? 'combo' : 'streak';
    this.popups.push({ x: combo ? width / 2 : x, y: combo ? height * 0.46 : Math.max(52, y - 54), text, ...(sub ? { sub } : {}), tone, life: 0, maxLife: POPUP_LIFE[tone] });
  }

  /**
   * Le bocal éclate : une nuée de bêtes en jaillit. Elles retombent sur la table puis détalent chacune de son côté.
   * Leur nombre suit la taille du pot (une trentaine pour un grand bocal).
   */
  private spillBugs(event: SmashEvent): void {
    const { x, y, radius } = event;
    const scale = radius / 36;
    const count = Math.round((22 + radius * 0.4) * (0.85 + 0.3 * this.random()));
    const height = this.field.height > 0 ? this.field.height : y + radius * 4;
    for (let index = 0; index < count; index += 1) {
      const roll = this.random();
      const species: BugSpecies = roll < 0.5 ? 'punaise' : roll < 0.8 ? 'pou' : 'cafard';
      const length = { punaise: 19 + this.random() * 6, pou: 10 + this.random() * 3.5, cafard: 24 + this.random() * 7 }[species] * Math.min(1.3, Math.max(0.8, scale));
      const angle = this.random() * Math.PI * 2;
      const speed = (130 + this.random() * 420) * scale;
      const bandTop = height * 0.84;
      const floorY = Math.min(height - 6, Math.max(bandTop + this.random() * height * 0.12, y + 4));
      this.bugs.push({
        x: x + Math.cos(angle) * radius * 0.35,
        y: y + Math.sin(angle) * radius * 0.35,
        vx: Math.cos(angle) * speed + event.vx * 0.25,
        vy: Math.sin(angle) * speed - 160 * scale + event.vy * 0.25,
        angle: this.random() * Math.PI * 2,
        spin: (this.random() - 0.5) * 16,
        heading: 0,
        size: length,
        species,
        variant: Math.floor(this.random() * BUG_VARIANTS),
        phase: this.random() * Math.PI * 2,
        state: 'air',
        floorY,
        originX: x,
        speed: (70 + this.random() * 110) * Math.max(0.8, scale) * (species === 'pou' ? 0.7 : species === 'cafard' ? 1.35 : 1),
        phaseMs: 0,
        running: true,
        life: 0,
        maxLife: 2600 + this.random() * 1800,
      });
    }
    if (this.bugs.length > MAX_BUGS) this.bugs.splice(0, this.bugs.length - MAX_BUGS);
  }

  update(dtMs: number, fieldHeight: number, fieldWidth = this.field.width): void {
    const seconds = Math.min(dtMs, 50) / 1000;
    const gravity = SHARD_GRAVITY * fieldHeight;
    this.field = { width: fieldWidth, height: fieldHeight };
    for (const shard of this.shards) {
      shard.life += dtMs;
      shard.vy += gravity * seconds;
      shard.vx *= 1 - 0.6 * seconds;
      shard.x += shard.vx * seconds;
      shard.y += shard.vy * seconds;
      shard.rot += shard.spin * seconds;
    }
    for (const drop of this.drops) {
      drop.life += dtMs;
      drop.vy += gravity * 0.8 * seconds;
      drop.vx *= 1 - 1.1 * seconds;
      drop.x += drop.vx * seconds;
      drop.y += drop.vy * seconds;
    }
    for (const splat of this.splats) splat.life += dtMs;
    for (const ring of this.rings) ring.life += dtMs;
    for (const popup of this.popups) {
      popup.life += dtMs;
      popup.y -= 46 * seconds;
    }
    for (const half of this.cutHalves) {
      half.life += dtMs;
      half.vy += gravity * 0.55 * seconds;
      half.x += half.vx * seconds;
      half.y += half.vy * seconds;
      half.angle += half.spin * seconds;
    }
    for (const core of this.cores) {
      core.life += dtMs;
      core.vy += gravity * 0.55 * seconds;
      core.x += core.vx * seconds;
      core.y += core.vy * seconds;
    }
    for (const flash of this.flashes) flash.life += dtMs;
    for (const spark of this.sparks) {
      spark.life += dtMs;
      spark.vy += gravity * 0.3 * seconds;
      const drag = Math.max(0, 1 - 1.5 * seconds);
      spark.vx *= drag;
      spark.vy *= drag;
      spark.x += spark.vx * seconds;
      spark.y += spark.vy * seconds;
    }
    for (const glow of this.glows) glow.life += dtMs;
    for (const bug of this.bugs) this.moveBug(bug, dtMs, seconds, gravity, fieldHeight);
    this.shake = this.shake > 0.05 ? this.shake * Math.max(0, 1 - 9 * seconds) : 0;
    this.alarm = this.alarm > 0.01 ? Math.max(0, this.alarm - dtMs / 700) : 0;
    this.shards = this.shards.filter((shard) => shard.life < shard.maxLife);
    this.drops = this.drops.filter((drop) => drop.life < drop.maxLife);
    this.splats = this.splats.filter((splat) => splat.life < splat.maxLife);
    this.rings = this.rings.filter((ring) => ring.life < ring.maxLife);
    this.popups = this.popups.filter((popup) => popup.life < popup.maxLife);
    this.cutHalves = this.cutHalves.filter((half) => half.life < half.maxLife);
    this.cores = this.cores.filter((core) => core.life < core.maxLife);
    this.flashes = this.flashes.filter((flash) => flash.life < flash.maxLife);
    this.sparks = this.sparks.filter((spark) => spark.life < spark.maxLife);
    this.glows = this.glows.filter((glow) => glow.life < glow.maxLife);
    this.bugs = this.bugs.filter((bug) => bug.life < bug.maxLife && (fieldWidth <= 0 || (bug.x > -bug.size * 2 && bug.x < fieldWidth + bug.size * 2)));
  }

  /** Une bête : vol balistique, atterrissage sur la table, puis course par à-coups loin du point d'impact. */
  private moveBug(bug: Bug, dtMs: number, seconds: number, gravity: number, fieldHeight: number): void {
    bug.life += dtMs;
    if (bug.state === 'air') {
      bug.vy += gravity * seconds;
      bug.vx *= 1 - 0.35 * seconds;
      bug.x += bug.vx * seconds;
      bug.y += bug.vy * seconds;
      bug.angle += bug.spin * seconds;
      bug.phase += 30 * seconds; // elle se débat en l'air
      if (bug.vy > 0 && bug.y >= bug.floorY) {
        bug.y = bug.floorY;
        bug.state = 'crawl';
        // Elle détale en s'éloignant de l'éclatement, avec un peu d'écart ; vers le haut ou le bas de la table au hasard.
        const away = bug.x >= bug.originX ? 0 : Math.PI;
        bug.heading = away + (this.random() - 0.5) * 1.5;
        bug.running = this.random() < 0.8;
        bug.phaseMs = 120 + this.random() * 380;
      }
      return;
    }
    // Au sol : alternance de courses (pattes en pleine démarche) et de pauses (antennes qui frétillent).
    bug.phaseMs -= dtMs;
    if (bug.phaseMs <= 0) {
      bug.running = !bug.running;
      bug.phaseMs = bug.running ? 260 + this.random() * 520 : 70 + this.random() * 300;
      if (bug.running) bug.heading += (this.random() - 0.5) * 1.1; // elle change un peu de cap en repartant
    }
    const bandTop = fieldHeight * 0.83;
    if (bug.running) {
      const gait = 0.75 + 0.25 * Math.sin(bug.life * 0.02 + bug.originX); // la vitesse ondule avec les foulées
      bug.x += Math.cos(bug.heading) * bug.speed * gait * seconds;
      bug.y += Math.sin(bug.heading) * bug.speed * gait * seconds * 0.55;
      bug.phase += (9 + bug.speed * 0.07) * seconds * 2.2;
      // La table s'arrête en haut et en bas : elle rebondit sur ces bords en inversant sa composante verticale.
      if (bug.y < bandTop || bug.y > fieldHeight - 4) {
        bug.y = Math.min(fieldHeight - 4, Math.max(bandTop, bug.y));
        bug.heading = -bug.heading;
      }
    } else {
      bug.phase += 3 * seconds; // pause : seules les antennes bougent
    }
    // Le corps se tourne vers sa course, en douceur.
    const target = bug.heading + Math.PI / 2;
    let delta = (target - bug.angle) % (Math.PI * 2);
    if (delta > Math.PI) delta -= Math.PI * 2;
    if (delta < -Math.PI) delta += Math.PI * 2;
    bug.angle += delta * Math.min(1, 14 * seconds);
  }

  clear(): void {
    this.shards = [];
    this.drops = [];
    this.splats = [];
    this.rings = [];
    this.popups = [];
    this.cutHalves = [];
    this.cores = [];
    this.flashes = [];
    this.sparks = [];
    this.glows = [];
    this.bugs = [];
    this.shake = 0;
    this.alarm = 0;
  }

  /** Un morceau de verre : polygone irrégulier à 3 ou 4 sommets, plutôt allongé. */
  private polygon(size: number): ReadonlyArray<readonly [number, number]> {
    const count = 3 + Math.floor(this.random() * 2);
    const stretch = 0.6 + this.random() * 0.9;
    return Array.from({ length: count }, (_, index) => {
      const angle = (index / count) * Math.PI * 2 + (this.random() - 0.5) * 0.9;
      const radius = size * (0.55 + this.random() * 0.5);
      return [Math.cos(angle) * radius * stretch, Math.sin(angle) * radius] as const;
    });
  }
}
