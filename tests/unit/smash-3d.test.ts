import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SmashAudio, comboRatio, planCut, planEnd, planStart, planSwish, type Voice } from '@/lib/smash/audio';
import { GlbError, computeNormals, multiply, parseGlb, transformPoint, type GlbNode } from '@/lib/smash/glb';
import { capAlbedo, facesAreInsideOut, hslToRgb, POT_MODEL_FILES, reverseWinding, signedVolume, TINT_CONFIG } from '@/lib/smash/gl3d';
import { chain, identity, pixelProjection, rotationPart, rotationY, translation } from '@/lib/smash/mat4';
import { CUT, MAX_YAW, POT_SPAN, cutCoreScale, cutFlashAlpha, cutHalfOpacity, cutHalfSpread, cutHalfYaw, easeOutBack, potPose, potYaw } from '@/lib/smash/pose';
import { SlashTrail } from '@/lib/smash/trail';
import { POT_KINDS } from '@/lib/smash/engine';

const ASSETS = path.resolve(__dirname, '../../public/assets/smash');
/** Contenants livrés en couleurs unies (sans image de texture). */
const UNTEXTURED: readonly string[] = ['tube', 'spray'];
const load = (file: string) => {
  const buffer = readFileSync(path.join(ASSETS, file));
  return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
};

