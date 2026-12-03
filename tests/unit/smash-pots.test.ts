import { describe, expect, it } from 'vitest';
import { ALL_KINDS, POT_KINDS, TRAP_PALETTE_INDEX } from '@/lib/smash/engine';
import { buildPalettes } from '@/lib/smash/palette';
import { DESIGN, POT_MATERIAL, TRAP_GLASS, createPotSprite, drawPotShape, type Ctx } from '@/lib/smash/pots';

// Faux contexte 2D : il note les appels. On vérifie que chaque contenant se dessine, que l'état du contexte est rendu
// intact (save/restore équilibrés) et qu'il est construit avec de vrais dégradés (volumes, reflets), pas en aplats.
function recorder() {
  const calls: Record<string, number> = {};
  const state: Record<string, unknown> = { canvas: { width: 260, height: 312 } };
  const ctx = new Proxy(state, {
    get(target, property: string) {
      if (property in target) return target[property];
      return (...args: unknown[]) => {
        calls[property] = (calls[property] ?? 0) + 1;
        if (property === 'createLinearGradient' || property === 'createRadialGradient') return { addColorStop: () => undefined };
        void args;
        return undefined;
      };
    },
    set(target, property: string, value) {
      target[property] = value;
      return true;
    },
  }) as unknown as Ctx;
  return { ctx, calls };
}

const palettes = buildPalettes(['#f4a6c0', '#f2c94c', '#b69bd6', '#b7d36b']);

describe('dessin des pots', () => {
  for (const kind of POT_KINDS) {
    it(`${kind} : se dessine avec des dégradés, des reflets et un contexte rendu intact`, () => {
      for (const [index, palette] of palettes.entries()) {
        const { ctx, calls } = recorder();
        drawPotShape(ctx, kind, palette, index);
        expect(calls.save).toBe(calls.restore);
        expect((calls.createLinearGradient ?? 0) + (calls.createRadialGradient ?? 0)).toBeGreaterThanOrEqual(10);
        expect((calls.fill ?? 0) + (calls.fillRect ?? 0)).toBeGreaterThanOrEqual(8);
        expect(calls.clip).toBeGreaterThanOrEqual(1);
      }
    });
  }

  it('neuf contenants à trancher : pot de crème, flacon élixir (compte-gouttes), flacon de brume, tube, spray, flacon à pompe, pot Velvet, pot Fluffy Kinks 120 g et flacon SLIK', () => {
    expect([...POT_KINDS].sort()).toEqual(['bottle', 'dropper', 'fluffy', 'jar', 'pump', 'slik', 'spray', 'tube', 'velvet']);
  });

  it('verre ou plastique : un matériau pour chaque contenant', () => {
    expect(POT_MATERIAL).toEqual({ jar: 'glass', dropper: 'glass', bottle: 'plastic', tube: 'plastic', spray: 'plastic', pump: 'plastic', velvet: 'glass', fluffy: 'glass', slik: 'plastic', trap: 'glass' });
  });

  it('le bocal piège se dessine lui aussi, avec ses bêtes (neuf images de corps pré-dessinées) ou sans fabrique de canvas', () => {
    expect([...ALL_KINDS].sort()).toEqual(['bottle', 'dropper', 'fluffy', 'jar', 'pump', 'slik', 'spray', 'trap', 'tube', 'velvet']);
    const bare = recorder();
    drawPotShape(bare.ctx, 'trap', TRAP_GLASS, TRAP_PALETTE_INDEX);
    expect(bare.calls.save).toBe(bare.calls.restore);
    expect((bare.calls.createLinearGradient ?? 0) + (bare.calls.createRadialGradient ?? 0)).toBeGreaterThanOrEqual(10);

    const { ctx, calls } = recorder();
    const sizes: Array<{ width: number; height: number }> = [];
    const sprite = createPotSprite('trap', TRAP_GLASS, TRAP_PALETTE_INDEX, 2.6, (width, height) => {
      sizes.push({ width, height });
      return { width, height, getContext: () => ctx } as unknown as HTMLCanvasElement;
    });
    // Un canvas pour le pot, neuf pour les corps de bêtes (3 espèces × 3 variantes).
    expect(sizes).toHaveLength(10);
    expect(sprite.scale).toBe(2.6);
    expect(calls.save).toBe(calls.restore);
    // Les bêtes entassées dans le bocal : de nombreuses recopies d'images.
    expect(calls.drawImage).toBeGreaterThanOrEqual(40);
  });

  it('une image pré-dessinée par pot, à la taille de la boîte de dessin', () => {
    const { ctx } = recorder();
    const made: Array<{ width: number; height: number }> = [];
    const sprite = createPotSprite('jar', palettes[0]!, 0, 2.6, (width, height) => {
      const canvas = { width, height, getContext: () => ctx } as unknown as HTMLCanvasElement;
      made.push({ width, height });
      return canvas;
    });
    expect(made).toEqual([{ width: Math.ceil(DESIGN.width * 2.6), height: Math.ceil(DESIGN.height * 2.6) }]);
    expect(sprite.scale).toBe(2.6);
  });
});
