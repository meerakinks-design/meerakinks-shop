import { BUG_SPECIES, BUG_VARIANTS, createBugSprite, drawBugBody, drawBugPile, type BugSprite } from './bugs';
import type { PotKind } from './engine';
import { tone, type PotPalette } from './palette';

// Dessin des pots du mini-jeu (D-19, P-42) : des contenants cosmétiques GÉNÉRIQUES, sans marque ni nom de produit.
// Rien d'une icône : chaque matière est construite avec des dégradés. Verre (reflets longs, bords sombres, lumière
// rebondie), plastique (brillant doux), métal (bandes très contrastées, moletage). Lumière unique, en haut à gauche.
// Ce fichier ne touche à aucune API du navigateur en dehors du contexte 2D qu'on lui passe : il se teste avec un faux contexte.

export type Ctx = CanvasRenderingContext2D;

/** Boîte de dessin : 100 × 120 unités, centrée sur (0, 0). Les pots y tiennent tous. */
export const DESIGN = { width: 100, height: 120, visualHeight: 108 } as const;

/** Verre pour les pots de crème (Fluffy Kinks, Velvet), le flacon « élixir » (compte-gouttes) et le bocal piège, plastique pour le flacon de brume, SLIK, le tube, le spray et la pompe. */
export const POT_MATERIAL: Record<PotKind, 'glass' | 'plastic'> = {
  jar: 'glass', dropper: 'glass', bottle: 'plastic', tube: 'plastic', spray: 'plastic', pump: 'plastic', velvet: 'glass', fluffy: 'glass', slik: 'plastic', trap: 'glass',
};

const TAU = Math.PI * 2;
type Stops = ReadonlyArray<readonly [number, string]>;

interface Metal {
  h: number;
  s: number;
}
/** Or, argent, or rose : choisi selon la couleur du pot, pour varier les bouchons. */
const METALS: readonly Metal[] = [
  { h: 43, s: 62 },
  { h: 214, s: 7 },
  { h: 17, s: 42 },
];
const metalAt = (paletteIndex: number): Metal => METALS[paletteIndex % METALS.length] ?? METALS[0]!;
const metal = (m: Metal, lightness: number, alpha = 1) => (alpha >= 1 ? `hsl(${m.h} ${m.s}% ${lightness}%)` : `hsl(${m.h} ${m.s}% ${lightness}% / ${alpha})`);

const linear = (ctx: Ctx, x0: number, y0: number, x1: number, y1: number, stops: Stops): CanvasGradient => {
  const gradient = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [offset, color] of stops) gradient.addColorStop(offset, color);
  return gradient;
};
const radial = (ctx: Ctx, x: number, y: number, r0: number, r1: number, stops: Stops, scaleY = 1): CanvasGradient => {
  void scaleY;
  const gradient = ctx.createRadialGradient(x, y, r0, x, y, r1);
  for (const [offset, color] of stops) gradient.addColorStop(offset, color);
  return gradient;
};

/** Cylindre éclairé d'en haut à gauche : bord sombre, bande claire, lumière rebondie sur le bord ombré. */
const cylinderStops = (p: PotPalette, lift = 0, saturation?: number): Stops => [
  [0, tone(p, -26 + lift, 1, saturation)],
  [0.06, tone(p, -14 + lift, 1, saturation)],
  [0.2, tone(p, 13 + lift, 1, saturation)],
  [0.36, tone(p, 7 + lift, 1, saturation)],
  [0.6, tone(p, -5 + lift, 1, saturation)],
  [0.82, tone(p, -17 + lift, 1, saturation)],
  [0.92, tone(p, -9 + lift, 1, saturation)],
  [1, tone(p, -31 + lift, 1, saturation)],
];

const metalStops = (m: Metal): Stops => [
  [0, metal(m, 22)],
  [0.07, metal(m, 52)],
  [0.18, metal(m, 92)],
  [0.3, metal(m, 62)],
  [0.48, metal(m, 80)],
  [0.64, metal(m, 42)],
  [0.8, metal(m, 68)],
  [0.92, metal(m, 33)],
  [1, metal(m, 19)],
];

/** Chemin d'un rectangle à coins arrondis (rayons : haut-gauche, haut-droit, bas-droit, bas-gauche). */
const roundRect = (ctx: Ctx, x: number, y: number, w: number, h: number, radii: number | readonly [number, number, number, number]) => {
  const [tl, tr, br, bl] = typeof radii === 'number' ? [radii, radii, radii, radii] : radii;
  ctx.moveTo(x + tl, y);
  ctx.lineTo(x + w - tr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + tr);
  ctx.lineTo(x + w, y + h - br);
  ctx.quadraticCurveTo(x + w, y + h, x + w - br, y + h);
  ctx.lineTo(x + bl, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - bl);
  ctx.lineTo(x, y + tl);
  ctx.quadraticCurveTo(x, y, x + tl, y);
  ctx.closePath();
};

