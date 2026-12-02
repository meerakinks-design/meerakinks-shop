// Calcul du trajet du logo du pied de page (fonctions pures, sans navigateur : testables).
// Le logo (le logo beige de la marque, tête comprise) part de sa place en haut du pied de page, à côté des liens des réseaux, descend
// À L'ARRIÈRE-PLAN (derrière les textes et le mini-jeu) à mesure qu'on fait défiler la page, jusqu'à l'emplacement d'arrivée en bas, au centre,
// puis grossit un peu à la toute fin du défilement. Pendant la descente il s'estompe (il passe derrière les textes), puis il redevient
// bien visible à l'arrivée. En remontant, il reprend sa place : la position ne dépend que du défilement.

/** Part du trajet consacrée au déplacement ; le reste sert à grossir (« il grossit un peu à la fin du scroll »). */
export const TRAVEL_SHARE = 0.82;
/** Taille d'arrivée avant le grossissement final, en part de la taille finale (0,9 → 1). */
export const ARRIVAL_SCALE = 0.9;
/** Part de la hauteur de l'écran à partir de laquelle le logo commence à descendre (sa place d'origine entre dans l'écran). */
export const START_VIEWPORT_SHARE = 0.85;
/** Lissage du mouvement (0 < k ≤ 1) : plus petit = plus doux. Sert seulement quand Lenis ne lisse pas déjà le défilement (téléphone). */
export const SMOOTHING = 0.14;
/** Opacité du logo au milieu de sa descente, quand il passe derrière les textes (1 = pleinement visible à son départ et à son arrivée). */
export const MIN_OPACITY = 0.3;
/** Le logo ne grossit jamais au-delà de 1,3 fois sa taille de base à l'arrivée. */
export const MAX_FINAL_SCALE = 1.3;

export const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));
const lerp = (from: number, to: number, t: number): number => from + (to - from) * t;
const easeInOut = (t: number): number => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const easeOut = (t: number): number => 1 - Math.pow(1 - t, 3);

/** Avancement du trajet (0 = en haut, 1 = fin du défilement) selon la position de défilement. */
export function travelProgress(scrollY: number, startScroll: number, endScroll: number): number {
  if (endScroll - startScroll < 1) return scrollY >= endScroll ? 1 : 0;
  return clamp01((scrollY - startScroll) / (endScroll - startScroll));
}

export interface MarkGeometry {
  /** Taille du logo à sa place d'origine / à son arrivée, en part de sa taille naturelle. */
  startScale: number;
  finalScale: number;
  /** Largeur et hauteur naturelles du logo (px). */
  width: number;
  height: number;
  /** Place d'origine (coin haut gauche) et emplacement d'arrivée (boîte), en px dans le pied de page. */
  from: { x: number; y: number };
  to: { x: number; y: number; width: number; height: number };
}

export interface MarkPose {
  x: number;
  y: number;
  scale: number;
  /** 1 au départ et à l'arrivée, plus bas pendant la descente. */
  opacity: number;
}

/** Position et taille du logo pour un avancement donné : déplacement, puis grossissement final centré sur son emplacement. */
export function markPose(progress: number, g: MarkGeometry): MarkPose {
  const p = clamp01(progress);
  const arrive = g.finalScale * ARRIVAL_SCALE;
  const move = easeInOut(clamp01(p / TRAVEL_SHARE));
  const grow = easeOut(clamp01((p - TRAVEL_SHARE) / (1 - TRAVEL_SHARE)));
  const scale = p <= TRAVEL_SHARE ? lerp(g.startScale, arrive, move) : lerp(arrive, g.finalScale, grow);
  // Arrivée : centré dans son emplacement, pour la taille courante.
  const centeredX = g.to.x + (g.to.width - g.width * scale) / 2;
  const centeredY = g.to.y + (g.to.height - g.height * scale) / 2;
  // Il s'estompe à mi-chemin (derrière les textes) et redevient plein quand il arrive : 1 → MIN_OPACITY → 1.
  const opacity = p >= TRAVEL_SHARE ? 1 : 1 - (1 - MIN_OPACITY) * Math.sin(Math.PI * move);
  return { x: lerp(g.from.x, centeredX, move), y: lerp(g.from.y, centeredY, move), scale, opacity };
}

/** Un pas de lissage vers la cible ; s'arrête (renvoie la cible) quand l'écart est imperceptible. */
export function smoothStep(current: number, target: number, k: number = SMOOTHING): number {
  const next = current + (target - current) * k;
  return Math.abs(target - next) < 0.0005 ? target : next;
}

export const poseTransform = (pose: MarkPose): string => `translate3d(${pose.x.toFixed(2)}px, ${pose.y.toFixed(2)}px, 0) scale(${pose.scale.toFixed(4)})`;
export const poseOpacity = (pose: MarkPose): string => pose.opacity.toFixed(3);
