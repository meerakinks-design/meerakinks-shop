// Planche du POT PIÈGE (rendu 2D, sans WebGL) : le bocal à côté des trois produits, puis son éclatement à plusieurs instants
// (les bêtes jaillissent, retombent sur la table et détalent). Sert à régler le dessin et les effets.
//   node e2e/trap-sheet.mjs [sortie.png]      (navigateur : celui de Playwright, ou CHROMIUM_PATH=/chemin/chromium)
import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const out = process.argv[2] ?? path.join(here, 'output', 'trap-sheet.png');
const bundle = await build({
  stdin: { contents: "export * from '@/lib/smash/effects'; export * from '@/lib/smash/render'; export * from '@/lib/smash/palette'; export * from '@/lib/smash/engine';", resolveDir: root, loader: 'ts' },
  bundle: true, format: 'iife', globalName: 'Smash', write: false, target: 'es2020', alias: { '@': path.join(root, 'src') },
});
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: process.env.CHROMIUM_PATH ? ['--no-sandbox'] : [] });
const page = await browser.newPage({ viewport: { width: 1500, height: 900 }, deviceScaleFactor: 1.5 });
await page.setContent('<body style="margin:0;background:#231f1c"><div id="r" style="display:grid;grid-template-columns:repeat(4,360px);gap:10px;padding:10px"></div>');
await page.addScriptTag({ content: bundle.outputFiles[0].text });
await page.evaluate(() => {
  const palettes = Smash.buildPalettes(['#f4a6c0', '#f2c94c', '#b69bd6', '#b7d36b']);
  const bg = 'radial-gradient(ellipse at 50% 28%,#faf7f2,#e2dcd2)';
  const makeCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  const host = document.getElementById('r');
  const cell = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 540; canvas.height = 450; canvas.style.cssText = `width:360px;height:300px;border-radius:12px;background:${bg}`;
    host.appendChild(canvas);
    const renderer = new Smash.SmashRenderer(canvas.getContext('2d'), palettes, makeCanvas);
    renderer.resize(360, 300, 1.5);
    return renderer;
  };
  // 1. Les contenants côte à côte (à l'échelle du jeu).
  const lineup = cell();
  const kinds = [['jar', 0], ['dropper', 2], ['bottle', 1], ['trap', Smash.TRAP_PALETTE_INDEX]];
  const pots = kinds.map(([kind, paletteIndex], index) => ({ id: index + 1, kind, size: 'large', paletteIndex, x: 48 + index * 88, y: 150, vx: 0, vy: 0, angle: 0, spin: 0, radius: 36 }));
  lineup.draw({ pots, height: 300 }, new Smash.Effects(Smash.mulberry32(1)), undefined, 0);
  // 2. Gros plan sur le piège.
  const close = cell();
  close.draw({ pots: [{ id: 9, kind: 'trap', size: 'large', paletteIndex: Smash.TRAP_PALETTE_INDEX, x: 180, y: 150, vx: 0, vy: 0, angle: 0, spin: 0, radius: 100 }], height: 300 }, new Smash.Effects(Smash.mulberry32(1)), undefined, 0);
  // 3. L'éclatement à plusieurs instants.
  const times = [80, 260, 520, 900, 1500, 2300];
  for (const time of times) {
    const renderer = cell();
    const effects = new Smash.Effects(Smash.mulberry32(42));
    effects.setField(360, 300);
    const event = { potId: 1, kind: 'trap', size: 'large', paletteIndex: Smash.TRAP_PALETTE_INDEX, x: 180, y: 130, vx: 30, vy: -60, angle: 0.2, radius: 46, points: 0, trap: true, timeDeltaMs: -4000 };
    effects.burst(event, 'glass');
    for (let t = 0; t < time; t += 16) effects.update(16, 300, 360);
    renderer.draw({ pots: [], height: 300 }, effects, undefined, time);
  }
});
await page.screenshot({ path: out, fullPage: true });
await browser.close();
console.log('Planche enregistrée :', out);