describe('lecteur GLB', () => {
  it('lit les vingt fichiers livrés avec le jeu (entier + découpé pour chacun des neuf contenants, puis pour le bocal piège)', () => {
    const files = readdirSync(ASSETS).filter((file) => file.endsWith('.glb'));
    expect(files.sort()).toEqual([
      'bottle-cut.glb', 'bottle.glb', 'dropper-cut.glb', 'dropper.glb', 'fluffy-cut.glb', 'fluffy.glb', 'jar-cut.glb', 'jar.glb',
      'pump-cut.glb', 'pump.glb', 'slik-cut.glb', 'slik.glb', 'spray-cut.glb', 'spray.glb', 'trap-cut.glb', 'trap.glb',
      'tube-cut.glb', 'tube.glb', 'velvet-cut.glb', 'velvet.glb',
    ]);
    for (const kind of POT_KINDS) {
      const base = POT_MODEL_FILES[kind];
      const whole = parseGlb(load(`${base}.glb`));
      const cut = parseGlb(load(`${base}-cut.glb`));
      expect(whole.nodes.length).toBeGreaterThan(0);
      // Les contenants sont « Y vers le haut » : leur hauteur est la référence du jeu (le pot mesure `size` pixels de haut).
      const size = whole.bounds.max.map((value, index) => value - (whole.bounds.min[index] as number));
      expect(size[1] as number).toBeGreaterThan((size[0] as number) * 0.5);
      // Une découpe = au moins deux moitiés + le disque de crème.
      expect(cut.nodes.some((node) => node.name.endsWith('cream_core'))).toBe(true);
      expect(cut.nodes.filter((node) => !node.name.endsWith('cream_core')).length).toBeGreaterThanOrEqual(2);
    }
  });

  it('les moitiés recollent à la forme entière : même hauteur, même profondeur, coupées au plan x = 0 (à la couture près)', () => {
    for (const kind of POT_KINDS) {
      const whole = parseGlb(load(`${POT_MODEL_FILES[kind]}.glb`));
      const cut = parseGlb(load(`${POT_MODEL_FILES[kind]}-cut.glb`));
      const halves = cut.nodes.filter((node) => !node.name.endsWith('cream_core'));
      const xs = halves.map((node) => {
        let min = Infinity;
        let max = -Infinity;
        for (const primitive of node.primitives) {
          for (let vertex = 0; vertex < primitive.positions.length; vertex += 3) {
            const [x] = transformPoint(node.matrix, primitive.positions[vertex] as number, primitive.positions[vertex + 1] as number, primitive.positions[vertex + 2] as number);
            min = Math.min(min, x);
            max = Math.max(max, x);
          }
        }
        return [min, max] as const;
      });
      // Largeur : les trois premiers modèles sont coupés net ; les trois derniers (tube, spray, pompe) se chevauchent d'une « couture » que
      // le chargeur (`seam`, gl3d.ts) remet à la bonne place en écartant chaque moitié. Elle reste petite et symétrique, jamais une moitié manquante.
      const seam = (whole.bounds.max[0] as number) - (cut.bounds.max[0] as number);
      expect(seam).toBeGreaterThanOrEqual(-1e-3);
      expect(seam).toBeLessThan((whole.bounds.max[0] as number) * 0.25);
      expect(cut.bounds.min[0] as number).toBeCloseTo(-(cut.bounds.max[0] as number), 2);
      // Une moitié reste du côté x ≥ 0, l'autre du côté x ≤ 0 (à la couture et au pas de quantification près).
      expect(xs.some(([min]) => min >= -seam - 1e-3)).toBe(true);
      expect(xs.some(([, max]) => max <= seam + 1e-3)).toBe(true);
      for (const axis of [1, 2]) {
        expect(cut.bounds.max[axis] as number).toBeCloseTo(whole.bounds.max[axis] as number, 2);
        expect(cut.bounds.min[axis] as number).toBeCloseTo(whole.bounds.min[axis] as number, 2);
      }
    }
  });

  it('les produits sont texturés (une seule texture de couleur en JPEG) ou, pour tube et spray, en couleurs unies par matériau ; UV et normales présents', () => {
    for (const kind of POT_KINDS) {
      for (const file of [`${POT_MODEL_FILES[kind]}.glb`, `${POT_MODEL_FILES[kind]}-cut.glb`]) {
        const model = parseGlb(load(file));
        const textured = model.nodes.filter((node) => !node.name.endsWith('cream_core'));
        if (UNTEXTURED.includes(kind)) {
          // Modèles « couleurs unies » : aucune image, chaque matériau porte sa couleur de base.
          expect(model.images).toHaveLength(0);
          for (const node of textured) {
            for (const primitive of node.primitives) expect(model.materials[primitive.material]?.baseColorImage ?? null).toBeNull();
          }
        } else {
          expect(model.images).toHaveLength(1);
          expect(model.images[0]?.mimeType).toBe('image/jpeg');
          expect(model.images[0]?.bytes.length).toBeLessThan(120_000);
          for (const node of textured) {
            for (const primitive of node.primitives) {
              expect(primitive.uvs).not.toBeNull();
              expect(model.materials[primitive.material]?.baseColorImage).toBe(0);
            }
          }
        }
        for (const node of textured) {
          for (const primitive of node.primitives) {
            // Les normales quantifiées (entiers 8 bits) restent quasi unitaires.
            for (let i = 0; i < Math.min(primitive.normals.length, 300); i += 3) {
              expect(Math.hypot(primitive.normals[i] as number, primitive.normals[i + 1] as number, primitive.normals[i + 2] as number)).toBeCloseTo(1, 1);
            }
          }
        }
      }
    }
  });

  it('les modèles des produits sont allégés : moins de 2,3 Mo en tout pour les neuf contenants, moins de 6 000 triangles par pot', () => {
    const glbs = readdirSync(ASSETS).filter((file) => file.endsWith('.glb') && !file.startsWith('trap'));
    // Chargés en tâche de fond au premier « Jouer » seulement ; le jeu reste jouable avec les dessins 2D en attendant. Budget : 780 Ko pour les trois
    // premiers, 730 Ko pour tube, spray et pompe (la pompe pèse 420 Ko à elle seule : premier candidat à un allègement), 680 Ko pour Velvet,
    // Fluffy Kinks (120 g) et SLIK (partis de modèles de 2,5 à 11 Mo chacun).
    expect(glbs.reduce((sum, file) => sum + readFileSync(path.join(ASSETS, file)).length, 0)).toBeLessThan(2_300_000);
    for (const kind of POT_KINDS) {
      const whole = parseGlb(load(`${POT_MODEL_FILES[kind]}.glb`));
      const triangles = whole.nodes.reduce((sum, node) => sum + node.primitives.reduce((count, primitive) => count + primitive.indices.length / 3, 0), 0);
      expect(triangles).toBeLessThan(6000);
    }
  });

  it('le bocal piège : entier + découpé, mêmes proportions, coupé au plan x = 0, face de coupe rangée avec sa moitié', () => {
    expect(POT_MODEL_FILES.trap).toBe('trap');
    const whole = parseGlb(load('trap.glb'));
    const cut = parseGlb(load('trap-cut.glb'));
    const size = whole.bounds.max.map((value, index) => value - (whole.bounds.min[index] as number));
    expect(size[1] as number).toBeGreaterThan((size[0] as number) * 0.5);
    for (const axis of [0, 1, 2]) {
      expect(cut.bounds.max[axis] as number).toBeCloseTo(whole.bounds.max[axis] as number, 2);
      expect(cut.bounds.min[axis] as number).toBeCloseTo(whole.bounds.min[axis] as number, 2);
    }
    // Le disque porte un nom qui finit par « cream_core » (convention du chargeur) ; le reste, ce sont les moitiés.
    expect(cut.nodes.filter((node) => node.name.endsWith('cream_core'))).toHaveLength(1);
    const halves = cut.nodes.filter((node) => !node.name.endsWith('cream_core'));
    expect(halves.length).toBeGreaterThanOrEqual(2);
    // Chaque nœud d'une moitié « pos » est du côté x ≥ 0, chaque nœud « neg » du côté x ≤ 0 — y compris les faces de coupe, décalées d'un rien.
    for (const node of halves) {
      let min = Infinity;
      let max = -Infinity;
      for (const primitive of node.primitives) for (let vertex = 0; vertex < primitive.positions.length; vertex += 3) {
        const [x] = transformPoint(node.matrix, primitive.positions[vertex] as number, primitive.positions[vertex + 1] as number, primitive.positions[vertex + 2] as number);
        min = Math.min(min, x);
        max = Math.max(max, x);
      }
      const centre = (min + max) / 2;
      if (node.name.includes('_pos_')) expect(centre).toBeGreaterThanOrEqual(0);
      else expect(centre).toBeLessThan(0);
    }
  });

  it('le bocal piège : verre fumé texturé en JPEG, intérieur « Bug interior » (jamais teinté comme de la crème), léger', () => {
    const whole = parseGlb(load('trap.glb'));
    const cut = parseGlb(load('trap-cut.glb'));
    expect(whole.images).toHaveLength(1);
    expect(cut.images).toHaveLength(2);
    for (const image of [...whole.images, ...cut.images]) {
      expect(image.mimeType).toBe('image/jpeg');
      expect(image.bytes.length).toBeLessThan(80_000);
    }
    expect(cut.materials.map((material) => material.name)).toContain('Bug interior');
    expect(cut.materials.some((material) => material.name === 'Cream interior')).toBe(false);
    expect(TINT_CONFIG.trap).toEqual({ materials: [], amount: 0 });
    const triangles = whole.nodes.reduce((sum, node) => sum + node.primitives.reduce((count, primitive) => count + primitive.indices.length / 3, 0), 0);
    expect(triangles).toBeLessThan(6000);
    const weight = ['trap.glb', 'trap-cut.glb'].reduce((sum, file) => sum + readFileSync(path.join(ASSETS, file)).length, 0);
    expect(weight).toBeLessThan(250_000);
  });

  it('accepte KHR_mesh_quantization (le nœud porte l’échelle) mais refuse toute autre extension requise', () => {
    const wrap = (json: object) => {
      const text = new TextEncoder().encode(JSON.stringify(json));
      const padded = new Uint8Array(Math.ceil(text.length / 4) * 4).fill(0x20);
      padded.set(text);
      const out = new Uint8Array(12 + 8 + padded.length);
      const view = new DataView(out.buffer);
      view.setUint32(0, 0x46546c67, true);
      view.setUint32(4, 2, true);
      view.setUint32(8, out.length, true);
      view.setUint32(12, padded.length, true);
      view.setUint32(16, 0x4e4f534a, true);
      out.set(padded, 20);
      return out.buffer as ArrayBuffer;
    };
    expect(() => parseGlb(wrap({ asset: { version: '2.0' }, extensionsRequired: ['EXT_meshopt_compression'] }))).toThrow(GlbError);
    // Sans maillage, l'extension acceptée ne suffit pas à lire : l'erreur est « GLB sans maillage », pas « extension ».
    expect(() => parseGlb(wrap({ asset: { version: '2.0' }, extensionsRequired: ['KHR_mesh_quantization'] }))).toThrow(/sans maillage/);
  });

  it('refuse un fichier qui n’est pas un GLB', () => {
    expect(() => parseGlb(new ArrayBuffer(8))).toThrow(GlbError);
    expect(() => parseGlb(new TextEncoder().encode('ceci n’est pas un glb du tout !!').buffer as ArrayBuffer)).toThrow(GlbError);
  });

  it('calcule des normales unitaires quand le fichier n’en a pas', () => {
    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    const normals = computeNormals(positions, [0, 1, 2]);
    expect(Array.from(normals)).toEqual([0, 0, 1, 0, 0, 1, 0, 0, 1]);
  });
});

