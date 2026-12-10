import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CATALOGUE } from '@/content/catalogue';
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

  it('le manifest décrit les deux séries (portrait et paysage) ; si les images sont encore dans public/, leur nombre correspond', () => {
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
    }
  });

  it('les URL de la séquence ET des étiquettes passent par Cloudinary (cld)', () => {
    const component = read('src/components/shop/ScrollUnboxing.tsx');
    expect(component).toContain("import { cld } from '@/lib/cloudinary-static';");
    expect(component).toContain('cld(`${UNBOXING.basePath}/${kind}/${String(index + 1).padStart(4, \'0\')}.webp`)');
    expect(component).toContain('cld(`${UNBOXING.labelsPath}/${product.file}-nom.webp`)');
    expect(component).toContain('cld(`${UNBOXING.labelsPath}/${product.file}-fleche.webp`)');
  });

  it('les seuils des soins sont croissants et chaque soin pointe vers un produit du catalogue', () => {
    const froms = UNBOXING.products.map((product) => product.from);
    expect([...froms].sort((a, b) => a - b)).toEqual(froms);
    expect(froms.every((value) => value > 0 && value < 1)).toBe(true);
    for (const product of UNBOXING.products) expect(CATALOGUE.some((entry) => entry.slug === product.slug), product.slug).toBe(true);
  });
});

