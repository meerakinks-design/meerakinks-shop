import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ARRIVAL_SCALE, TRAVEL_SHARE, markPose, poseTransform, smoothStep, travelProgress, type MarkGeometry } from '@/lib/shop/footer-mark';

const read = (file: string) => readFileSync(path.join(__dirname, '..', '..', file), 'utf8');

// Logo de 1000 × 120 px à l'état naturel ; il part en haut à gauche (petit) et arrive centré dans un emplacement de 900 × 110 px, 1600 px plus bas.
const geometry: MarkGeometry = {
  startScale: 0.25,
  finalScale: 0.9,
  width: 1000,
  height: 120,
  from: { x: 24, y: 80 },
  to: { x: 100, y: 1680, width: 900, height: 110 },
};

describe('trajet du logo du pied de page', () => {
  it('l’avancement suit le défilement : 0 avant, 1 à la fin, proportionnel entre les deux', () => {
    expect(travelProgress(0, 1000, 3000)).toBe(0);
    expect(travelProgress(2000, 1000, 3000)).toBe(0.5);
    expect(travelProgress(5000, 1000, 3000)).toBe(1);
    expect(travelProgress(100, 500, 500)).toBe(0); // page trop courte : pas de trajet à faire avant la fin
    expect(travelProgress(600, 500, 500)).toBe(1);
  });

  it('au début, le logo est à sa place d’origine et petit ; en haut de la page rien ne bouge', () => {
    expect(markPose(0, geometry)).toEqual({ x: 24, y: 80, scale: 0.25 });
    expect(markPose(-3, geometry)).toEqual(markPose(0, geometry));
  });

  it('il descend et grandit sans jamais reculer pendant le déplacement', () => {
    let previous = markPose(0, geometry);
    for (let p = 0.05; p <= TRAVEL_SHARE; p += 0.05) {
      const pose = markPose(p, geometry);
      expect(pose.y).toBeGreaterThanOrEqual(previous.y);
      expect(pose.scale).toBeGreaterThanOrEqual(previous.scale);
      previous = pose;
    }
  });

  it('il arrive sous les textes et le mini-jeu à 90 % de sa taille, centré dans son emplacement', () => {
    const pose = markPose(TRAVEL_SHARE, geometry);
    expect(pose.scale).toBeCloseTo(geometry.finalScale * ARRIVAL_SCALE, 5);
    expect(pose.x + (geometry.width * pose.scale) / 2).toBeCloseTo(geometry.to.x + geometry.to.width / 2, 3);
    expect(pose.y + (geometry.height * pose.scale) / 2).toBeCloseTo(geometry.to.y + geometry.to.height / 2, 3);
  });

  it('puis il grossit un peu à la fin du défilement, toujours centré', () => {
    const end = markPose(1, geometry);
    expect(end.scale).toBeCloseTo(geometry.finalScale, 5);
    expect(end.scale).toBeGreaterThan(markPose(TRAVEL_SHARE, geometry).scale);
    expect(end.x + (geometry.width * end.scale) / 2).toBeCloseTo(geometry.to.x + geometry.to.width / 2, 3);
    expect(end.x).toBeGreaterThanOrEqual(geometry.to.x); // reste dans son emplacement : jamais coupé par le pied de page
    expect(end.x + geometry.width * end.scale).toBeLessThanOrEqual(geometry.to.x + geometry.to.width);
  });

  it('en remontant, il reprend exactement sa place (la pose ne dépend que de l’avancement)', () => {
    for (const p of [0.2, 0.5, 0.9]) expect(markPose(p, geometry)).toEqual(markPose(p, geometry));
    expect(markPose(0, geometry)).toEqual({ x: 24, y: 80, scale: 0.25 });
  });

  it('le lissage rattrape la cible en douceur puis s’arrête sur elle', () => {
    let value = 0;
    let steps = 0;
    while (value !== 1 && steps < 500) {
      const next = smoothStep(value, 1);
      expect(next).toBeGreaterThan(value);
      expect(next).toBeLessThanOrEqual(1);
      value = next;
      steps += 1;
    }
    expect(value).toBe(1);
    expect(steps).toBeGreaterThan(10);
  });

  it('la transformation CSS', () => {
    expect(poseTransform({ x: 10.123, y: 20, scale: 0.5 })).toBe('translate3d(10.12px, 20.00px, 0) scale(0.5000)');
  });
});

describe('pied de page : logo qui défile', () => {
  it('le composant respecte « moins d’animations » et ne bloque ni le défilement ni les clics', () => {
    const source = read('src/components/shop/FooterMark.tsx');
    expect(source).toContain('prefers-reduced-motion: reduce');
    expect(source).toContain("{ passive: true }");
    expect(source).not.toMatch(/preventDefault|overflow\s*=/);
    expect(read('src/styles/ui.css')).toMatch(/\.footer-mark \{[^}]*pointer-events: none/);
  });
});
