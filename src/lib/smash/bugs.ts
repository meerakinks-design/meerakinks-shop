// Les bêtes du pot piège (mode « durer »). Trois espèces, toutes mauvaises pour les cheveux et pour les routines :
//   - la PUNAISE (punaise « bouclier » : corps en écu, bord rayé, membrane sombre au bout des ailes) ;
//   - le POU (petit, translucide, abdomen annelé, pattes écartées à griffes) ;
//   - le CAFARD (long, acajou luisant, collier pâle autour du pronotum, longues antennes).
// Le corps est pré-dessiné une fois par espèce et par variante (un sprite recopié à chaque image) ; les PATTES et les
// ANTENNES sont tracées en direct : elles marchent (démarche en tripode : trois pattes avancent pendant que les trois autres
// poussent), c'est ce qui fait « vivre » la bête. Ce fichier ne touche à aucune API du navigateur en dehors du contexte 2D
// qu'on lui passe : il se teste avec un faux contexte.
//
// Repère : la bête est dessinée à l'échelle 1 (unités de dessin), centrée sur (0, 0), TÊTE VERS LE HAUT (−Y).

export type BugCtx = CanvasRenderingContext2D;

export type BugSpecies = 'punaise' | 'pou' | 'cafard';
export const BUG_SPECIES: readonly BugSpecies[] = ['punaise', 'pou', 'cafard'];

/** Nombre de variantes de couleur de chaque espèce. */
export const BUG_VARIANTS = 3;

/** Longueur du corps en unités de dessin (de la tête à l'arrière). */
export const BUG_LENGTH: Record<BugSpecies, number> = { punaise: 23, pou: 10, cafard: 31 };

/** Boîte des sprites de corps (unités de dessin) : assez large pour tout le corps, sans les pattes. */
export const BUG_BOX = { width: 24, height: 40 } as const;

const TAU = Math.PI * 2;

/** Générateur à graine (déterministe) : les mouchetures d'une punaise sont toujours les mêmes pour une même variante. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Stops = ReadonlyArray<readonly [number, string]>;

const radialGradient = (ctx: BugCtx, x: number, y: number, r: number, stops: Stops): CanvasGradient => {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, r);
  for (const [offset, color] of stops) gradient.addColorStop(offset, color);
  return gradient;
};

/** Reflet brillant d'une carapace : une petite ellipse claire, fondue sur ses bords. */
function gloss(ctx: BugCtx, x: number, y: number, rx: number, ry: number, rotation: number, alpha: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.scale(rx, ry);
  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  gradient.addColorStop(0, `rgba(255,248,230,${alpha})`);
  gradient.addColorStop(1, 'rgba(255,248,230,0)');
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function eye(ctx: BugCtx, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = radialGradient(ctx, x - r * 0.3, y - r * 0.3, r * 1.2, [
    [0, '#6b5a4a'],
    [0.45, '#140c08'],
    [1, '#050302'],
  ]);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x - r * 0.32, y - r * 0.36, r * 0.28, 0, TAU);
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.fill();
}

// ---------------------------------------------------------------------------------------------------------------
// Corps
// ---------------------------------------------------------------------------------------------------------------

interface ShieldColors {
  light: string;
  base: string;
  dark: string;
}
const PUNAISE_COLORS: readonly ShieldColors[] = [
  { light: '#a89252', base: '#6f5d2c', dark: '#2c2210' }, // olive brun
  { light: '#9a6a42', base: '#5d3a1f', dark: '#241408' }, // brun roux
  { light: '#7f8a4c', base: '#48532a', dark: '#1c2310' }, // vert de gris
];

function shieldPath(ctx: BugCtx): void {
  ctx.beginPath();
  ctx.moveTo(0, -11.2);
  ctx.bezierCurveTo(2.2, -11.2, 3.1, -9.6, 3.2, -8.2);
  ctx.bezierCurveTo(5.5, -7.6, 8.4, -5.6, 8.4, -3.2);
  ctx.bezierCurveTo(8.6, 3, 7.4, 8.2, 3.8, 10.8);
  ctx.bezierCurveTo(2.2, 11.8, -2.2, 11.8, -3.8, 10.8);
  ctx.bezierCurveTo(-7.4, 8.2, -8.6, 3, -8.4, -3.2);
  ctx.bezierCurveTo(-8.4, -5.6, -5.5, -7.6, -3.2, -8.2);
  ctx.bezierCurveTo(-3.1, -9.6, -2.2, -11.2, 0, -11.2);
  ctx.closePath();
}