/** Reflet vertical : un long trait de lumière qui s'efface aux deux bouts (fenêtre de studio sur du verre). */
const streak = (ctx: Ctx, x: number, y0: number, y1: number, width: number, alpha: number) => {
  ctx.save();
  ctx.beginPath();
  roundRect(ctx, x - width / 2, y0, width, y1 - y0, width / 2);
  ctx.fillStyle = linear(ctx, 0, y0, 0, y1, [
    [0, 'rgba(255,255,255,0)'],
    [0.12, `rgba(255,255,255,${alpha})`],
    [0.7, `rgba(255,255,255,${alpha * 0.65})`],
    [1, 'rgba(255,255,255,0)'],
  ]);
  ctx.fill();
  ctx.restore();
};

/** Ombre propre : sombre sous le bouchon, sombre vers le bas, pour donner le volume. */
const verticalShade = (ctx: Ctx, top: number, bottom: number, topAlpha: number, bottomAlpha: number, topSpan = 0.16, bottomSpan = 0.28) => {
  ctx.fillStyle = linear(ctx, 0, top, 0, bottom, [
    [0, `rgba(20,8,4,${topAlpha})`],
    [topSpan, 'rgba(20,8,4,0)'],
    [1 - bottomSpan, 'rgba(20,8,4,0)'],
    [1, `rgba(20,8,4,${bottomAlpha})`],
  ]);
  ctx.fillRect(-60, top, 120, bottom - top);
};

const dot = (ctx: Ctx, x: number, y: number, r: number, alpha: number) => {
  ctx.beginPath();
  ctx.fillStyle = radial(ctx, x, y, 0, r, [
    [0, `rgba(255,255,255,${alpha})`],
    [1, 'rgba(255,255,255,0)'],
  ]);
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
};

/** Moletage d'un bouchon cylindrique : traits verticaux, serrés vers les bords (c'est une surface courbe). */
const knurl = (ctx: Ctx, halfWidth: number, top: number, bottom: number, ry: number) => {
  ctx.save();
  ctx.lineWidth = 0.7;
  for (let angle = -80; angle <= 80; angle += 5) {
    const radians = (angle * Math.PI) / 180;
    const x = halfWidth * Math.sin(radians);
    const end = bottom + ry * Math.cos(radians);
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x, end);
    ctx.strokeStyle = `rgba(0,0,0,${0.1 + 0.08 * Math.cos(radians)})`;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + 0.9, top);
    ctx.lineTo(x + 0.9, end);
    ctx.strokeStyle = `rgba(255,255,255,${0.1 * Math.cos(radians)})`;
    ctx.stroke();
  }
  ctx.restore();
};

/** Bouchon métallique cylindrique, vu légèrement de dessus : flanc moleté, face du dessus elliptique, joint sombre dessous. */
const metalCap = (ctx: Ctx, m: Metal, halfWidth: number, top: number, bottom: number, ry: number, knurled = true) => {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-halfWidth, top);
  ctx.lineTo(-halfWidth, bottom);
  ctx.ellipse(0, bottom, halfWidth, ry, 0, Math.PI, 0, true);
  ctx.lineTo(halfWidth, top);
  ctx.closePath();
  ctx.fillStyle = linear(ctx, -halfWidth, 0, halfWidth, 0, metalStops(m));
  ctx.fill();
  ctx.clip();
  verticalShade(ctx, top - ry, bottom + ry, 0.0, 0.34, 0.01, 0.34);
  if (knurled) knurl(ctx, halfWidth, top, bottom, ry);
  ctx.restore();

  // Face du dessus.
  ctx.beginPath();
  ctx.ellipse(0, top, halfWidth, ry, 0, 0, TAU);
  ctx.fillStyle = radial(ctx, -halfWidth * 0.25, top - ry * 0.25, 1, halfWidth * 1.05, [
    [0, metal(m, 94)],
    [0.55, metal(m, 72)],
    [1, metal(m, 46)],
  ]);
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.beginPath();
  ctx.ellipse(0, top, halfWidth - 0.5, ry - 0.5, 0, Math.PI * 1.05, Math.PI * 1.95);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.beginPath();
  ctx.ellipse(0, top, halfWidth - 5, Math.max(1, ry - 2.4), 0, 0, TAU);
  ctx.stroke();

  // Joint sombre entre le bouchon et le contenant.
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(0, bottom, halfWidth - 0.4, ry - 0.2, 0, 0.02, Math.PI - 0.02);
  ctx.stroke();
};