describe('matrices', () => {
  it('compose de gauche à droite et laisse l’identité neutre', () => {
    const moved = chain(translation(10, 0, 0), rotationY(0));
    expect(moved[12]).toBe(10);
    expect(Array.from(multiply(identity(), moved))).toEqual(Array.from(moved));
  });

  it('la projection fait coïncider le monde (Y vers le haut) avec les pixels du canvas', () => {
    const projection = pixelProjection(400, 200, 1000);
    const toClip = (x: number, y: number) => [(projection[0] as number) * x + (projection[12] as number), (projection[5] as number) * y + (projection[13] as number)];
    expect(toClip(0, 0)).toEqual([-1, 1]); // haut gauche du canvas
    expect(toClip(400, -200)[0]).toBeCloseTo(1, 5); // bas droite
    expect(toClip(400, -200)[1]).toBeCloseTo(-1, 5);
    expect(projection[15]).toBe(1);
  });

  it('extrait la rotation sans l’échelle ni la translation', () => {
    const matrix = chain(translation(5, 5, 5), rotationY(Math.PI / 2));
    const rotation = rotationPart(matrix);
    expect(rotation[2]).toBeCloseTo(-1, 5);
    expect(rotation[6]).toBeCloseTo(1, 5);
  });

  it('convertit HSL en RVB', () => {
    expect(hslToRgb(0, 100, 50).map((value) => Math.round(value * 100))).toEqual([100, 0, 0]);
    expect(hslToRgb(200, 0, 100).map((value) => Math.round(value * 100))).toEqual([100, 100, 100]);
  });

  it('chaque contenant du jeu a son fichier et sa règle de teinte', () => {
    for (const kind of POT_KINDS) {
      expect(POT_MODEL_FILES[kind]).toBeTruthy();
      expect(TINT_CONFIG[kind].amount).toBeGreaterThan(0);
      expect(TINT_CONFIG[kind].amount).toBeLessThanOrEqual(1);
    }
  });
});