function drawPunaise(ctx: BugCtx, variant: number): void {
  const colors = PUNAISE_COLORS[variant % PUNAISE_COLORS.length] ?? PUNAISE_COLORS[0]!;
  const random = seeded(101 + variant * 17);

  // Bord de l'abdomen (le « connexivum ») : un liseré sombre rayé de clair, visible tout autour de l'écu.
  shieldPath(ctx);
  ctx.fillStyle = colors.dark;
  ctx.fill();
  ctx.save();
  shieldPath(ctx);
  ctx.setLineDash([2.1, 1.7]);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#d9c796';
  ctx.stroke();
  ctx.restore();

  // Corps : dégradé qui monte du brun sombre aux bords vers une carapace éclairée en haut à gauche.
  ctx.save();
  ctx.scale(0.9, 0.93);
  shieldPath(ctx);
  ctx.fillStyle = radialGradient(ctx, -2.6, -3.4, 14, [
    [0, colors.light],
    [0.55, colors.base],
    [1, colors.dark],
  ]);
  ctx.fill();
  ctx.restore();

  // Pronotum : bande sombre qui épouse les épaules.
  ctx.beginPath();
  ctx.moveTo(-7.6, -3.4);
  ctx.bezierCurveTo(-7.4, -5.6, -4.8, -7.2, -3, -7.7);
  ctx.lineTo(3, -7.7);
  ctx.bezierCurveTo(4.8, -7.2, 7.4, -5.6, 7.6, -3.4);
  ctx.bezierCurveTo(4, -2.2, -4, -2.2, -7.6, -3.4);
  ctx.closePath();
  ctx.fillStyle = 'rgba(28,18,8,0.5)';
  ctx.fill();

  // Écusson (scutellum) : triangle clair à pointe pâle, typique des punaises « bouclier ».
  ctx.beginPath();
  ctx.moveTo(-4.4, -3);
  ctx.lineTo(4.4, -3);
  ctx.quadraticCurveTo(2.6, 4.4, 0, 7.4);
  ctx.quadraticCurveTo(-2.6, 4.4, -4.4, -3);
  ctx.closePath();
  ctx.fillStyle = radialGradient(ctx, 0, -1, 8, [
    [0, colors.light],
    [1, colors.base],
  ]);
  ctx.fill();
  ctx.lineWidth = 0.5;
  ctx.strokeStyle = 'rgba(20,12,6,0.6)';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 6.5, 0.9, 0, TAU);
  ctx.fillStyle = '#e8dcb0';
  ctx.fill();

  // Membrane au bout des ailes : sombre, translucide, parcourue de nervures.
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-5.2, 5.2);
  ctx.quadraticCurveTo(-4.2, 10.8, 0, 11);
  ctx.quadraticCurveTo(4.2, 10.8, 5.2, 5.2);
  ctx.quadraticCurveTo(0, 8.6, -5.2, 5.2);
  ctx.closePath();
  ctx.fillStyle = 'rgba(22,14,8,0.55)';
  ctx.fill();
  ctx.lineWidth = 0.35;
  ctx.strokeStyle = 'rgba(255,240,200,0.28)';
  for (const x of [-3, -1, 1, 3]) {
    ctx.beginPath();
    ctx.moveTo(x * 0.7, 6.4);
    ctx.lineTo(x * 1.2, 10.2);
    ctx.stroke();
  }
  ctx.restore();

  // Mouchetures : des points sombres tout autour, comme sur une vraie punaise.
  ctx.fillStyle = 'rgba(24,14,6,0.5)';
  for (let index = 0; index < 22; index += 1) {
    const x = (random() - 0.5) * 12.4;
    const y = -6.4 + random() * 15;
    const r = 0.28 + random() * 0.42;
    if (Math.abs(x) > 8 - Math.max(0, y) * 0.28) continue;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }

  // Tête et yeux.
  ctx.beginPath();
  ctx.ellipse(0, -8.9, 2.7, 2.5, 0, 0, TAU);
  ctx.fillStyle = radialGradient(ctx, -0.8, -9.6, 4, [
    [0, colors.light],
    [1, colors.dark],
  ]);
  ctx.fill();
  eye(ctx, -1.95, -8.4, 0.8);
  eye(ctx, 1.95, -8.4, 0.8);

  // Contour et reflet de carapace.
  ctx.save();
  shieldPath(ctx);
  ctx.lineWidth = 0.7;
  ctx.strokeStyle = 'rgba(18,10,4,0.8)';
  ctx.stroke();
  ctx.restore();
  gloss(ctx, -3, -1.4, 2.3, 5.2, -0.28, 0.3);
}