/** Verre épais : liseré clair sur les arêtes, lumière qui traverse en bas (caustique). */
const glassEdges = (ctx: Ctx, p: PotPalette, left: number, right: number, top: number, bottom: number) => {
  ctx.fillStyle = linear(ctx, left, 0, left + 7, 0, [
    [0, 'rgba(255,255,255,0.0)'],
    [1, 'rgba(255,255,255,0)'],
  ]);
  ctx.fillStyle = linear(ctx, 0, bottom - 10, 0, bottom, [
    [0, tone(p, 22, 0)],
    [1, tone(p, 24, 0.5)],
  ]);
  ctx.fillRect(left, bottom - 10, right - left, 10);
  ctx.fillStyle = linear(ctx, right - 9, 0, right, 0, [
    [0, 'rgba(255,255,255,0)'],
    [1, 'rgba(255,255,255,0.22)'],
  ]);
  ctx.fillRect(right - 9, top, 9, bottom - top);
};

// ---------------------------------------------------------------------------------------------------------------
// 1. Pot de crème : verre dépoli, bouchon à vis moleté
// ---------------------------------------------------------------------------------------------------------------
function drawJar(ctx: Ctx, p: PotPalette, paletteIndex: number) {
  const m = metalAt(paletteIndex);
  const halfBody = 46;
  const top = -6;
  const bottom = 30;
  const ry = 8;
  ctx.translate(0, 2);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-halfBody, top);
  ctx.lineTo(-halfBody, bottom);
  ctx.ellipse(0, bottom, halfBody, ry, 0, Math.PI, 0, true);
  ctx.lineTo(halfBody, top);
  ctx.closePath();
  ctx.fillStyle = linear(ctx, -halfBody, 0, halfBody, 0, cylinderStops(p, 4, Math.max(18, p.s - 14)));
  ctx.fill();
  ctx.clip();
  verticalShade(ctx, top - 4, bottom + ry, 0.38, 0.32, 0.2, 0.3);
  glassEdges(ctx, p, -halfBody, halfBody, top, bottom + ry);
  // Bandeau vierge (aucune marque, aucun texte) : une bande plus claire, deux filets.
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(-halfBody, 10, halfBody * 2, 10);
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  ctx.fillRect(-halfBody, 10, halfBody * 2, 0.8);
  ctx.fillRect(-halfBody, 19.4, halfBody * 2, 0.8);
  streak(ctx, -33, top + 6, bottom - 2, 6, 0.5);
  streak(ctx, -22, top + 10, bottom - 8, 1.8, 0.4);
  streak(ctx, 38, top + 8, bottom - 4, 2.4, 0.2);
  dot(ctx, -30, 2, 4.5, 0.55);
  ctx.restore();

  // Arête du bas (épaisseur du verre).
  ctx.beginPath();
  ctx.ellipse(0, bottom, halfBody - 1, ry - 1, 0, 0.1, Math.PI - 0.1);
  ctx.strokeStyle = tone(p, 26, 0.6);
  ctx.lineWidth = 1.2;
  ctx.stroke();

  metalCap(ctx, m, 48, -34, -6, 8);
  // Reflet en travers du bouchon.
  ctx.save();
  ctx.beginPath();
  ctx.rect(-48, -34, 96, 28);
  ctx.clip();
  ctx.fillStyle = linear(ctx, 0, -34, 0, -6, [
    [0, 'rgba(255,255,255,0.28)'],
    [0.35, 'rgba(255,255,255,0)'],
  ]);
  ctx.fillRect(-48, -34, 96, 28);
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------------------------
// 2. Compte-gouttes : verre teinté, collerette, poire en caoutchouc
// ---------------------------------------------------------------------------------------------------------------
function drawDropper(ctx: Ctx, p: PotPalette, paletteIndex: number) {
  const m = metalAt(paletteIndex);
  const glass = { ...p, l: Math.max(30, p.l - 16), s: Math.min(88, p.s + 10) } satisfies PotPalette;
  ctx.translate(0, 6);

  const bottle = () => {
    ctx.beginPath();
    ctx.moveTo(-30, 28);
    ctx.lineTo(-30, 2);
    ctx.bezierCurveTo(-30, -8, -20, -10, -14, -14);
    ctx.lineTo(-13, -20);
    ctx.lineTo(13, -20);
    ctx.lineTo(14, -14);
    ctx.bezierCurveTo(20, -10, 30, -8, 30, 2);
    ctx.lineTo(30, 28);
    ctx.quadraticCurveTo(30, 40, 18, 40);
    ctx.lineTo(-18, 40);
    ctx.quadraticCurveTo(-30, 40, -30, 28);
    ctx.closePath();
  };

  ctx.save();
  bottle();
  ctx.fillStyle = linear(ctx, -30, 0, 30, 0, cylinderStops(glass, 0));
  ctx.fill();
  ctx.clip();
  verticalShade(ctx, -20, 40, 0.34, 0.3, 0.2, 0.3);
  // Le liquide, plus clair, laisse passer la lumière : une lueur chaude dans le verre.
  ctx.fillStyle = linear(ctx, -30, 0, 30, 0, [
    [0, tone(glass, 12, 0)],
    [0.3, tone(glass, 30, 0.42)],
    [0.7, tone(glass, 22, 0.3)],
    [1, tone(glass, 8, 0)],
  ]);
  ctx.fillRect(-30, -2, 60, 44);
  ctx.fillStyle = 'rgba(255,255,255,0.3)';
  ctx.fillRect(-30, -2.6, 60, 1.2);
  // Pipette en verre, vue au travers.
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(-4, -20, 8, 52);
  ctx.fillStyle = 'rgba(255,255,255,0.34)';
  ctx.fillRect(-4, -20, 1.4, 52);
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  ctx.fillRect(2.6, -20, 1.4, 52);
  // Fond de verre épais.
  ctx.fillStyle = linear(ctx, 0, 28, 0, 40, [
    [0, tone(glass, 30, 0)],
    [1, tone(glass, 34, 0.5)],
  ]);
  ctx.fillRect(-30, 28, 60, 12);
  ctx.fillStyle = linear(ctx, 20, 0, 30, 0, [
    [0, 'rgba(255,255,255,0)'],
    [1, 'rgba(255,255,255,0.24)'],
  ]);
  ctx.fillRect(20, -10, 10, 50);
  streak(ctx, -21, -6, 32, 6, 0.6);
  streak(ctx, -12, 0, 26, 1.6, 0.4);
  dot(ctx, -20, 0, 5, 0.55);
  ctx.restore();

  // Collerette argentée.
  metalCap(ctx, m, 15, -30, -20, 3.2, false);
  ctx.save();
  ctx.beginPath();
  ctx.rect(-15, -30, 30, 10);
  ctx.clip();
  for (const y of [-27.5, -24.5]) {
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.fillRect(-15, y, 30, 0.8);
  }
  ctx.restore();

  // Poire en caoutchouc : noire, légèrement brillante.
  const rubber = { h: p.h, s: 14, l: 17 } satisfies PotPalette;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-9, -30);
  ctx.bezierCurveTo(-13, -38, -9, -48, -5, -56);
  ctx.bezierCurveTo(-3, -60, 3, -60, 5, -56);
  ctx.bezierCurveTo(9, -48, 13, -38, 9, -30);
  ctx.closePath();
  ctx.fillStyle = linear(ctx, -12, 0, 12, 0, [
    [0, tone(rubber, -8)],
    [0.28, tone(rubber, 24)],
    [0.5, tone(rubber, 10)],
    [0.85, tone(rubber, -4)],
    [1, tone(rubber, -10)],
  ]);
  ctx.fill();
  ctx.clip();
  verticalShade(ctx, -60, -30, 0.18, 0.4, 0.2, 0.4);
  streak(ctx, -5, -54, -34, 3.2, 0.5);
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------------------------
// 3. Bouteille : verre teinté, épaule arrondie, étiquette vierge, bouchon métal
// ---------------------------------------------------------------------------------------------------------------
function drawBottle(ctx: Ctx, p: PotPalette, paletteIndex: number) {
  const m = metalAt(paletteIndex + 1);
  const glass = { ...p, l: Math.max(32, p.l - 12), s: Math.min(86, p.s + 6) } satisfies PotPalette;
  ctx.translate(0, 4);

  const shape = () => {
    ctx.beginPath();
    ctx.moveTo(-24, 48);
    ctx.lineTo(-24, 0);
    ctx.bezierCurveTo(-24, -12, -11, -14, -10, -26);
    ctx.lineTo(-10, -34);
    ctx.lineTo(10, -34);
    ctx.lineTo(10, -26);
    ctx.bezierCurveTo(11, -14, 24, -12, 24, 0);
    ctx.lineTo(24, 48);
    ctx.quadraticCurveTo(24, 56, 16, 56);
    ctx.lineTo(-16, 56);
    ctx.quadraticCurveTo(-24, 56, -24, 48);
    ctx.closePath();
  };

  ctx.save();
  shape();
  ctx.fillStyle = linear(ctx, -24, 0, 24, 0, cylinderStops(glass, 0));
  ctx.fill();
  ctx.clip();
  verticalShade(ctx, -34, 56, 0.3, 0.3, 0.14, 0.28);
  // Liquide : lueur plus claire qui traverse jusqu'à l'épaule.
  ctx.fillStyle = linear(ctx, -24, 0, 24, 0, [
    [0, tone(glass, 12, 0)],
    [0.3, tone(glass, 28, 0.4)],
    [0.7, tone(glass, 20, 0.28)],
    [1, tone(glass, 8, 0)],
  ]);
  ctx.fillRect(-24, -18, 48, 76);
  ctx.fillStyle = 'rgba(255,255,255,0.3)';
  ctx.fillRect(-24, -18.6, 48, 1.2);

  // Étiquette vierge : papier crème qui épouse le cylindre.
  ctx.fillStyle = linear(ctx, -24, 0, 24, 0, [
    [0, 'hsl(38 22% 62%)'],
    [0.2, 'hsl(40 40% 96%)'],
    [0.55, 'hsl(40 30% 88%)'],
    [0.9, 'hsl(38 22% 66%)'],
    [1, 'hsl(36 20% 52%)'],
  ]);
  ctx.fillRect(-24, 12, 48, 28);
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.fillRect(-24, 12, 48, 0.8);
  ctx.fillRect(-24, 39.2, 48, 0.8);
  ctx.fillStyle = tone(p, 0, 0.55);
  ctx.fillRect(-24, 17, 48, 1.8);
  ctx.fillRect(-24, 33, 48, 1.8);
  ctx.fillStyle = linear(ctx, 0, 12, 0, 40, [
    [0, 'rgba(0,0,0,0.12)'],
    [0.3, 'rgba(0,0,0,0)'],
  ]);
  ctx.fillRect(-24, 12, 48, 28);

  glassEdges(ctx, glass, -24, 24, -34, 56);
  streak(ctx, -16, -24, 8, 4.6, 0.6);
  streak(ctx, -16, 42, 54, 4.6, 0.45);
  streak(ctx, -9, -10, 8, 1.4, 0.4);
  streak(ctx, 19, -6, 50, 2.2, 0.2);
  dot(ctx, -15, -10, 5, 0.6);
  ctx.restore();

  // Bague du col puis bouchon métallique.
  ctx.save();
  ctx.beginPath();
  roundRect(ctx, -11.5, -37, 23, 4, 1.2);
  ctx.fillStyle = linear(ctx, -11.5, 0, 11.5, 0, metalStops(m));
  ctx.fill();
  ctx.restore();
  metalCap(ctx, m, 13, -52, -37, 3.6, true);
}