describe('attitude des pots et animation de coupe', () => {
  it('un pot ne tourne jamais de plus que MAX_YAW : on ne le voit jamais de dos', () => {
    for (let id = 0; id < 40; id += 1) {
      for (let angle = -20; angle <= 20; angle += 0.37) expect(Math.abs(potYaw(id, angle))).toBeLessThanOrEqual(MAX_YAW + 1e-9);
    }
  });

  it('la taille d’un pot suit son rayon', () => {
    expect(potPose({ id: 1, x: 10, y: 20, angle: 0.3, radius: 30 })).toMatchObject({ x: 10, y: 20, size: 30 * POT_SPAN, roll: 0.3 });
  });

  it('les moitiés pivotent en sens contraires jusqu’à présenter leur face de coupe', () => {
    expect(cutHalfYaw('right', 0, 0)).toBeCloseTo(0, 5);
    expect(cutHalfYaw('right', 0, CUT.swingMs)).toBeCloseTo(CUT.swingYaw, 5);
    expect(cutHalfYaw('left', 0, CUT.swingMs)).toBeCloseTo(-CUT.swingYaw, 5);
    // Quelle que soit la rotation de départ, la moitié arrive à la même position finale.
    expect(cutHalfYaw('right', 0.6, CUT.swingMs * 5)).toBeCloseTo(CUT.swingYaw, 5);
  });

  it('l’écartement croît, l’opacité fond sur la fin, le disque de crème apparaît puis disparaît', () => {
    expect(cutHalfSpread(0)).toBe(0);
    expect(cutHalfSpread(CUT.totalMs)).toBeCloseTo(CUT.spread, 2);
    expect(cutHalfOpacity(0, CUT.totalMs)).toBe(1);
    expect(cutHalfOpacity(CUT.totalMs, CUT.totalMs)).toBe(0);
    expect(cutCoreScale(0)).toBeCloseTo(0, 5);
    expect(cutCoreScale(CUT.coreInMs)).toBeCloseTo(1, 1);
    expect(cutCoreScale((CUT.coreInMs + CUT.coreHoldMs) / 2)).toBe(1);
    expect(cutCoreScale(CUT.coreOutMs + 1)).toBe(0);
    expect(cutFlashAlpha(0)).toBe(1);
    expect(cutFlashAlpha(CUT.flashMs)).toBe(0);
    expect(easeOutBack(1)).toBeCloseTo(1, 5);
    expect(easeOutBack(0.5)).toBeGreaterThan(0.5);
  });
});