function drawPou(ctx: BugCtx, variant: number): void {
  // Variante 2 : un pou « gorgé de sang » (abdomen rouge sombre), pour ne pas avoir que des bêtes identiques.
  const fed = variant % BUG_VARIANTS === 2;
  const tan = variant % BUG_VARIANTS === 1 ? { light: '#d6c7a2', base: '#a89466', dark: '#5f4d2c' } : { light: '#e3d6b4', base: '#b9a47a', dark: '#6a5632' };
  const abdomen = fed ? { light: '#c24a3a', base: '#7e2418', dark: '#2e0c08' } : tan;

  // Abdomen annelé (translucide, plus clair au centre).
  ctx.beginPath();
  ctx.ellipse(0, 2.4, 2.9, 3.7, 0, 0, TAU);
  ctx.fillStyle = radialGradient(ctx, -0.7, 1.4, 4.6, [
    [0, abdomen.light],
    [0.6, abdomen.base],
    [1, abdomen.dark],
  ]);
  ctx.fill();
  ctx.lineWidth = 0.28;
  ctx.strokeStyle = 'rgba(40,24,10,0.6)';
  for (let ring = 0; ring < 5; ring += 1) {
    const y = 0 + ring * 1.35;
    const half = 2.7 * Math.sqrt(Math.max(0, 1 - ((y - 2.4) / 3.7) ** 2));
    ctx.beginPath();
    ctx.moveTo(-half, y);
    ctx.quadraticCurveTo(0, y + 0.55, half, y);
    ctx.stroke();
  }
  // Taches sur les flancs (stigmates).
  ctx.fillStyle = 'rgba(40,24,10,0.55)';
  for (const y of [1.6, 3.2]) {
    ctx.beginPath();
    ctx.arc(-2.25, y, 0.28, 0, TAU);
    ctx.arc(2.25, y, 0.28, 0, TAU);
    ctx.fill();
  }

  // Thorax, puis tête aplatie à gros « museau ».
  ctx.beginPath();
  ctx.ellipse(0, -1.4, 2.1, 1.5, 0, 0, TAU);
  ctx.fillStyle = radialGradient(ctx, -0.5, -1.8, 3, [
    [0, tan.light],
    [1, tan.dark],
  ]);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, -3.9, 1.5, 1.35, 0, 0, TAU);
  ctx.fillStyle = radialGradient(ctx, -0.4, -4.2, 2.2, [
    [0, tan.light],
    [1, tan.dark],
  ]);
  ctx.fill();
  ctx.fillStyle = '#120a05';
  for (const x of [-0.95, 0.95]) {
    ctx.beginPath();
    ctx.arc(x, -4.15, 0.36, 0, TAU);
    ctx.fill();
  }
  ctx.save();
  ctx.lineWidth = 0.4;
  ctx.strokeStyle = 'rgba(30,18,8,0.75)';
  ctx.beginPath();
  ctx.ellipse(0, 2.4, 2.9, 3.7, 0, 0, TAU);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, -1.4, 2.1, 1.5, 0, 0, TAU);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, -3.9, 1.5, 1.35, 0, 0, TAU);
  ctx.stroke();
  ctx.restore();
  gloss(ctx, -1, 1.4, 0.8, 1.8, -0.2, 0.28);
}