// ---------------------------------------------------------------------------------------------------------------
// 3 bis. Tube souple, spray et flacon à pompe : plastique satiné, dessinés à la main pour le repli sans 3D
// (les modèles 3D tube / spray / pump les remplacent dès qu'ils sont chargés)
// ---------------------------------------------------------------------------------------------------------------

/** Plastique satiné : bord sombre, bande claire à gauche, lumière rebondie à droite, ombre sous l'épaule et au pied. */
const plasticBody = (ctx: Ctx, p: PotPalette, left: number, right: number, top: number, bottom: number) => {
  ctx.fillStyle = linear(ctx, left, 0, right, 0, cylinderStops(p, 4, Math.min(70, p.s)));
  ctx.fill();
  ctx.clip();
  verticalShade(ctx, top, bottom, 0.28, 0.3, 0.14, 0.28);
  streak(ctx, left + (right - left) * 0.2, top + 8, bottom - 6, 5, 0.42);
  streak(ctx, left + (right - left) * 0.34, top + 12, bottom - 14, 1.6, 0.3);
  streak(ctx, right - 5, top + 8, bottom - 6, 2.2, 0.16);
};

function drawTube(ctx: Ctx, p: PotPalette, paletteIndex: number) {
  const m = metalAt(paletteIndex);
  ctx.translate(0, 4);
  ctx.save();
  ctx.beginPath();
  // Épaule arrondie vers le goulot, corps droit, pied aplati et serti.
  ctx.moveTo(-9, -38);
  ctx.bezierCurveTo(-9, -28, -24, -30, -24, -16);
  ctx.lineTo(-24, 40);
  ctx.lineTo(-20, 52);
  ctx.lineTo(20, 52);
  ctx.lineTo(24, 40);
  ctx.lineTo(24, -16);
  ctx.bezierCurveTo(24, -30, 9, -28, 9, -38);
  ctx.closePath();
  plasticBody(ctx, p, -24, 24, -38, 52);
  // Bandeau vierge (aucune marque) et sertissage plat du pied : des stries fines.
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(-24, 2, 48, 14);
  ctx.fillStyle = 'rgba(0,0,0,0.14)';
  ctx.fillRect(-24, 2, 48, 0.8);
  ctx.fillRect(-24, 15.2, 48, 0.8);
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  for (let y = 41; y <= 51; y += 2.5) ctx.fillRect(-24, y, 48, 0.9);
  // Pied serti : le métal pincé du bas se fond dans le plastique (ombre qui descend), et un reflet doux glisse sur l'épaule.
  ctx.fillStyle = linear(ctx, 0, 38, 0, 52, [
    [0, 'rgba(0,0,0,0)'],
    [1, 'rgba(0,0,0,0.22)'],
  ]);
  ctx.fillRect(-24, 38, 48, 14);
  ctx.fillStyle = radial(ctx, -10, -22, 1, 20, [
    [0, 'rgba(255,255,255,0.4)'],
    [1, 'rgba(255,255,255,0)'],
  ]);
  ctx.fillRect(-24, -34, 48, 24);
  ctx.restore();
  // Bouchon métallique, large et bas.
  metalCap(ctx, m, 12, -52, -37, 3.4, true);
}