describe('sens des faces et face de coupe des moitiés', () => {
  // Un tétraèdre régulier de côté 2√2 (volume 8/3), avec ses quatre sommets : l'ordre des indices fixe le sens des faces.
  const tetrahedron = (indices: number[]): GlbNode => ({
    name: 'tetra',
    matrix: identity(),
    primitives: [
      {
        positions: new Float32Array([1, 1, 1, 1, -1, -1, -1, 1, -1, -1, -1, 1]),
        normals: new Float32Array(12),
        uvs: null,
        indices: new Uint16Array(indices),
        material: 0,
      },
    ],
  });
  const facesOne = [0, 1, 2, 0, 3, 1, 0, 2, 3, 1, 3, 2];
  const facesOther = [0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3];

  it('lit le sens des faces : le volume signé change de signe quand on retourne le modèle, sa valeur absolue est le volume', () => {
    const one = signedVolume([tetrahedron(facesOne)]);
    const other = signedVolume([tetrahedron(facesOther)]);
    expect(Math.abs(one)).toBeCloseTo(8 / 3, 5);
    expect(other).toBeCloseTo(-one, 5);
    expect(facesAreInsideOut([tetrahedron(facesOne)])).not.toBe(facesAreInsideOut([tetrahedron(facesOther)]));
    expect(signedVolume([])).toBe(0);
    expect(facesAreInsideOut([])).toBe(false);
  });

  it('remettre un modèle à l’endroit : deux indices échangés par triangle, l’original intact, volume opposé', () => {
    const original = new Uint16Array(facesOne);
    const turned = reverseWinding(original);
    expect(Array.from(original)).toEqual(facesOne);
    expect(Array.from(turned.slice(0, 3))).toEqual([0, 2, 1]);
    expect(turned).toBeInstanceOf(Uint16Array);
    expect(reverseWinding(new Uint32Array([5, 6, 7])).slice(1)).toEqual(new Uint32Array([7, 6]));
    expect(signedVolume([tetrahedron(Array.from(turned))])).toBeCloseTo(-signedVolume([tetrahedron(facesOne)]), 5);
    // Un nombre d'indices qui n'est pas un multiple de 3 ne fait pas déborder le tableau.
    expect(Array.from(reverseWinding(new Uint16Array([1, 2, 3, 4, 5])))).toEqual([1, 3, 2, 4, 5]);
  });

  it('chaque modèle livré a un sens des faces net, le même pour l’entier et pour ses moitiés (c’est ce qui permet de les remettre à l’endroit)', () => {
    for (const kind of [...POT_KINDS, 'trap'] as const) {
      const base = POT_MODEL_FILES[kind];
      const whole = parseGlb(load(`${base}.glb`));
      const halves = parseGlb(load(`${base}-cut.glb`)).nodes.filter((node) => !node.name.endsWith('cream_core'));
      const wholeVolume = signedVolume(whole.nodes);
      const halvesVolume = signedVolume(halves);
      expect(Math.abs(wholeVolume), `${kind} : volume de l’entier`).toBeGreaterThan(1e-3);
      expect(Math.abs(halvesVolume), `${kind} : volume des moitiés`).toBeGreaterThan(1e-3);
      expect(Math.sign(halvesVolume), `${kind} : entier et moitiés dans le même sens`).toBe(Math.sign(wholeVolume));
    }
  });

  it('la face de coupe est de la crème teintée comme le disque de crème, et change avec la catégorie', () => {
    const peach = capAlbedo(hslToRgb(30, 50, 86));
    const mint = capAlbedo(hslToRgb(150, 50, 86));
    for (const channel of [...peach, ...mint]) {
      expect(Number.isFinite(channel)).toBe(true);
      expect(channel).toBeGreaterThan(0);
    }
    expect(peach).not.toEqual(mint);
    // Une crème claire reste claire : la face de coupe n'est jamais sombre.
    expect(Math.min(...peach)).toBeGreaterThan(0.4);
    // Sans teinte précise, le jeu retombe sur la crème de base.
    expect(capAlbedo([0.9686, 0.8706, 0.698]).every((channel) => channel > 0.5)).toBe(true);
  });

  it('la coupe laisse voir la face de coupe : les moitiés tournent de moins de 90°, sinon chacune montre toute la largeur du pot', () => {
    expect(CUT.swingYaw).toBeGreaterThan(0.4);
    expect(CUT.swingYaw).toBeLessThan(Math.PI / 2 - 0.3);
    expect(CUT.spread).toBeGreaterThan(0.2);
  });
});