const CAFARD_COLORS: readonly { light: string; base: string; dark: string; collar: string }[] = [
  { light: '#b8672c', base: '#6b3416', dark: '#220d05', collar: '#d9a24b' },
  { light: '#9e5528', base: '#55270f', dark: '#1a0a04', collar: '#cf9a45' },
  { light: '#8a4a22', base: '#43200c', dark: '#150803', collar: '#c28a3c' },
];

function drawCafard(ctx: BugCtx, variant: number): void {
  const colors = CAFARD_COLORS[variant % CAFARD_COLORS.length] ?? CAFARD_COLORS[0]!;

  // Ailes : un grand ovale luisant, séparé en deux par la suture centrale.
  ctx.beginPath();
  ctx.ellipse(0, 3.4, 6.5, 12.4, 0, 0, TAU);
  ctx.fillStyle = radialGradient(ctx, -2.4, -1.2, 15, [
    [0, colors.light],
    [0.5, colors.base],
    [1, colors.dark],
  ]);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0, 3.4, 6.5, 12.4, 0, 0, TAU);
  ctx.clip();
  ctx.lineWidth = 0.35;
  ctx.strokeStyle = 'rgba(20,8,3,0.55)';
  for (const side of [-1, 1]) {
    for (let vein = 0; vein < 6; vein += 1) {
      const y = -3 + vein * 3.1;
      ctx.beginPath();
      ctx.moveTo(side * 0.4, y);
      ctx.quadraticCurveTo(side * 3, y + 0.8, side * 6.2, y + 2.6);
      ctx.stroke();
    }
  }
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(0, -4.6);
  ctx.quadraticCurveTo(0.5, 6, 0, 15.8);
  ctx.lineWidth = 0.7;
  ctx.strokeStyle = 'rgba(14,5,2,0.85)';
  ctx.stroke();

  // Pointes à l'arrière (les cerques).
  ctx.lineCap = 'round';
  ctx.lineWidth = 0.8;
  ctx.strokeStyle = '#1a0a04';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 1.1, 15.4);
    ctx.lineTo(side * 1.9, 17.6);
    ctx.stroke();
  }

  // Pronotum : collier pâle autour d'un centre sombre.
  ctx.beginPath();
  ctx.ellipse(0, -8.7, 5.8, 4.7, 0, 0, TAU);
  ctx.fillStyle = radialGradient(ctx, -1.2, -9.4, 7, [
    [0, '#f0c77a'],
    [1, colors.collar],
  ]);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, -8.6, 3.5, 2.8, 0, 0, TAU);
  ctx.fillStyle = radialGradient(ctx, -0.8, -9.2, 4.2, [
    [0, colors.base],
    [1, colors.dark],
  ]);
  ctx.fill();
  ctx.lineWidth = 0.6;
  ctx.strokeStyle = 'rgba(20,8,3,0.8)';
  ctx.beginPath();
  ctx.ellipse(0, -8.7, 5.8, 4.7, 0, 0, TAU);
  ctx.stroke();

  // Tête et yeux.
  ctx.beginPath();
  ctx.ellipse(0, -13.4, 2.6, 2.7, 0, 0, TAU);
  ctx.fillStyle = radialGradient(ctx, -0.7, -14, 4, [
    [0, colors.light],
    [1, colors.dark],
  ]);
  ctx.fill();
  eye(ctx, -1.6, -13.7, 0.85);
  eye(ctx, 1.6, -13.7, 0.85);

  // Contour des ailes + reflet.
  ctx.beginPath();
  ctx.ellipse(0, 3.4, 6.5, 12.4, 0, 0, TAU);
  ctx.lineWidth = 0.6;
  ctx.strokeStyle = 'rgba(14,5,2,0.8)';
  ctx.stroke();
  gloss(ctx, -2.6, 1, 1.6, 7.4, -0.12, 0.34);
}

