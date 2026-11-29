// Planche des bêtes du pot piège : les trois espèces, leurs variantes, en gros plan, puis à taille de jeu sur un fond de plateau.
//   node e2e/bugs-sheet.mjs [sortie.png]
// Navigateur : celui de Playwright ; sinon, `CHROMIUM_PATH=/chemin/vers/chromium node e2e/bugs-sheet.mjs`.
import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const out = process.argv[2] ?? path.join(here, 'output', 'bugs-sheet.png');
const bundle = await build({
  stdin: { contents: "export * from '@/lib/smash/bugs';", resolveDir: root, loader: 'ts' },
  bundle: true, format: 'iife', globalName: 'Bugs', write: false, target: 'es2020', alias: { '@': path.join(root, 'src') },
});
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: process.env.CHROMIUM_PATH ? ['--no-sandbox'] : [] });
const page = await browser.newPage({ viewport: { width: 1300, height: 760 }, deviceScaleFactor: 2 });
await page.setContent('<body style="margin:0;background:#faf7f2"><div id="r" style="padding:12px;display:grid;gap:10px"></div>');
await page.addScriptTag({ content: bundle.outputFiles[0].text });
await page.evaluate(() => {
  const makeCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  const host = document.getElementById('r');
  const big = document.createElement('canvas');
  big.width = 1260; big.height = 400; big.style.cssText = 'width:630px;height:200px';
  host.appendChild(big);
  const ctx = big.getContext('2d');
  ctx.fillStyle = '#efe7da'; ctx.fillRect(0, 0, big.width, big.height);
  let column = 0;
  for (const species of Bugs.BUG_SPECIES) {
    for (let variant = 0; variant < Bugs.BUG_VARIANTS; variant += 1) {
      const sprite = Bugs.createBugSprite(species, variant, 8, makeCanvas);
      ctx.save();
      ctx.scale(2, 2);
      Bugs.drawBug(ctx, sprite, species, { x: 35 + column * 66, y: 100, angle: 0, size: species === 'pou' ? 40 : 64, phase: column * 0.9, reach: 1, shadow: true });
      ctx.restore();
      column += 1;
    }
  }
  // Même chose à la taille du jeu (corps de 12 à 20 px), en mouvement.
  const small = document.createElement('canvas');
  small.width = 1260; small.height = 240; small.style.cssText = 'width:630px;height:120px';
  host.appendChild(small);
  const s = small.getContext('2d');
  s.fillStyle = '#efe7da'; s.fillRect(0, 0, small.width, small.height);
  s.scale(2, 2);
  column = 0;
  for (const species of Bugs.BUG_SPECIES) {
    for (let variant = 0; variant < Bugs.BUG_VARIANTS; variant += 1) {
      const sprite = Bugs.createBugSprite(species, variant, 3, makeCanvas);
      for (let i = 0; i < 2; i += 1) Bugs.drawBug(s, sprite, species, { x: 30 + column * 66 + i * 26, y: 60, angle: -0.6 + i * 1.5, size: species === 'pou' ? 11 : 18, phase: i * 2, reach: 1, shadow: true });
      column += 1;
    }
  }
});
await page.screenshot({ path: out, fullPage: true });
await browser.close();
console.log('Planche enregistrée :', out);