describe('étiquettes dessinées par la marque (noms néon et flèches détourés)', () => {
  it('chaque soin a son nom et sa flèche en WebP, à la taille déclarée (la place est réservée, aucun saut de mise en page)', () => {
    expect(UNBOXING.products).toHaveLength(3);
    for (const product of UNBOXING.products) {
      const name = publicDir(`${UNBOXING.labelsPath}/${product.file}-nom.webp`);
      const arrow = publicDir(`${UNBOXING.labelsPath}/${product.file}-fleche.webp`);
      expect(existsSync(name), name).toBe(true);
      expect(existsSync(arrow), arrow).toBe(true);
      expect(webpSize(name), `${product.file} nom`).toEqual(product.nameSize);
      expect(webpSize(arrow), `${product.file} flèche`).toEqual(product.arrowSize);
    }
  });

  it('les étiquettes sont transparentes (WebP avec canal alpha) : seul le dessin se pose sur l’image', () => {
    for (const product of UNBOXING.products) {
      for (const part of ['nom', 'fleche']) {
        const head = readFileSync(publicDir(`${UNBOXING.labelsPath}/${product.file}-${part}.webp`)).subarray(0, 64);
        const kind = head.toString('ascii', 12, 16);
        // VP8X : le bit 4 des drapeaux annonce la transparence ; VP8L : le bit alpha est dans l'en-tête ; un VP8 simple n'en a pas.
        const hasAlpha = kind === 'VP8X' ? (head[20]! & 0x10) !== 0 : kind === 'VP8L' ? ((head.readUInt32LE(21) >> 28) & 1) === 1 : false;
        expect(hasAlpha, `${product.file}-${part}`).toBe(true);
      }
    }
  });

  it('chaque pièce reste dans le cadre pour les deux formats (centre entre 0 et 100 %, largeur raisonnable) et la flèche est plus petite que le nom', () => {
    for (const product of UNBOXING.products) {
      for (const format of ['landscape', 'portrait'] as const) {
        for (const part of ['name', 'arrow'] as const) {
          const piece = product[format][part];
          const label = `${product.slug} ${format} ${part}`;
          expect(piece.x, label).toBeGreaterThan(0);
          expect(piece.x, label).toBeLessThan(100);
          expect(piece.y, label).toBeGreaterThan(0);
          expect(piece.y, label).toBeLessThan(100);
          expect(piece.w, label).toBeGreaterThan(3);
          expect(piece.w, label).toBeLessThanOrEqual(60);
        }
        expect(product[format].arrow.w, `${product.slug} ${format}`).toBeLessThan(product[format].name.w);
      }
    }
  });

  it('les trois soins ne se superposent pas : leurs noms sont éloignés les uns des autres dans chaque format', () => {
    for (const format of ['landscape', 'portrait'] as const) {
      const names = UNBOXING.products.map((product) => product[format].name);
      names.forEach((a, i) => {
        names.slice(i + 1).forEach((b) => {
          const apart = Math.abs(a.x - b.x) >= (a.w + b.w) / 2 || Math.abs(a.y - b.y) >= 6;
          expect(apart, `${format} (${a.x},${a.y}) / (${b.x},${b.y})`).toBe(true);
        });
      });
    }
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

  it('ordinateur : « Brume » et sa flèche sont posés tout près du flacon (nom dans le dernier quart du cadre, flèche collée au flacon), comme Velvet', () => {
    const brume = UNBOXING.products.find((product) => product.slug === 'brume')!;
    expect(brume.landscape.name.x).toBeLessThanOrEqual(82);
    expect(brume.landscape.arrow.x).toBeLessThanOrEqual(79);
    // La flèche reste entre le nom et le flacon : au-dessus du nom, à gauche de lui.
    expect(brume.landscape.arrow.y).toBeLessThan(brume.landscape.name.y);
    expect(brume.landscape.arrow.x).toBeLessThan(brume.landscape.name.x);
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

  it('les trois soins sont des liens vers leur fiche (nom lisible par les lecteurs d’écran), sans JavaScript', () => {
    for (const product of UNBOXING.products) {
      expect(html).toContain(`href="/produit/${product.slug}"`);
      expect(html).toContain(`aria-label="${product.name}, ${product.size}"`);
      expect(html).toContain(`${product.file}-nom.webp`);
      expect(html).toContain(`${product.file}-fleche.webp`);
    }
    // Les dessins sont décoratifs (alt vide) ; la flèche est cachée aux lecteurs d'écran.
    expect(html.match(/<img [^>]*alt=""/g)).toHaveLength(6);
    expect(html.match(/class="unboxing-piece unboxing-arrow" aria-hidden="true"/g)).toHaveLength(3);
  });

  it('les dessins réservent leur place (largeur et hauteur d’origine) et ne sont posés qu’en pourcentage du cadre', () => {
    for (const product of UNBOXING.products) {
      expect(html).toContain(`width="${product.nameSize[0]}" height="${product.nameSize[1]}"`);
      expect(html).toContain(`width="${product.arrowSize[0]}" height="${product.arrowSize[1]}"`);
    }
    expect(html).toContain(`left:${UNBOXING.products[0]!.landscape.name.x}%`);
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

  it('les pièces sont posées au centre de leur position, avec rotation et miroirs pilotés par des variables', () => {
    const piece = rule(css, '.unboxing-piece {');
    expect(piece).toContain('position: absolute');
    expect(piece).toMatch(/translate\(-50%, -50%\) rotate\(var\(--r, 0deg\)\) scale\(calc\(var\(--fx, 1\) \* var\(--k, 1\)\), calc\(var\(--fy, 1\) \* var\(--k, 1\)\)\)/);
    // Le composant écrit bien ces variables.
    const component = read('src/components/shop/ScrollUnboxing.tsx');
    for (const variable of ["'--r'", "'--fx'", "'--fy'", "'--on'", "'--arrow'"]) expect(component, variable).toContain(variable);
  });

  it('le nom (lien) reçoit les clics ; le calque des étiquettes, lui, ne bloque pas le défilement ni l’image', () => {
    expect(rule(css, '.unboxing-tags {')).toContain('pointer-events: none');
    expect(rule(css, '.unboxing-name {')).toContain('pointer-events: auto');
  });

  it('« moins d’animations » : pas d’épinglage, coffret ouvert et étiquettes visibles', () => {
    const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduced).toMatch(/\.unboxing-stage\s*\{[^}]*position:\s*relative/);
    expect(reduced).toMatch(/\.unboxing-tag\[data-on='false'\]\s*\{\s*visibility:\s*visible/);
    expect(css).toMatch(/\.unboxing\[data-still\] \.unboxing-tag\[data-on='false'\]\s*\{\s*visibility:\s*visible/);
  });
});

// 9 déc. 2026 : la vidéo scroll driven est en PLEIN ÉCRAN sur ordinateur et sur téléphone (cadre = écran, image en « cover »).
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
    const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduced).toMatch(/\.unboxing-stage\s*\{[^}]*height:\s*100svh/);
    expect(css).toMatch(/\.unboxing\[data-still\] \.unboxing-stage\s*\{[^}]*height:\s*100svh/);
  });

  it('les étiquettes sont posées sur la « planche » : l’image entière telle que le canvas la dessine en cover (max écran / hauteur x format), centrée', () => {
    const art = rule(css, '.unboxing-art {');
    expect(art).toContain('width: max(100%, calc(100svh * var(--frame-ratio)))');
    expect(art).toContain('aspect-ratio: var(--frame-ratio)');
    expect(art).toMatch(/left:\s*50%;\s*top:\s*50%;\s*translate:\s*-50% -50%/);
    expect(css).toMatch(/\.unboxing-tag\s*\{[^}]*translate:\s*var\(--dx, 0px\) var\(--dy, 0px\)/);
    // Le format des images reste celui des vidéos : 16/9 sur ordinateur, 9/16 en portrait.
    expect(css).toContain('--frame-ratio: 1.7778');
    expect(css).toContain('--frame-ratio: 0.5625');
  });

  it('le rendu serveur place les étiquettes dans la planche, elle-même dans le cadre', () => {
    const html = renderToStaticMarkup(<ScrollUnboxing />);
    expect(html.indexOf('class="unboxing-frame"')).toBeGreaterThan(-1);
    expect(html.indexOf('class="unboxing-art"')).toBeGreaterThan(html.indexOf('class="unboxing-frame"'));
    expect(html.indexOf('class="unboxing-tags"')).toBeGreaterThan(html.indexOf('class="unboxing-art"'));
  });

  it('le composant recale les étiquettes rognées, les réduit de la part rognée et plafonne le canvas', () => {
    for (const piece of ['fitLabels', "'--dx'", "'--dy'", "'--k'", 'MAX_CANVAS_SIDE', 'LABEL_EDGE', 'fitRef.current()']) expect(component, piece).toContain(piece);
    // Le canvas est dessiné en « cover » (l'image remplit l'écran) et jamais plus grand que le plafond.
    expect(component).toContain('Math.max(canvas.width / image.naturalWidth, canvas.height / image.naturalHeight)');
    expect(component).toContain('MAX_CANVAS_SIDE / Math.max(1, box.width, box.height)');
  });

  it('la mesure ne reste pas dans l’écran de défilement : aucun overflow sur la scène, la piste ni la section (sinon l’épinglage disparaît)', () => {
    expect(css).not.toMatch(/\.unboxing(-stage|-track)?\s*\{[^}]*overflow/);
  });
});

describe('Cloudinary : séquence et étiquettes', () => {
  const previous = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  afterEach(() => {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
    else process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME = previous;
  });

  it('avec un nom de cloud : images et étiquettes pointent vers le même dossier meera/public/scroll', () => {
    process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME = 'demo';
    expect(cld(`${UNBOXING.basePath}/portrait/0001.webp`)).toBe('https://res.cloudinary.com/demo/image/upload/f_auto,q_auto/meera/public/scroll/portrait/0001');
    expect(cld(`${UNBOXING.basePath}/landscape/0120.webp`)).toBe('https://res.cloudinary.com/demo/image/upload/f_auto,q_auto/meera/public/scroll/landscape/0120');
    expect(cld(`${UNBOXING.labelsPath}/mousse-nom.webp`)).toBe('https://res.cloudinary.com/demo/image/upload/f_auto,q_auto/meera/public/scroll/etiquettes/mousse-nom');
  });

  it('sans nom de cloud (développement) : les fichiers de public/ sont servis tels quels', () => {
    delete process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
    expect(cld(`${UNBOXING.basePath}/portrait/0001.webp`)).toBe('/scroll/portrait/0001.webp');
    expect(cld(`${UNBOXING.labelsPath}/velvet-fleche.webp`)).toBe('/scroll/etiquettes/velvet-fleche.webp');
  });

  it('les étiquettes sont dans le dossier public/scroll, donc envoyées par `npm run media:sync -- --include scroll`', () => {
    expect(UNBOXING.labelsPath.startsWith(`${UNBOXING.basePath}/`)).toBe(true);
    expect(JSON.parse(read('config/cloudinary-media.json')).localOnly.some((entry: string) => `scroll/`.startsWith(entry) || entry.startsWith('scroll'))).toBe(false);
  });
});