function drawSpray(ctx: Ctx, p: PotPalette, paletteIndex: number) {
  const m = metalAt(paletteIndex + 2);
  const ivory = { h: 38, s: 36, l: 82 } satisfies PotPalette;
  ctx.translate(0, 6);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-22, 50);
  ctx.lineTo(-22, -4);
  ctx.bezierCurveTo(-22, -14, -9, -14, -9, -22);
  ctx.lineTo(9, -22);
  ctx.bezierCurveTo(9, -14, 22, -14, 22, -4);
  ctx.lineTo(22, 50);
  ctx.quadraticCurveTo(22, 58, 14, 58);
  ctx.lineTo(-14, 58);
  ctx.quadraticCurveTo(-22, 58, -22, 50);
  ctx.closePath();
  plasticBody(ctx, p, -22, 22, -22, 58);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(-22, 14, 44, 22);
  ctx.fillStyle = 'rgba(0,0,0,0.14)';
  ctx.fillRect(-22, 14, 44, 0.8);
  ctx.fillRect(-22, 35.2, 44, 0.8);
  ctx.restore();
  // Collerette métallique, puis tête de pulvérisation ivoire avec sa buse sur le côté.
  metalCap(ctx, m, 11, -30, -23, 2.8, false);
  ctx.save();
  ctx.beginPath();
  roundRect(ctx, -9, -50, 18, 20, 4);
  ctx.fillStyle = linear(ctx, -9, 0, 9, 0, cylinderStops(ivory, 0, 30));
  ctx.fill();
  ctx.clip();
  verticalShade(ctx, -50, -30, 0.1, 0.3, 0.2, 0.4);
  streak(ctx, -4.5, -47, -33, 2.6, 0.55);
  ctx.restore();
  ctx.beginPath();
  roundRect(ctx, 6, -46, 12, 7, 2.5);
  ctx.fillStyle = linear(ctx, 0, -46, 0, -39, [[0, tone(ivory, 8)], [1, tone(ivory, -14)]]);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(17, -42.5, 1.7, 0, TAU);
  ctx.fillStyle = 'rgb(64,36,26)';
  ctx.fill();
}

