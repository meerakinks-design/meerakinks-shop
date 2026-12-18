/**
 * Calculs du zoom photo de la fiche produit (src/components/shop/ProductZoom.tsx), sans aucune dépendance au navigateur : testables seuls.
 *
 * Repère : l'image est centrée dans la fenêtre ; `x` et `y` sont le décalage (en pixels écran) de son centre par rapport au centre de la fenêtre,
 * `scale` le grossissement (1 = l'image entière tient dans la fenêtre). Le CSS applique `translate(x, y) scale(scale)` depuis le centre.
 */

export const ZOOM_MIN = 1;
export const ZOOM_MAX = 4;
/** Grossissement d'un double-toucher ou d'un double-clic. */
export const ZOOM_DOUBLE = 2.5;
/** Pas des boutons + et −. */
export const ZOOM_STEP = 1.5;

export interface ZoomView {
  scale: number;
  x: number;
  y: number;
}

export const ZOOM_REST: ZoomView = { scale: ZOOM_MIN, x: 0, y: 0 };

export const clamp = (value: number, min: number, max: number): number => (value < min ? min : value > max ? max : value);

/** Décalage maximal (en valeur absolue) sur chaque axe : l'image agrandie ne quitte jamais la fenêtre en laissant un vide d'un seul côté. */
export function panLimits(imageWidth: number, imageHeight: number, viewWidth: number, viewHeight: number, scale: number): { x: number; y: number } {
  return {
    x: Math.max(0, (imageWidth * scale - viewWidth) / 2),
    y: Math.max(0, (imageHeight * scale - viewHeight) / 2),
  };
}

export interface ZoomBox {
  imageWidth: number;
  imageHeight: number;
  viewWidth: number;
  viewHeight: number;
}

/** Ramène un état dans les limites : grossissement entre ZOOM_MIN et ZOOM_MAX, image jamais décalée au-delà de ses bords. */
export function clampView(view: ZoomView, box: ZoomBox): ZoomView {
  const scale = clamp(view.scale, ZOOM_MIN, ZOOM_MAX);
  const limits = panLimits(box.imageWidth, box.imageHeight, box.viewWidth, box.viewHeight, scale);
  // « + 0 » : évite un « -0 » quand la limite est nulle.
  return { scale, x: clamp(view.x, -limits.x, limits.x) + 0, y: clamp(view.y, -limits.y, limits.y) + 0 };
}

/**
 * Change le grossissement en gardant FIXE le point de l'image qui est sous le doigt ou le curseur.
 * `pointX` / `pointY` : position du point par rapport au CENTRE de la fenêtre (en pixels écran).
 */
export function zoomAround(view: ZoomView, nextScale: number, pointX: number, pointY: number, box: ZoomBox): ZoomView {
  const scale = clamp(nextScale, ZOOM_MIN, ZOOM_MAX);
  const ratio = scale / view.scale;
  return clampView({ scale, x: pointX - (pointX - view.x) * ratio, y: pointY - (pointY - view.y) * ratio }, box);
}

/** Index de la photo voisine, en boucle (après la dernière, retour à la première). */
export function neighbour(index: number, count: number, delta: number): number {
  return count < 1 ? 0 : (((index + delta) % count) + count) % count;
}

/** Un glissement horizontal assez long et assez franc (et seulement à l'échelle 1) passe à la photo voisine : -1 (précédente), 1 (suivante) ou 0. */
export function swipeDirection(dx: number, dy: number, scale: number): -1 | 0 | 1 {
  if (scale > ZOOM_MIN || Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return 0;
  return dx < 0 ? 1 : -1;
}