/** Dessine le CORPS d'une bête (sans pattes ni antennes), centré sur l'origine, tête vers le haut. */
export function drawBugBody(ctx: BugCtx, species: BugSpecies, variant: number): void {
  ctx.save();
  ctx.lineJoin = 'round';
  if (species === 'punaise') drawPunaise(ctx, variant);
  else if (species === 'pou') drawPou(ctx, variant);
  else drawCafard(ctx, variant);
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------------------------
// Pattes et antennes (tracées en direct)
// ---------------------------------------------------------------------------------------------------------------

interface LegPlan {
  /** Position de l'attache de chaque paire de pattes (avant, milieu, arrière) : ordonnée et demi-largeur. */
  attach: readonly (readonly [number, number])[];
  /** Longueur de la cuisse et du tibia. */
  seg: readonly [number, number];
  /** Épaisseur du trait. */
  width: number;
  color: string;
  /** Angle de base de chaque paire, en degrés (0 = tout droit sur le côté, positif = vers l'avant). */
  base: readonly [number, number, number];
  /** Amplitude du balancement, en degrés. */
  swing: number;
  /** Antennes : longueur, origine (y de la tête), écartement et épaisseur. */
  antenna: { length: number; y: number; spread: number; width: number };
}

const LEGS: Record<BugSpecies, LegPlan> = {
  punaise: {
    attach: [[-5.2, 4.6], [-0.4, 6.8], [4.6, 5.4]],
    seg: [5.4, 6.2],
    width: 0.95,
    color: '#241608',
    base: [48, 6, -42],
    swing: 24,
    antenna: { length: 9.5, y: -9.8, spread: 1.6, width: 0.6 },
  },
  pou: {
    attach: [[-1.9, 1.5], [-0.8, 2], [0.5, 1.8]],
    seg: [2.6, 3],
    width: 0.62,
    color: '#4a3a22',
    base: [42, 6, -38],
    swing: 26,
    antenna: { length: 2.6, y: -4.8, spread: 0.7, width: 0.35 },
  },
  cafard: {
    attach: [[-10, 3.8], [-4.4, 5.4], [3, 5.6]],
    seg: [8.4, 10.4],
    width: 1.1,
    color: '#2a1206',
    base: [50, 4, -46],
    swing: 22,
    antenna: { length: 26, y: -15, spread: 1.9, width: 0.55 },
  },
};

/** Phase d'un groupe de pattes : la démarche en tripode fait avancer (avant gauche, milieu droit, arrière gauche) puis les trois autres. */
const GROUP_PHASE = [0, Math.PI, 0] as const;

/**
 * Trace les six pattes (deux segments chacune) et les deux antennes. `phase` (radians) avance avec la marche ; `reach` (0..1)
 * règle l'amplitude : 1 = la bête court, 0 = pattes repliées au repos (bête en l'air, qui se débat un peu).
 */
export function drawBugLimbs(ctx: BugCtx, species: BugSpecies, phase: number, reach = 1): void {
  const plan = LEGS[species];
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = plan.color;
  ctx.lineWidth = plan.width;
  for (const side of [-1, 1]) {
    plan.attach.forEach(([attachY, attachX], pair) => {
      const group = side === -1 ? GROUP_PHASE[pair]! : GROUP_PHASE[pair]! + Math.PI;
      const swing = Math.sin(phase + group) * plan.swing * reach;
      const degrees = (plan.base[pair] ?? 0) + swing;
      const angle = (degrees * Math.PI) / 180;
      // Cuisse : part de l'attache, vers l'extérieur et un peu en avant ou en arrière.
      const kneeX = side * (attachX + Math.cos(angle) * plan.seg[0]);
      const kneeY = attachY - Math.sin(angle) * plan.seg[0];
      // Tibia : se replie vers l'arrière, vers le sol ; il se lève un peu quand la patte avance.
      const lift = Math.max(0, Math.cos(phase + group)) * 0.18 * reach;
      const shin = angle - 0.5 - lift;
      const footX = kneeX + side * Math.cos(shin) * plan.seg[1];
      const footY = kneeY - Math.sin(shin) * plan.seg[1];
      ctx.beginPath();
      ctx.moveTo(side * attachX * 0.55, attachY);
      ctx.lineTo(side * attachX, attachY);
      ctx.lineTo(kneeX, kneeY);
      ctx.lineTo(footX, footY);
      ctx.stroke();
      if (species === 'pou') {
        // Griffe : le pou s'accroche au cheveu.
        ctx.beginPath();
        ctx.moveTo(footX, footY);
        ctx.lineTo(footX + side * 0.5, footY - 0.7);
        ctx.stroke();
      }
    });
    // Antenne : une courbe souple qui oscille avec le temps.
    const { length, y, spread, width } = plan.antenna;
    const wobble = Math.sin(phase * 0.8 + (side === -1 ? 0 : 1.7)) * length * 0.16;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(side * spread, y);
    ctx.quadraticCurveTo(side * (spread + length * 0.42 + wobble), y - length * 0.5, side * (spread + length * 0.22 + wobble * 1.8), y - length);
    ctx.stroke();
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------------------------
// Sprites de corps
// ---------------------------------------------------------------------------------------------------------------

export interface BugSprite {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  /** Pixels de l'image par unité de dessin. */
  scale: number;
}

type MakeCanvas = (width: number, height: number) => HTMLCanvasElement | OffscreenCanvas;

/** Pré-dessine le corps d'une bête dans une image (recopiée à chaque tour d'animation : peu coûteux). */
export function createBugSprite(species: BugSpecies, variant: number, scale: number, makeCanvas: MakeCanvas): BugSprite {
  const canvas = makeCanvas(Math.ceil(BUG_BOX.width * scale), Math.ceil(BUG_BOX.height * scale));
  const ctx = canvas.getContext('2d') as BugCtx | null;
  if (ctx) {
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.scale(scale, scale);
    drawBugBody(ctx, species, variant);
  }
  return { canvas, scale };
}

export interface BugPlacement {
  x: number;
  y: number;
  /** Rotation en radians (0 = tête vers le haut). */
  angle: number;
  /** Longueur du corps à l'écran, en pixels. */
  size: number;
  phase: number;
  reach: number;
  alpha?: number;
  /** Ombre portée au sol (bête qui marche). */
  shadow?: boolean;
}

/** Dessine une bête entière (ombre, pattes, antennes, corps) à sa place. */
export function drawBug(ctx: BugCtx, sprite: BugSprite, species: BugSpecies, placement: BugPlacement): void {
  const { x, y, angle, size, phase, reach, alpha = 1, shadow = false } = placement;
  const unit = size / BUG_LENGTH[species];
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  if (shadow) {
    ctx.save();
    ctx.translate(x + size * 0.12, y + size * 0.16);
    ctx.rotate(angle);
    ctx.scale(unit, unit);
    ctx.fillStyle = 'rgba(30,18,10,0.28)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 8.2, BUG_LENGTH[species] * 0.44, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(unit, unit);
  drawBugLimbs(ctx, species, phase, reach);
  ctx.drawImage(sprite.canvas as CanvasImageSource, -BUG_BOX.width / 2, -BUG_BOX.height / 2, BUG_BOX.width, BUG_BOX.height);
  ctx.restore();
}

/** Remplit un bocal : dessine `count` bêtes entassées dans le rectangle donné (pour le sprite du pot piège). */
export function drawBugPile(
  ctx: BugCtx,
  area: { left: number; top: number; right: number; bottom: number },
  count: number,
  seed: number,
  sprites: ReadonlyMap<string, BugSprite>,
  makeSizeFor: (species: BugSpecies) => number,
): void {
  const random = seeded(seed);
  for (let index = 0; index < count; index += 1) {
    const species = BUG_SPECIES[Math.floor(random() * BUG_SPECIES.length)] ?? 'punaise';
    const variant = Math.floor(random() * BUG_VARIANTS);
    const sprite = sprites.get(`${species}-${variant}`);
    if (!sprite) continue;
    drawBug(ctx, sprite, species, {
      x: area.left + random() * (area.right - area.left),
      y: area.top + (0.15 + 0.85 * Math.sqrt(random())) * (area.bottom - area.top),
      angle: random() * TAU,
      size: makeSizeFor(species) * (0.8 + 0.4 * random()),
      phase: random() * TAU,
      reach: 0.5,
    });
  }
}