describe('traînée de coupe', () => {
  it('relie les points d’un même geste, jamais deux gestes entre eux', () => {
    const trail = new SlashTrail();
    trail.begin(0, 0, 0);
    trail.add(10, 0, 10);
    trail.add(20, 0, 20);
    trail.begin(100, 100, 30);
    trail.add(110, 100, 40);
    expect(trail.segments(40)).toHaveLength(3);
  });

  it('plus un point est ancien, plus il est fin et transparent, et la traînée s’éteint seule', () => {
    const trail = new SlashTrail({ lifeMs: 200 });
    trail.begin(0, 0, 0);
    trail.add(10, 0, 100);
    trail.add(20, 0, 200);
    const [older, newer] = trail.segments(200);
    expect((older?.alpha ?? 1) < (newer?.alpha ?? 0)).toBe(true);
    expect((older?.width ?? 99) < (newer?.width ?? 0)).toBe(true);
    expect(trail.isActive(200)).toBe(true);
    trail.prune(1000);
    expect(trail.isActive(1000)).toBe(false);
    expect(trail.points).toHaveLength(0);
  });

  it('ignore les points trop proches et plafonne le nombre de points', () => {
    const trail = new SlashTrail({ maxPoints: 5, minDistance: 3 });
    trail.begin(0, 0, 0);
    trail.add(1, 0, 1);
    expect(trail.points).toHaveLength(1);
    for (let index = 1; index < 20; index += 1) trail.add(index * 10, 0, index);
    expect(trail.points).toHaveLength(5);
    trail.clear();
    expect(trail.points).toHaveLength(0);
  });
});

describe('bruitages', () => {
  const seeded = () => {
    let state = 7;
    return () => {
      state = (state * 16807) % 2147483647;
      return state / 2147483647;
    };
  };
  const valid = (voices: readonly Voice[]) => voices.every((voice) => voice.duration > 0 && voice.duration < 1 && voice.gain > 0 && voice.gain <= 0.4 && voice.at >= 0 && voice.from > 0 && voice.to > 0);

  it('un geste lent est silencieux, un geste vif fend l’air', () => {
    expect(planSwish(0.05, seeded())).toEqual([]);
    const fast = planSwish(2, seeded());
    expect(fast.length).toBeGreaterThan(0);
    expect(valid(fast)).toBe(true);
    expect((planSwish(2, seeded())[0]?.gain ?? 0) > (planSwish(0.5, seeded())[0]?.gain ?? 0)).toBe(true);
  });

  it('le verre tinte, le plastique claque : deux bruits différents, tous deux bornés', () => {
    const glass = planCut({ material: 'glass', combo: 0, radius: 36 }, seeded());
    const plastic = planCut({ material: 'plastic', combo: 0, radius: 36 }, seeded());
    expect(valid(glass) && valid(plastic)).toBe(true);
    expect(glass.length).toBeGreaterThan(plastic.length);
    expect(glass.filter((voice) => voice.kind === 'tone' && voice.from > 2000).length).toBeGreaterThanOrEqual(4);
    expect(plastic.some((voice) => voice.kind === 'tone' && voice.wave === 'triangle')).toBe(true);
  });

  it('chaque pot du même geste monte d’un demi-ton, au plus d’une octave', () => {
    expect(comboRatio(0)).toBe(1);
    expect(comboRatio(12)).toBeCloseTo(2, 5);
    expect(comboRatio(40)).toBeCloseTo(2, 5);
    const first = planCut({ material: 'plastic', combo: 0, radius: 36 }, () => 0.5);
    const third = planCut({ material: 'plastic', combo: 2, radius: 36 }, () => 0.5);
    expect((third[1] as Extract<Voice, { kind: 'tone' }>).from).toBeGreaterThan((first[1] as Extract<Voice, { kind: 'tone' }>).from);
    expect(third.length).toBeGreaterThan(first.length); // note de récompense à partir de la 2ᵉ coupe
  });

  it('les jingles de départ et de fin sont valides', () => {
    expect(valid(planStart())).toBe(true);
    expect(valid(planEnd())).toBe(true);
  });

  it('sans audio disponible, le lecteur ne plante jamais et reste silencieux', () => {
    const audio = new SmashAudio(Math.random, () => null);
    expect(() => {
      audio.unlock();
      audio.cut({ material: 'glass', combo: 0, radius: 30 });
      audio.swish(2, 0);
      audio.start();
      audio.end();
      audio.setMuted(true);
      audio.destroy();
    }).not.toThrow();
    expect(audio.isMuted).toBe(true);
  });
});
