import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UNBOXING } from '@/content/unboxing';
import { cld } from '@/lib/cloudinary-static';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode } & Record<string, unknown>) => (
    <a href={href} {...(rest as object)}>
      {children}
    </a>
  ),
}));
vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));

const { ScrollUnboxing } = await import('@/components/shop/ScrollUnboxing');

const root = path.resolve(__dirname, '../..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
const publicDir = (relative: string) => path.join(root, 'public', relative);
const framesDir = (kind: 'portrait' | 'landscape') => publicDir(`${UNBOXING.basePath}/${kind}`);
/** Bloc CSS d'une règle `selector { … }` (première occurrence). */
const rule = (css: string, selector: string) => {
  const start = css.indexOf(selector);
  expect(start, selector).toBeGreaterThan(-1);
  return css.slice(start, css.indexOf('}', start));
};

/** Largeur et hauteur d'un fichier WebP lu dans son en-tête (lossy « VP8 », sans perte « VP8L » ou étendu « VP8X », avec transparence). */
function webpSize(file: string): [number, number] {
  const bytes = readFileSync(file);
  expect(bytes.toString('ascii', 0, 4), file).toBe('RIFF');
  expect(bytes.toString('ascii', 8, 12), file).toBe('WEBP');
  const chunk = bytes.toString('ascii', 12, 16);
  if (chunk === 'VP8X') return [1 + bytes.readUIntLE(24, 3), 1 + bytes.readUIntLE(27, 3)];
  if (chunk === 'VP8L') {
    const bits = bytes.readUInt32LE(21);
    return [1 + (bits & 0x3fff), 1 + ((bits >> 14) & 0x3fff)];
  }
  return [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff];
}

// Cette section avait disparu de la landing parce que le composant et la feuille de style manquaient dans l'archive :
// ces tests vérifient que tout ce qui la fait fonctionner existe ET est branché.
describe('coffret piloté par le scroll : fichiers et branchement', () => {
  it('le composant et sa feuille de style existent', () => {
    expect(existsSync(path.join(root, 'src/components/shop/ScrollUnboxing.tsx'))).toBe(true);
    expect(existsSync(path.join(root, 'src/styles/unboxing.css'))).toBe(true);
  });

  it('la landing affiche <ScrollUnboxing /> juste APRÈS le bandeau (<Marquee />) et JUSTE AVANT les chiffres clés (<Trust />)', () => {
    const page = read('src/app/(boutique)/page.tsx');
    expect(page).toContain("import { ScrollUnboxing } from '@/components/shop/ScrollUnboxing';");
    const marquee = page.indexOf('<Marquee />');
    const unboxing = page.indexOf('<ScrollUnboxing />');
    const trust = page.indexOf('<Trust />');
    expect(marquee).toBeGreaterThan(-1);
    expect(unboxing).toBeGreaterThan(marquee);
    expect(trust).toBeGreaterThan(unboxing);
    // Rien d'autre entre le bandeau et les chiffres clés que la section du coffret (les commentaires mis à part).
    expect(page.slice(marquee, trust + '<Trust />'.length).replace(/\{\/\*[\s\S]*?\*\/\}/g, '').match(/<[A-Z][A-Za-z]*/g)).toEqual(['<Marquee', '<ScrollUnboxing', '<Trust']);
    // Et le guide (<Why />) vient toujours après les chiffres clés.
    expect(page.indexOf('<Why ')).toBeGreaterThan(trust);
  });

  it('le layout de la vitrine importe la feuille de style', () => {
    expect(read('src/app/(boutique)/layout.tsx')).toContain("import '@/styles/unboxing.css';");
  });

  it('le manifest décrit les deux séries (portrait et paysage) ; si les images sont encore dans public/, leur nombre et leur taille correspondent', () => {
    const manifest = JSON.parse(readFileSync(publicDir(`${UNBOXING.basePath}/manifest.json`), 'utf8')) as Record<string, { count: number; width: number; height: number }>;
    for (const kind of ['portrait', 'landscape'] as const) {
      expect(manifest[kind]?.count, kind).toBeGreaterThan(1);
      expect(manifest[kind]!.width / manifest[kind]!.height > 1, kind).toBe(kind === 'landscape');
      // Une fois envoyées sur Cloudinary, les images peuvent ne plus être dans le dossier public/ : seul le manifest reste local.
      if (!existsSync(framesDir(kind))) continue;
      const files = readdirSync(framesDir(kind)).filter((name) => name.endsWith('.webp')).sort();
      expect(manifest[kind]!.count, kind).toBe(files.length);
      expect(files[0], kind).toBe('0001.webp');
      expect(files.at(-1), kind).toBe(`${String(files.length).padStart(4, '0')}.webp`);
      expect(webpSize(path.join(framesDir(kind), files[0]!)), kind).toEqual([manifest[kind]!.width, manifest[kind]!.height]);
      expect(webpSize(path.join(framesDir(kind), files.at(-1)!)), kind).toEqual([manifest[kind]!.width, manifest[kind]!.height]);
    }
  });

  it('les images de la séquence sont LUES DEPUIS CLOUDINARY (cld), avec la version de la séquence pour ne pas garder l’ancienne vidéo en cache', () => {
    const component = read('src/components/shop/ScrollUnboxing.tsx');
    expect(component).toContain("import { cld } from '@/lib/cloudinary-static';");
    expect(component).toContain('cld(`${UNBOXING.basePath}/${kind}/${String(index + 1).padStart(4, \'0\')}.webp`)');
    expect(component).toContain('?v=${UNBOXING.version}');
    // Aucune adresse d'image écrite en dur (ni dossier local, ni Cloudinary) dans le composant.
    expect(component).not.toMatch(/res\.cloudinary\.com|image\.src\s*=\s*['"`]\//);
    expect(UNBOXING.version).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('le dossier des images porte le nom de la version : une nouvelle vidéo = un dossier neuf, donc jamais d’ancienne image servie par un cache', () => {
    expect(UNBOXING.basePath).toBe(`/scroll/${UNBOXING.version}`);
  });

  it('une SEULE source par série (Cloudinary ou site), choisie sur la première image : plus de mélange entre deux vidéos', () => {
    const component = read('src/components/shop/ScrollUnboxing.tsx');
    expect(component).toContain('firstSettled');
    expect(component).toContain('if (requested.has(0) && !firstSettled) return;');
    // L'ancien réflexe « premier échec = tout le reste vient du site » n'existe plus.
    expect(component).not.toContain('url !== siteFrameUrl');
    expect(component).toContain('context.clearRect(');
  });
});

describe('plus de noms de soins ni de flèches sur la vidéo (13 déc. 2026)', () => {
  const component = read('src/components/shop/ScrollUnboxing.tsx');
  const css = read('src/styles/unboxing.css');
  const config = read('src/content/unboxing.ts');
  const html = renderToStaticMarkup(<ScrollUnboxing />);

  it('le HTML ne contient plus aucune image, aucun lien, aucune étiquette : seulement le titre, le canvas et la consigne', () => {
    expect(html).not.toMatch(/<img\b/);
    expect(html).not.toMatch(/<a\b/);
    for (const leftover of ['unboxing-tag', 'unboxing-piece', 'unboxing-name', 'unboxing-arrow', 'unboxing-art', '-nom.webp', '-fleche.webp', '/produit/']) expect(html, leftover).not.toContain(leftover);
  });

  it('le composant ne lit plus d’étiquettes ni de liens vers les fiches, et ne recale plus rien sur la vidéo', () => {
    for (const leftover of ['labelsPath', 'etiquettes', 'LabelPiece', 'productPath', 'next/link', 'UNBOXING.products', 'fitLabels', 'tagRefs', 'pieceStyle', "'--arrow'", "'--on'"]) expect(component, leftover).not.toContain(leftover);
  });

  it('la configuration et la feuille de style ne décrivent plus d’étiquettes', () => {
    for (const leftover of ['labelsPath', 'products', 'LabelPiece', 'LabelLayout', 'nameSize', 'arrowSize']) expect(config, leftover).not.toContain(leftover);
    expect(css).not.toMatch(/unboxing-(tag|tags|piece|name|arrow|art)\b/);
    expect(css).not.toContain('--frame-ratio');
  });
});

describe('coffret : retouches du 8 déc. 2026', () => {
  it('le trait orange de progression du scroll n’existe plus (ordinateur comme mobile) : ni dans le HTML, ni dans la feuille de style, ni dans le composant', () => {
    expect(renderToStaticMarkup(<ScrollUnboxing />)).not.toContain('unboxing-progress');
    expect(read('src/styles/unboxing.css')).not.toContain('unboxing-progress');
    expect(read('src/styles/unboxing.css')).not.toMatch(/scaleX\(var\(--p/);
    const component = read('src/components/shop/ScrollUnboxing.tsx');
    expect(component).not.toContain('unboxing-progress');
    expect(component).not.toContain("setProperty('--p'");
  });
});

describe('<ScrollUnboxing /> : rendu serveur', () => {
  const html = renderToStaticMarkup(<ScrollUnboxing />);

  it('le titre, la consigne et le nom accessible de l’image sont dans le HTML', () => {
    expect(html).toContain('id="unboxing-title"');
    expect(html).toContain(UNBOXING.title);
    expect(html).toContain(UNBOXING.hint);
    expect(html).toContain('role="img"');
    expect(html).toContain(UNBOXING.alt.replace(/’/g, '’'));
  });

  it('il n’y a plus de cartes génériques ni de décor de secours : aucun carton dessiné en attendant le chargement', () => {
    for (const leftover of ['unboxing-card', 'unboxing-decor', 'unboxing-box', 'unboxing-lid', 'skeleton']) expect(html, leftover).not.toContain(leftover);
    expect(read('src/components/shop/ScrollUnboxing.tsx')).not.toMatch(/unboxing-(card|decor|box|lid)/);
  });

  it('la section a une ancre et commence en mode « chargement » (rien n’est dessiné tant que la première image n’est pas là)', () => {
    expect(html).toContain('id="coffret"');
    expect(html).toContain('data-mode="loading"');
    expect(html).not.toContain('data-still');
  });
});

describe('feuille de style du coffret', () => {
  const css = read('src/styles/unboxing.css');

  it('épingle la scène avec position: sticky et ne pose aucun overflow sur la piste', () => {
    expect(css).toMatch(/\.unboxing-stage\s*\{[^}]*position:\s*sticky/);
    expect(css).toMatch(/\.unboxing-track\s*\{[^}]*height:\s*calc\(/);
    expect(css).not.toMatch(/\.unboxing-track\s*\{[^}]*overflow/);
  });

  it('pendant le chargement l’espace reste VIDE : le cadre est transparent et n’apparaît (en fondu) qu’avec la première image', () => {
    expect(rule(css, '.unboxing-frame {')).toMatch(/opacity:\s*0/);
    expect(css).toMatch(/\.unboxing\[data-mode='frames'\] \.unboxing-frame\s*\{\s*opacity:\s*1/);
    // Sans aucune image (fichiers absents), la section disparaît au lieu d'afficher un grand vide ou un décor.
    expect(css).toMatch(/\.unboxing\[data-mode='fallback'\]\s*\{\s*display:\s*none/);
    expect(css).not.toMatch(/unboxing-(card|decor|box|lid)/);
  });

  it('« moins d’animations » : pas d’épinglage, coffret ouvert (dernière image), consigne masquée', () => {
    const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduced).toMatch(/\.unboxing-stage\s*\{[^}]*position:\s*relative/);
    expect(reduced).toMatch(/\.unboxing-track\s*\{\s*height:\s*auto/);
    expect(reduced).toMatch(/\.unboxing-hint\s*\{\s*display:\s*none/);
    expect(css).toMatch(/\.unboxing\[data-still\] \.unboxing-stage\s*\{[^}]*position:\s*relative/);
  });
});

// Plein écran sur ordinateur et sur téléphone (cadre = écran, image en « cover »).
describe('plein écran du coffret (ordinateur et téléphone)', () => {
  const css = read('src/styles/unboxing.css');
  const component = read('src/components/shop/ScrollUnboxing.tsx');

  it('le cadre couvre toute la scène : en absolu sur tout l’écran, sans bordure, sans coins arrondis, sans ombre ni largeur plafonnée', () => {
    const frame = rule(css, '.unboxing-frame {');
    expect(frame).toMatch(/position:\s*absolute;\s*inset:\s*0/);
    expect(frame).not.toMatch(/border|radius|box-shadow|1240px|aspect-ratio|min\(/);
  });

  it('la scène épinglée fait exactement la hauteur de l’écran (100svh), y compris sans épinglage (moins d’animations)', () => {
    expect(rule(css, '.unboxing-stage {')).toMatch(/height:\s*100svh/);
    expect(rule(css, '.unboxing-stage {')).not.toMatch(/padding/);
    const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduced).toMatch(/\.unboxing-stage\s*\{[^}]*height:\s*100svh/);
    expect(css).toMatch(/\.unboxing\[data-still\] \.unboxing-stage\s*\{[^}]*height:\s*100svh/);
  });

  it('le canvas est dessiné en « cover » (l’image remplit l’écran) et jamais plus grand que le plafond', () => {
    expect(component).toContain('MAX_CANVAS_SIDE');
    expect(component).toContain('Math.max(canvas.width / image.naturalWidth, canvas.height / image.naturalHeight)');
    expect(component).toContain('MAX_CANVAS_SIDE / Math.max(1, box.width, box.height)');
  });

  it('la mesure ne reste pas dans l’écran de défilement : aucun overflow sur la scène, la piste ni la section (sinon l’épinglage disparaît)', () => {
    expect(css).not.toMatch(/\.unboxing(-stage|-track)?\s*\{[^}]*overflow/);
  });
});

describe('Cloudinary : séquence', () => {
  const previous = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  afterEach(() => {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
    else process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME = previous;
  });

  it('avec un nom de cloud : les images pointent vers le dossier versionné meera/public/scroll/<version> de Cloudinary', () => {
    process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME = 'demo';
    expect(cld(`${UNBOXING.basePath}/portrait/0001.webp`)).toBe(`https://res.cloudinary.com/demo/image/upload/f_auto,q_auto/meera/public/scroll/${UNBOXING.version}/portrait/0001`);
    expect(cld(`${UNBOXING.basePath}/landscape/0093.webp`)).toBe(`https://res.cloudinary.com/demo/image/upload/f_auto,q_auto/meera/public/scroll/${UNBOXING.version}/landscape/0093`);
  });

  it('sans nom de cloud (développement) : les fichiers de public/ sont servis tels quels', () => {
    delete process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
    expect(cld(`${UNBOXING.basePath}/portrait/0001.webp`)).toBe(`/scroll/${UNBOXING.version}/portrait/0001.webp`);
  });

  it('les images sont dans le dossier public/scroll/<version>, donc envoyées par `npm run media:sync -- --include scroll/<version>`', () => {
    expect(UNBOXING.basePath.startsWith('/scroll/')).toBe(true);
    expect(JSON.parse(read('config/cloudinary-media.json')).localOnly.some((entry: string) => `scroll/`.startsWith(entry) || entry.startsWith('scroll'))).toBe(false);
  });
});

describe('script de découpe des vidéos', () => {
  const script = read('scripts/extract-scroll-frames.sh');

  it('découpe à 12 images par seconde par défaut, recadre la vidéo paysage (bandes noires) et ne garde aucune image noire de fin', () => {
    expect(script).toContain('FPS="${3:-12}"');
    expect(script).toContain('LANDSCAPE_CROP');
    expect(script).toContain('blackdetect');
    expect(script).toContain('LANDSCAPE_END');
  });
});
