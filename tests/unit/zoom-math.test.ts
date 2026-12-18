import { describe, expect, it } from 'vitest';
import { ZOOM_MAX, ZOOM_MIN, ZOOM_REST, clampView, neighbour, panLimits, swipeDirection, zoomAround } from '@/lib/shop/zoom-math';

// Fenêtre 400 × 800, photo affichée 400 × 500 (à l'échelle 1 elle tient entièrement).
const box = { imageWidth: 400, imageHeight: 500, viewWidth: 400, viewHeight: 800 };

describe('zoom photo : calculs', () => {
  it('à l’échelle 1, l’image ne peut pas être décalée', () => {
    expect(panLimits(400, 500, 400, 800, 1)).toEqual({ x: 0, y: 0 });
    expect(clampView({ scale: 1, x: 120, y: -90 }, box)).toEqual(ZOOM_REST);
  });

  it('le grossissement reste entre ZOOM_MIN et ZOOM_MAX', () => {
    expect(clampView({ scale: 0.2, x: 0, y: 0 }, box).scale).toBe(ZOOM_MIN);
    expect(clampView({ scale: 99, x: 0, y: 0 }, box).scale).toBe(ZOOM_MAX);
  });

  it('agrandie, l’image ne quitte jamais la fenêtre en laissant un vide : décalage plafonné à la moitié du dépassement', () => {
    // à ×2 : 800 de large pour 400 de fenêtre → ±200 ; 1000 de haut pour 800 → ±100
    expect(panLimits(400, 500, 400, 800, 2)).toEqual({ x: 200, y: 100 });
    expect(clampView({ scale: 2, x: 999, y: -999 }, box)).toEqual({ scale: 2, x: 200, y: -100 });
  });

  it('zoomer autour d’un point garde ce point fixe sous le doigt', () => {
    const start = { scale: 1, x: 0, y: 0 };
    // Point à 100 px à droite du centre, au centre en hauteur : à ×2 l'image se décale de −100 pour que ce point ne bouge pas.
    const next = zoomAround(start, 2, 100, 0, box);
    expect(next).toEqual({ scale: 2, x: -100, y: 0 });
    // Point de l'image sous le doigt avant / après : (p − t) / s
    expect((100 - start.x) / start.scale).toBe((100 - next.x) / next.scale);
  });

  it('zoomer sur le centre ne décale rien ; revenir à 1 recentre', () => {
    expect(zoomAround(ZOOM_REST, 3, 0, 0, box)).toEqual({ scale: 3, x: 0, y: 0 });
    expect(zoomAround({ scale: 3, x: 150, y: 80 }, 1, 40, 40, box)).toEqual(ZOOM_REST);
  });

  it('photos voisines en boucle', () => {
    expect(neighbour(0, 3, -1)).toBe(2);
    expect(neighbour(2, 3, 1)).toBe(0);
    expect(neighbour(1, 3, 1)).toBe(2);
    expect(neighbour(0, 0, 1)).toBe(0);
  });

  it('glisser vers le côté change de photo seulement à l’échelle 1, assez loin et assez à l’horizontale', () => {
    expect(swipeDirection(-120, 10, 1)).toBe(1);
    expect(swipeDirection(120, 10, 1)).toBe(-1);
    expect(swipeDirection(30, 0, 1)).toBe(0);
    expect(swipeDirection(120, 100, 1)).toBe(0);
    expect(swipeDirection(-200, 0, 2)).toBe(0);
  });
});