function drawPump(ctx: Ctx, p: PotPalette, paletteIndex: number) {
  const m = metalAt(paletteIndex + 1);
  const ivory = { h: 38, s: 30, l: 86 } satisfies PotPalette;
  ctx.translate(-2, 8);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-27, 48);
  ctx.lineTo(-27, 0);
  ctx.bezierCurveTo(-27, -10, -10, -10, -10, -18);
  ctx.lineTo(10, -18);
  ctx.bezierCurveTo(10, -10, 27, -10, 27, 0);
  ctx.lineTo(27, 48);
  ctx.quadraticCurveTo(27, 56, 19, 56);
  ctx.lineTo(-19, 56);
  ctx.quadraticCurveTo(-27, 56, -27, 48);
  ctx.closePath();
  plasticBody(ctx, p, -27, 27, -18, 56);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(-27, 12, 54, 26);
  ctx.fillStyle = 'rgba(0,0,0,0.14)';
  ctx.fillRect(-27, 12, 54, 0.8);
  ctx.fillRect(-27, 37.2, 54, 0.8);
  ctx.restore();
  metalCap(ctx, m, 12, -26, -19, 2.8, false);
  // Tige, puis tête de pompe à long bec dirigé vers la droite.
  ctx.save();
  ctx.beginPath();
  roundRect(ctx, -4, -44, 8, 20, 2);
  ctx.fillStyle = linear(ctx, -4, 0, 4, 0, cylinderStops(ivory, -2, 24));
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  roundRect(ctx, -12, -52, 34, 10, [5, 5, 3, 3]);
  ctx.fillStyle = linear(ctx, 0, -52, 0, -42, [[0, tone(ivory, 8)], [0.5, tone(ivory, 0)], [1, tone(ivory, -18)]]);
  ctx.fill();
  ctx.clip();
  streak(ctx, 4, -51, -44, 2, 0.4);
  ctx.restore();
  ctx.beginPath();
  ctx.arc(21, -45, 1.8, 0, TAU);
  ctx.fillStyle = 'rgb(64,36,26)';
  ctx.fill();
}


