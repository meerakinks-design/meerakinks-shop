// Planche du POT PIÈGE en 3D (vrais fichiers .glb, vrai rendu WebGL du jeu) : le bocal entier sous trois angles, puis sa coupe
// (les deux moitiés s'ouvrent sur l'intérieur grouillant) et l'éclatement complet avec les bêtes.
//   node e2e/trap-3d-sheet.mjs [sortie.png]
// Variables : GLB_DIR (dossier des .glb, défaut public/assets/smash), CHROMIUM_PATH (navigateur à utiliser, sinon celui de Playwright).
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const glbDir = process.env.GLB_DIR ?? path.join(root, 'public', 'assets', 'smash');
const out = process.argv[2] ?? path.join(here, 'output', 'trap-3d-sheet.png');
const bundle = await build({
  stdin: { contents: "export * from '@/lib/smash/effects'; export * from '@/lib/smash/render'; export * from '@/lib/smash/gl3d'; export * from '@/lib/smash/palette'; export * from '@/lib/smash/engine'; export * from '@/lib/smash/pose';", resolveDir: root, loader: 'ts' },
  bundle: true, format: 'iife', globalName: 'Smash', write: false, target: 'es2020', alias: { '@': path.join(root, 'src') },
});
const custom = Boolean(process.env.CHROMIUM_PATH);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: custom ? ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : [],
});
const page = await browser.newPage({ viewport: { width: 1500, height: 900 }, deviceScaleFactor: 1.5 });
await page.route('http://smash.test/**', (route) => {
  const url = new URL(route.request().url());
  if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<body style="margin:0;background:#231f1c"><div id="r" style="display:grid;grid-template-columns:repeat(4,360px);gap:10px;padding:10px"></div>' });
  const file = path.join(glbDir, path.basename(url.pathname));
  try { return route.fulfill({ contentType: 'model/gltf-binary', body: readFileSync(file) }); } catch { return route.fulfill({ status: 404, body: '' }); }
});
await page.goto('http://smash.test/');
await page.addScriptTag({ content: bundle.outputFiles[0].text });
const report = await page.evaluate(async () => {
  const palettes = Smash.buildPalettes(['#f4a6c0', '#f2c94c', '#b69bd6', '#b7d36b']);
  const makeCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  const host = document.getElementById('r');
  const pots3d = await Smash.Pots3D.create({ baseUrl: '/assets/smash', kinds: ['trap'] });
  if (!pots3d) return 'Pots3D.create a renvoyé null (WebGL ou fichier manquant)';
  const cell = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 540; canvas.height = 450; canvas.style.cssText = 'width:360px;height:300px;border-radius:12px;background:radial-gradient(ellipse at 50% 28%,#faf7f2,#e2dcd2)';
    host.appendChild(canvas);
    const renderer = new Smash.SmashRenderer(canvas.getContext('2d'), palettes, makeCanvas);
    renderer.resize(360, 300, 1.5);
    renderer.setThree(pots3d);
    return renderer;
  };
  const pot = (angle, radius = 46, x = 180, y = 150) => ({ id: 1, kind: 'trap', size: 'large', paletteIndex: Smash.TRAP_PALETTE_INDEX, x, y, vx: 0, vy: 0, angle, spin: 0, radius });
  // Entier : trois angles, puis en grand.
  for (const angle of [-0.9, 0, 0.9]) cell().draw({ pots: [pot(angle)], height: 300 }, new Smash.Effects(Smash.mulberry32(1)), undefined, 0);
  cell().draw({ pots: [pot(0.3, 100)], height: 300 }, new Smash.Effects(Smash.mulberry32(1)), undefined, 0);
  // Coupe puis éclatement.
  for (const time of [60, 140, 260, 420, 620, 900, 1500, 2300]) {
    const renderer = cell();
    const effects = new Smash.Effects(Smash.mulberry32(42));
    effects.setField(360, 300);
    effects.burst({ potId: 1, kind: 'trap', size: 'large', paletteIndex: Smash.TRAP_PALETTE_INDEX, x: 180, y: 130, vx: 30, vy: -60, angle: 0.2, radius: 46, points: 0, trap: true, timeDeltaMs: -4000 }, 'glass');
    for (let t = 0; t < time; t += 16) effects.update(16, 300, 360);
    renderer.draw({ pots: [], height: 300 }, effects, undefined, time);
  }
  return 'ok';
});
console.log(report);
await page.screenshot({ path: out, fullPage: true });
await browser.close();
console.log('Planche enregistrée :', out);
