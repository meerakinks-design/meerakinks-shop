import { describe, expect, it } from 'vitest';
import { BUG_BOX, BUG_LENGTH, BUG_SPECIES, BUG_VARIANTS, createBugSprite, drawBug, drawBugBody, drawBugLimbs, drawBugPile } from '@/lib/smash/bugs';

// Faux contexte 2D (comme smash-pots) : il note les appels et les paramètres des traits de pattes.
function recorder() {
  const calls: Record<string, number> = {};
  const lineTo: Array<[number, number]> = [];
  const state: Record<string, unknown> = { canvas: { width: 100, height: 100 } };
  const ctx = new Proxy(state, {
    get(target, property: string) {
      if (property in target) return target[property];
      return (...args: unknown[]) => {
        calls[property] = (calls[property] ?? 0) + 1;
        if (property === 'lineTo') lineTo.push([args[0] as number, args[1] as number]);
        if (property === 'createLinearGradient' || property === 'createRadialGradient') return { addColorStop: () => undefined };
        return undefined;
      };
    },
    set(target, property: string, value) {
      target[property] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, calls, lineTo };
}

describe('bêtes du pot piège', () => {
  it('trois espèces (punaise, pou, cafard), chacune avec trois variantes de couleur', () => {
    expect([...BUG_SPECIES].sort()).toEqual(['cafard', 'pou', 'punaise']);
    expect(BUG_VARIANTS).toBe(3);
    expect(BUG_LENGTH.pou).toBeLessThan(BUG_LENGTH.punaise);
    expect(BUG_LENGTH.punaise).toBeLessThan(BUG_LENGTH.cafard);
  });

  for (const species of BUG_SPECIES) {
    it(`${species} : un corps dessiné avec dégradés et reflets, un contexte rendu intact, pour chaque variante`, () => {
      for (let variant = 0; variant < BUG_VARIANTS; variant += 1) {
        const { ctx, calls } = recorder();
        drawBugBody(ctx, species, variant);
        expect(calls.save).toBe(calls.restore);
        expect((calls.createRadialGradient ?? 0) + (calls.createLinearGradient ?? 0)).toBeGreaterThanOrEqual(3);
        expect(calls.fill).toBeGreaterThanOrEqual(5);
      }
    });

    it(`${species} : six pattes à deux segments et deux antennes, qui bougent avec la phase de marche`, () => {
      const first = recorder();
      drawBugLimbs(first.ctx, species, 0, 1);
      const second = recorder();
      drawBugLimbs(second.ctx, species, 1.3, 1);
      // 6 pattes × (attache, genou, pied) = 18 segments, plus 2 antennes en courbe.
      expect(first.calls.stroke).toBeGreaterThanOrEqual(8);
      expect(first.calls.quadraticCurveTo).toBe(2);
      expect(first.calls.save).toBe(first.calls.restore);
      expect(first.lineTo).not.toEqual(second.lineTo);
    });

    it(`${species} : pattes repliées au repos (reach = 0) ≠ pattes en pleine démarche (reach = 1)`, () => {
      const rest = recorder();
      drawBugLimbs(rest.ctx, species, 0.8, 0);
      const run = recorder();
      drawBugLimbs(run.ctx, species, 0.8, 1);
      expect(rest.lineTo).not.toEqual(run.lineTo);
    });
  }

  it('un sprite de corps a la taille de la boîte de dessin à l’échelle demandée', () => {
    const { ctx } = recorder();
    const sizes: Array<[number, number]> = [];
    const sprite = createBugSprite('cafard', 1, 3, (width, height) => {
      sizes.push([width, height]);
      return { width, height, getContext: () => ctx } as unknown as HTMLCanvasElement;
    });
    expect(sizes).toEqual([[Math.ceil(BUG_BOX.width * 3), Math.ceil(BUG_BOX.height * 3)]]);
    expect(sprite.scale).toBe(3);
  });

  it('une bête entière : ombre au sol seulement quand elle marche, taille réglée par `size`, opacité bornée', () => {
    const sprite = { canvas: {} as HTMLCanvasElement, scale: 3 };
    const walking = recorder();
    drawBug(walking.ctx, sprite, 'punaise', { x: 10, y: 10, angle: 0.4, size: 20, phase: 1, reach: 1, shadow: true });
    const flying = recorder();
    drawBug(flying.ctx, sprite, 'punaise', { x: 10, y: 10, angle: 0.4, size: 20, phase: 1, reach: 0.8, alpha: 3 });
    expect(walking.calls.ellipse).toBe(1);
    expect(flying.calls.ellipse ?? 0).toBe(0);
    expect(walking.calls.drawImage).toBe(1);
    expect(walking.calls.save).toBe(walking.calls.restore);
    expect(flying.calls.save).toBe(flying.calls.restore);
  });

  it('un bocal se remplit de bêtes entassées, toujours les mêmes pour une même graine', () => {
    const sprites = new Map<string, { canvas: HTMLCanvasElement; scale: number }>();
    for (const species of BUG_SPECIES) for (let variant = 0; variant < BUG_VARIANTS; variant += 1) sprites.set(`${species}-${variant}`, { canvas: {} as HTMLCanvasElement, scale: 2 });
    const pile = (seed: number) => {
      const { ctx, calls } = recorder();
      drawBugPile(ctx, { left: 0, top: 0, right: 60, bottom: 60 }, 40, seed, sprites, () => 16);
      return calls;
    };
    expect(pile(7).drawImage).toBe(40);
    expect(pile(7)).toEqual(pile(7));
  });
});
