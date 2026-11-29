// Section « Témoignages » : rendu statique du VRAI composant <Testimonials> (retours écrits + captures factices), avec les vraies
// feuilles de style, en vue téléphone puis ordinateur.
//   node e2e/testimonials-sheet.mjs [dossier de sortie]      Variable : CHROMIUM_PATH (navigateur à utiliser)
import { build } from 'esbuild';
import { readFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const outDir = process.argv[2] ?? path.join(here, 'output');
mkdirSync(outDir, { recursive: true });
const css = ['globals', 'tokens', 'shop', 'ui', 'spaghetti', 'titles', 'testimonials'].map((name) => readFileSync(path.join(root, 'src', 'styles', `${name}.css`), 'utf8')).join('\n');
const bundle = await build({
  stdin: {
    contents: `import { renderToStaticMarkup } from 'react-dom/server'; import { createElement } from 'react'; import { Testimonials } from '@/components/shop/LandingSections';
      window.__html = (withCaptures) => renderToStaticMarkup(createElement(Testimonials, { items: withCaptures ? [1, 2, 3].map((n) => ({ id: 't' + n, url: 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="270" height="480"><rect width="270" height="480" fill="#e8c8ad"/><text x="135" y="240" text-anchor="middle" font-size="22" fill="#7f3f20">Capture ' + n + '</text></svg>'), alt: 'Capture ' + n })) : [] }));`,
    resolveDir: root, loader: 'ts',
  },
  bundle: true, format: 'iife', write: false, target: 'es2020', jsx: 'automatic', alias: { '@': path.join(root, 'src') }, define: { 'process.env.NODE_ENV': '"production"' },
});
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: process.env.CHROMIUM_PATH ? ['--no-sandbox'] : [] });
for (const [name, width, captures] of [['mobile', 390, true], ['bureau', 1280, true], ['bureau-sans-captures', 1280, false]]) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: 1 });
  await page.setContent(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>${css}</style><body><div id="r"></div>`);
  page.on('pageerror', (error) => console.log('ERREUR PAGE :', error.message.split('\n')[0]));
  await page.addScriptTag({ content: 'window.process = { env: {} };' });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.evaluate((withCaptures) => { document.getElementById('r').innerHTML = window.__html(withCaptures); }, captures);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(outDir, `temoignages-${name}.png`), fullPage: true });
  await page.close();
}
await browser.close();
console.log('Captures enregistrées dans', outDir);
