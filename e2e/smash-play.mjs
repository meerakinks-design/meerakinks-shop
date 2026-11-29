// Partie complète du mini-jeu dans un vrai navigateur, avec le vrai composant <SmashGame> (React) et les vrais .glb :
// ouverture du plateau, premières secondes (lentes), cadence au clavier, balayages à la souris jusqu'à toucher le bocal piège,
// puis fin de partie. Enregistre des captures et écrit un compte rendu.
//   node e2e/smash-play.mjs [dossier de sortie]      Variables : CHROMIUM_PATH (navigateur), GLB_DIR (dossier des .glb)
import { build } from 'esbuild';
import { readFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const outDir = process.argv[2] ?? path.join(here, 'output');
mkdirSync(outDir, { recursive: true });
const glbDir = process.env.GLB_DIR ?? path.join(root, 'public', 'assets', 'smash');
const css = ['globals', 'tokens', 'shop', 'ui', 'spaghetti', 'smash'].map((name) => readFileSync(path.join(root, 'src', 'styles', `${name}.css`), 'utf8')).join('\n');
const bundle = await build({
  stdin: {
    contents: `import { createElement } from 'react'; import { createRoot } from 'react-dom/client'; import { SmashGame } from '@/components/shop/SmashGame';
      createRoot(document.getElementById('root')).render(createElement(SmashGame, { accents: ['#f4a6c0', '#f2c94c', '#b69bd6', '#b7d36b'] }));`,
    resolveDir: root, loader: 'ts',
  },
  bundle: true, format: 'iife', write: false, target: 'es2020', jsx: 'automatic', alias: { '@': path.join(root, 'src') }, define: { 'process.env.NODE_ENV': '"production"' },
  splitting: false,
});
const custom = Boolean(process.env.CHROMIUM_PATH);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: custom ? ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : [],
});
const page = await browser.newPage({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: 1 });
page.on('pageerror', (error) => console.log('ERREUR PAGE :', error.message));
await page.route('http://smash.test/**', (route) => {
  const url = new URL(route.request().url());
  if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: `<!doctype html><meta charset="utf-8"><style>${css}</style><body style="margin:0;padding:24px;background:#592614;color:#f6efe4"><div id="root"></div>` });
  if (url.pathname === '/app.js') return route.fulfill({ contentType: 'text/javascript', body: bundle.outputFiles[0].text });
  try { return route.fulfill({ contentType: 'model/gltf-binary', body: readFileSync(path.join(glbDir, path.basename(url.pathname))) }); } catch { return route.fulfill({ status: 404, body: '' }); }
});
await page.goto('http://smash.test/');
await page.addScriptTag({ url: 'http://smash.test/app.js' });
const shot = (name) => page.screenshot({ path: path.join(outDir, `play-${name}.png`) });
const hud = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.smash-stat')].map((el) => [el.querySelector('.smash-stat-label').textContent, el.querySelector('strong').textContent])));
await page.waitForSelector('.smash-play:not([disabled])');
await shot('0-intro');
await page.click('.smash-play');
await page.waitForSelector('.smash-stage canvas');
const box = await page.locator('.smash-stage canvas').boundingBox();
await page.waitForTimeout(1200);
await shot('1-debut');
console.log('début', JSON.stringify(await hud()));
// Clavier : Espace casse le pot le plus bas (jamais le piège). On joue ~16 s pour voir monter les niveaux.
const t0 = Date.now();
let shotLevel = false;
while (Date.now() - t0 < 16000) {
  await page.keyboard.press('Space');
  await page.waitForTimeout(260);
  if (!shotLevel && (await page.locator('.smash-level').textContent())?.includes('2')) { shotLevel = true; await shot('2-niveau2'); }
}
console.log('après 16 s au clavier', JSON.stringify(await hud()), (await page.locator('.smash-level').textContent()));
await shot('3-clavier');
// Souris : grands balayages en travers du plateau, jusqu'à toucher un piège (le temps baisse de 4 s d'un coup).
let trapShot = false;
let last = (await hud())['Temps'];
for (let i = 0; i < 160 && !trapShot; i += 1) {
  const y = box.y + box.height * (0.25 + 0.5 * Math.random());
  await page.mouse.move(box.x + 10, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, y + 40, { steps: 6 });
  await page.mouse.move(box.x + box.width - 10, y - 30, { steps: 6 });
  await page.mouse.up();
  const now = await hud();
  const before = Number.parseInt(last, 10), after = Number.parseInt(now['Temps'], 10);
  if (await page.locator('.smash-delta[data-sign="minus"]').count()) { trapShot = true; await page.waitForTimeout(120); await shot('4-piege'); await page.waitForTimeout(500); await shot('5-piege-bêtes'); console.log('piège touché, temps', before, '→', after); }
  last = now['Temps'];
  if (await page.locator('.smash-over').count()) break;
}
// Fin : on arrête de jouer, le chronomètre tombe à zéro.
await page.waitForSelector('.smash-over', { timeout: 30000 });
await page.waitForTimeout(400);
await shot('6-fin');
console.log('fin', JSON.stringify(await hud()), (await page.locator('.smash-over').innerText()).replace(/\n+/g, ' | '));
// Téléphone : la barre de jeu tient sur une ligne et le plateau reste carré.
await page.setViewportSize({ width: 390, height: 860 });
await page.click('.smash-over .btn');
await page.waitForTimeout(1500);
await shot('7-mobile');
await browser.close();