// ---------------------------------------------------------------------------------------------------------------
// 4. Le POT PIÈGE : un bocal de verre fumé, plein de bêtes, fermé par un couvercle noir, étiquette rouge « interdit »
// ---------------------------------------------------------------------------------------------------------------

/** Couleurs du verre fumé du bocal piège (aucune couleur de catégorie : le piège ne doit jamais ressembler à un produit). */
export const TRAP_GLASS: PotPalette = { h: 78, s: 26, l: 24 };

/** Les bêtes tiennent dans le bocal : pré-dessinées une fois (une image par espèce et variante). */
function bugSprites(makeCanvas: ((width: number, height: number) => HTMLCanvasElement | OffscreenCanvas) | undefined): Map<string, BugSprite> {
  const sprites = new Map<string, BugSprite>();
  if (!makeCanvas) return sprites;
  for (const species of BUG_SPECIES) for (let variant = 0; variant < BUG_VARIANTS; variant += 1) sprites.set(`${species}-${variant}`, createBugSprite(species, variant, 2.4, makeCanvas));
  return sprites;
}

function trapBody(ctx: Ctx): void {
  ctx.beginPath();
  ctx.moveTo(-27, -34);
  ctx.lineTo(-27, -27);
  ctx.bezierCurveTo(-27, -19, -40, -19, -40, -8);
  ctx.lineTo(-40, 44);
  ctx.quadraticCurveTo(-40, 54, -30, 54);
  ctx.lineTo(30, 54);
  ctx.quadraticCurveTo(40, 54, 40, 44);
  ctx.lineTo(40, -8);
  ctx.bezierCurveTo(40, -19, 27, -19, 27, -27);
  ctx.lineTo(27, -34);
  ctx.closePath();
}

function drawTrap(ctx: Ctx, makeCanvas?: (width: number, height: number) => HTMLCanvasElement | OffscreenCanvas): void {
  const glass = TRAP_GLASS;
  const dark: Metal = { h: 215, s: 8 };

  ctx.save();
  trapBody(ctx);
  // Fond du bocal : verre fumé, plus sombre sur les bords.
  ctx.fillStyle = linear(ctx, -40, 0, 40, 0, cylinderStops(glass, -4, glass.s));
  ctx.fill();
  ctx.clip();
  ctx.fillStyle = 'rgba(8,10,4,0.3)';
  ctx.fillRect(-45, -36, 90, 94);

  // Les bêtes, entassées dans les deux tiers du bas, vues à travers le verre.
  if (makeCanvas) {
    const sprites = bugSprites(makeCanvas);
    drawBugPile(ctx, { left: -34, top: -14, right: 34, bottom: 48 }, 52, 7, sprites, (species) => (species === 'pou' ? 10 : species === 'cafard' ? 21 : 16));
  } else {
    ctx.fillStyle = 'rgba(40,24,10,0.9)';
    for (let index = 0; index < 30; index += 1) {
      ctx.beginPath();
      ctx.ellipse(-30 + ((index * 37) % 60), -6 + ((index * 53) % 52), 4, 6, index, 0, TAU);
      ctx.fill();
    }
  }
  // Teinte du verre par-dessus les bêtes : elles « vivent » derrière la paroi.
  ctx.fillStyle = linear(ctx, -40, 0, 40, 0, [
    [0, 'rgba(10,14,6,0.62)'],
    [0.14, 'rgba(18,24,10,0.1)'],
    [0.7, 'rgba(18,24,10,0.04)'],
    [1, 'rgba(6,8,3,0.66)'],
  ]);
  ctx.fillRect(-42, -36, 84, 94);
  verticalShade(ctx, -34, 54, 0.3, 0.34, 0.2, 0.26);
  glassEdges(ctx, glass, -40, 40, -26, 54);
  streak(ctx, -31, -12, 44, 5.6, 0.5);
  streak(ctx, -22, -8, 30, 1.8, 0.34);
  streak(ctx, 33, -6, 40, 2.4, 0.18);
  dot(ctx, -30, -4, 5, 0.5);

  // Étiquette rouge « interdit » : un rond blanc, une punaise noire, la barre oblique des interdictions.
  const labelTop = 10;
  const labelHeight = 24;
  ctx.fillStyle = linear(ctx, -40, 0, 40, 0, [
    [0, 'hsl(4 66% 22%)'],
    [0.22, 'hsl(4 76% 50%)'],
    [0.55, 'hsl(4 72% 42%)'],
    [0.9, 'hsl(4 66% 26%)'],
    [1, 'hsl(4 60% 16%)'],
  ]);
  ctx.fillRect(-40, labelTop, 80, labelHeight);
  ctx.fillStyle = 'rgba(255,240,220,0.9)';
  ctx.fillRect(-40, labelTop + 2.5, 80, 1.6);
  ctx.fillRect(-40, labelTop + labelHeight - 4.1, 80, 1.6);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(-40, labelTop, 80, 0.8);
  ctx.fillRect(-40, labelTop + labelHeight - 0.8, 80, 0.8);
  ctx.beginPath();
  ctx.arc(0, labelTop + labelHeight / 2, 10, 0, TAU);
  ctx.fillStyle = 'hsl(40 40% 95%)';
  ctx.fill();
  ctx.save();
  ctx.translate(0, labelTop + labelHeight / 2);
  ctx.scale(0.44, 0.44);
  ctx.globalAlpha = 0.95;
  drawBugBody(ctx, 'punaise', 1);
  ctx.restore();
  ctx.beginPath();
  ctx.arc(0, labelTop + labelHeight / 2, 9.2, 0, TAU);
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = 'hsl(4 78% 44%)';
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-6.5, labelTop + labelHeight / 2 + 6.5);
  ctx.lineTo(6.5, labelTop + labelHeight / 2 - 6.5);
  ctx.stroke();
  ctx.restore();

  // Arête du bas (épaisseur du verre).
  ctx.beginPath();
  ctx.ellipse(0, 50, 36, 6, 0, 0.12, Math.PI - 0.12);
  ctx.strokeStyle = tone(glass, 30, 0.55);
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Épaule du bocal : un reflet qui suit la courbe.
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-26, -26);
  ctx.bezierCurveTo(-26, -19, -38, -19, -38, -8);
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(255,255,255,0.3)';
  ctx.stroke();
  ctx.restore();

  // Couvercle noir, moleté, avec une bague rouge : métal sombre.
  metalCap(ctx, dark, 30, -52, -33, 5.4, true);
  ctx.save();
  ctx.beginPath();
  ctx.rect(-30, -52, 60, 25);
  ctx.clip();
  ctx.fillStyle = 'rgba(8,6,6,0.6)';
  ctx.fillRect(-30, -58, 60, 36);
  ctx.fillStyle = linear(ctx, -30, 0, 30, 0, [
    [0, 'rgba(0,0,0,0.3)'],
    [0.2, 'rgba(255,255,255,0.16)'],
    [0.5, 'rgba(255,255,255,0)'],
    [1, 'rgba(0,0,0,0.4)'],
  ]);
  ctx.fillRect(-30, -58, 60, 36);
  // Taches de rouille orangée.
  ctx.fillStyle = 'rgba(176,84,28,0.5)';
  for (const [x, y, r] of [[-18, -40, 1.8], [-8, -36, 1.2], [12, -44, 2], [21, -38, 1.4], [3, -47, 1]] as const) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
  ctx.beginPath();
  ctx.ellipse(0, -33, 29.6, 5.2, 0, 0.04, Math.PI - 0.04);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'hsl(4 74% 42%)';
  ctx.stroke();
}

/** Dessine un pot dans la boîte de dessin (centrée sur l'origine). `makeCanvas` : sert au bocal piège, qui pré-dessine ses bêtes. */
export function drawPotShape(ctx: Ctx, kind: PotKind, palette: PotPalette, paletteIndex: number, makeCanvas?: (width: number, height: number) => HTMLCanvasElement | OffscreenCanvas): void {
  ctx.save();
  switch (kind) {
    // Repli sans 3D : les pots Velvet et Fluffy Kinks (120 g) reprennent le dessin du pot de crème, SLIK celui du flacon.
    case 'jar':
    case 'velvet':
    case 'fluffy':
      drawJar(ctx, palette, paletteIndex);
      break;
    case 'dropper':
      drawDropper(ctx, palette, paletteIndex);
      break;
    case 'bottle':
    case 'slik':
      drawBottle(ctx, palette, paletteIndex);
      break;
    case 'tube':
      drawTube(ctx, palette, paletteIndex);
      break;
    case 'spray':
      drawSpray(ctx, palette, paletteIndex);
      break;
    case 'pump':
      drawPump(ctx, palette, paletteIndex);
      break;
    case 'trap':
      drawTrap(ctx, makeCanvas);
      break;
  }
  ctx.restore();
}

export interface PotSprite {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  /** Pixels de l'image par unité de dessin. */
  scale: number;
}

/** Pré-dessine un pot dans une image : chaque image est ensuite recopiée à chaque tour d'animation (peu coûteux). */
export function createPotSprite(kind: PotKind, palette: PotPalette, paletteIndex: number, scale: number, makeCanvas: (width: number, height: number) => HTMLCanvasElement | OffscreenCanvas): PotSprite {
  const canvas = makeCanvas(Math.ceil(DESIGN.width * scale), Math.ceil(DESIGN.height * scale));
  const ctx = canvas.getContext('2d') as Ctx | null;
  if (ctx) {
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.scale(scale, scale);
    drawPotShape(ctx, kind, palette, paletteIndex, makeCanvas);
  }
  return { canvas, scale };
}
