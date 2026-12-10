'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import Spaghetti from '@/components/shop/Spaghetti';
import { UNBOXING, type LabelPiece } from '@/content/unboxing';
import { productPath } from '@/lib/constants/routes';
import { cld } from '@/lib/cloudinary-static';
import { prefersReducedMotion } from '@/lib/shop/motion';

/**
 * Coffret piloté par le scroll (voir docs/SCROLL-COFFRET.md). Une scène épinglée (`position: sticky`, sans GSAP : rien à enregistrer, rien
 * qui puisse casser avec Lenis) : le défilement de la page fait avancer une séquence d'images WebP tirées de la vidéo, dessinées sur un
 * canvas. Une fois le coffret ouvert, le nom de chaque soin (dessiné par la marque, détouré) apparaît par-dessus l'image avec sa flèche
 * qui pointe le produit, aux seuils `from` de src/content/unboxing.ts. Chaque nom mène à la fiche du soin.
 *
 *  - Images : public/scroll/{portrait,landscape}/0001.webp… + manifest.json (scripts/extract-scroll-frames.sh), servies depuis Cloudinary si configuré
 *    (`cld()`). Le format suit l'orientation de l'écran. Les images se chargent par proximité avec la position de défilement : la première suffit à afficher la scène.
 *  - PLEIN ÉCRAN (9 déc. 2026, ordinateur et téléphone) : le cadre couvre toute la scène (`object-fit: cover` : l'image remplit l'écran, le surplus est rogné).
 *    Les étiquettes sont placées en % de l'IMAGE entière (la « planche » `.unboxing-art`, qui déborde de l'écran quand le format diffère), donc elles restent
 *    sur leur produit ; `fitLabels` ramène dans la zone visible (sous l'en-tête, hors des bords) celles que le rognage repousserait dehors.
 *  - Étiquettes : public/scroll/etiquettes/<soin>-nom.webp et -fleche.webp (aussi via `cld()`), placées en % de l'image (positions par format dans
 *    src/content/unboxing.ts).
 *  - Pendant le chargement : l'espace reste VIDE (aucun dessin de remplacement). Sans image du tout (404) : la section est masquée.
 *  - « Moins d'animations » : pas d'épinglage, coffret ouvert (dernière image), étiquettes visibles.
 * Le texte (titre, liens vers les fiches) est dans le HTML dès le rendu serveur.
 */

type Kind = 'portrait' | 'landscape';
type Mode = 'loading' | 'frames' | 'fallback';
type Manifest = Partial<Record<Kind, { count: number; width: number; height: number }>>;

const DEFAULT_COUNT = 120;
const MAX_PARALLEL = 6;
// Plein écran : le canvas ne dépasse pas cette taille (en pixels, sur son grand côté). Les images de la vidéo sont bien plus petites : au-delà, on dessine plus pour rien.
const MAX_CANVAS_SIDE = 1920;
// Marge (px) gardée entre une étiquette et le bord de l'écran quand le recadrage plein écran la repousse.
const LABEL_EDGE = 12;
const clamp = (value: number, min: number, max: number) => (value < min ? min : value > max ? max : value);
const ease = (value: number) => {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
};
const frameUrl = (kind: Kind, index: number) => cld(`${UNBOXING.basePath}/${kind}/${String(index + 1).padStart(4, '0')}.webp`);
// Position, taille, rotation et miroirs d'une pièce d'étiquette (variables lues par unboxing.css).
const pieceStyle = (piece: LabelPiece) =>
  ({ left: `${piece.x}%`, top: `${piece.y}%`, width: `${piece.w}%`, '--r': `${piece.r ?? 0}deg`, '--fx': piece.flipX ? -1 : 1, '--fy': piece.flipY ? -1 : 1 }) as CSSProperties;

export function ScrollUnboxing() {
  const trackRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const artRef = useRef<HTMLDivElement>(null);
  const hintRef = useRef<HTMLParagraphElement>(null);
  const tagRefs = useRef<(HTMLLIElement | null)[]>([]);
  const fitRef = useRef<() => void>(() => {});
  const [mode, setMode] = useState<Mode>('loading');
  const [still, setStill] = useState(false);
  // Format affiché : il choisit la série d'images ET la position des étiquettes (le serveur démarre en paysage ; rien n'est visible avant la première image).
  const [orientation, setOrientation] = useState<Kind>('landscape');

  useEffect(() => {
    const track = trackRef.current;
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    const art = artRef.current;
    const context = canvas?.getContext('2d');
    if (!track || !stage || !canvas || !context) {
      setMode('fallback');
      return;
    }

    const reduced = prefersReducedMotion();
    setStill(reduced);
    const portrait = window.matchMedia('(orientation: portrait)');

    let alive = true;
    let kind: Kind = portrait.matches ? 'portrait' : 'landscape';
    setOrientation(kind);
    let count = DEFAULT_COUNT;
    let manifest: Manifest | null = null;
    let frames: (HTMLImageElement | undefined)[] = [];
    let requested = new Set<number>();
    let inflight = 0;
    let shown = -1;
    let target = 0;
    let current = 0;
    let raf = 0;
    let generation = 0;

    const nearestLoaded = (index: number) => {
      for (let distance = 0; distance < count; distance += 1) {
        if (index - distance >= 0 && frames[index - distance]) return index - distance;
        if (index + distance < count && frames[index + distance]) return index + distance;
      }
      return -1;
    };

    const draw = (index: number) => {
      const found = nearestLoaded(index);
      const image = found >= 0 ? frames[found] : undefined;
      if (!image || canvas.width === 0) return;
      const scale = Math.max(canvas.width / image.naturalWidth, canvas.height / image.naturalHeight);
      const width = image.naturalWidth * scale;
      const height = image.naturalHeight * scale;
      context.imageSmoothingQuality = 'high';
      context.drawImage(image, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
      shown = index;
    };

    const frameIndex = () => Math.round(clamp(current, 0, 1) * (count - 1));

    const render = () => {
      if (hintRef.current) hintRef.current.style.opacity = String(1 - ease(current / 0.06));
      UNBOXING.products.forEach((product, position) => {
        const tag = tagRefs.current[position];
        if (!tag) return;
        // Le nom apparaît à `from`, sa flèche le suit un peu après (elle « désigne » le soin une fois son nom lu).
        const name = reduced ? 1 : ease((current - product.from) / 0.06);
        const arrow = reduced ? 1 : ease((current - product.from - 0.03) / 0.06);
        tag.style.setProperty('--on', name.toFixed(3));
        tag.style.setProperty('--arrow', arrow.toFixed(3));
        tag.dataset.on = name > 0.02 ? 'true' : 'false';
      });
      const index = frameIndex();
      if (index !== shown) draw(index);
    };

    const progress = () => {
      const rect = track.getBoundingClientRect();
      const range = Math.max(1, rect.height - stage.clientHeight);
      return clamp(-rect.top / range, 0, 1);
    };

    const tick = () => {
      raf = 0;
      const gap = target - current;
      current = reduced || Math.abs(gap) < 0.0006 ? target : current + gap * 0.28;
      render();
      if (current !== target) raf = requestAnimationFrame(tick);
    };
    const wake = () => {
      if (!raf) raf = requestAnimationFrame(tick);
    };
    const onScroll = () => {
      target = reduced ? 1 : progress();
      wake();
    };

    // Plein écran : une étiquette posée près du bord de l'image peut tomber hors de l'écran quand l'image est rognée (fenêtre très large ou très haute).
    // On la décale (avec sa flèche) juste assez pour qu'elle reste lisible : sous l'en-tête, à l'écart des bords. Mesuré au redimensionnement seulement.
    const shift = (low: number, high: number, min: number, max: number) => (high - low >= max - min || low < min ? min - low : high > max ? max - high : 0);
    const fitLabels = () => {
      // Taille des étiquettes : l'image déborde de l'écran quand les formats diffèrent ; on réduit les étiquettes de la part rognée (jamais plus grandes que prévu),
      // pour qu'elles gardent à l'écran la taille pour laquelle elles ont été dessinées et ne se chevauchent pas quand les bords sont rognés. Centres inchangés (sur les produits).
      if (art && art.offsetWidth > 0 && art.offsetHeight > 0) {
        const keep = Math.min(1, stage.clientWidth / art.offsetWidth, stage.clientHeight / art.offsetHeight);
        art.style.setProperty('--k', keep.toFixed(3));
      }
      const bounds = stage.getBoundingClientRect();
      const style = window.getComputedStyle(stage);
      const safe = {
        left: bounds.left + LABEL_EDGE,
        right: bounds.right - LABEL_EDGE,
        top: bounds.top + (parseFloat(style.paddingTop) || 0), // sous l'en-tête
        bottom: bounds.bottom - Math.max(LABEL_EDGE, parseFloat(style.paddingBottom) || 0),
      };
      tagRefs.current.forEach((tag) => {
        if (!tag) return;
        tag.style.setProperty('--dx', '0px');
        tag.style.setProperty('--dy', '0px');
        let left = Infinity;
        let top = Infinity;
        let right = -Infinity;
        let bottom = -Infinity;
        tag.querySelectorAll('.unboxing-piece').forEach((piece) => {
          const box = piece.getBoundingClientRect();
          left = Math.min(left, box.left);
          top = Math.min(top, box.top);
          right = Math.max(right, box.right);
          bottom = Math.max(bottom, box.bottom);
        });
        if (!Number.isFinite(left) || bounds.width === 0) return;
        tag.style.setProperty('--dx', `${shift(left, right, safe.left, safe.right).toFixed(1)}px`);
        tag.style.setProperty('--dy', `${shift(top, bottom, safe.top, safe.bottom).toFixed(1)}px`);
      });
    };
    fitRef.current = fitLabels;

    const resize = () => {
      const box = canvas.getBoundingClientRect();
      const ratio = Math.min(window.devicePixelRatio || 1, 2, MAX_CANVAS_SIDE / Math.max(1, box.width, box.height));
      canvas.width = Math.max(1, Math.round(box.width * ratio));
      canvas.height = Math.max(1, Math.round(box.height * ratio));
      shown = -1;
      fitLabels();
      onScroll();
      render();
    };

    // Chargement : l'image la plus proche de la position courante d'abord, six requêtes à la fois.
    const pump = (token: number) => {
      while (alive && token === generation && inflight < MAX_PARALLEL) {
        const wanted = frameIndex();
        let next = -1;
        if (!requested.has(0)) next = 0;
        else {
          for (let distance = 0; distance < count; distance += 1) {
            if (wanted + distance < count && !requested.has(wanted + distance)) {
              next = wanted + distance;
              break;
            }
            if (wanted - distance >= 0 && !requested.has(wanted - distance)) {
              next = wanted - distance;
              break;
            }
          }
        }
        if (next < 0) return;
        load(next, token);
      }
    };
    const load = (index: number, token: number) => {
      requested.add(index);
      inflight += 1;
      const image = new Image();
      image.decoding = 'async';
      image.onload = () => {
        inflight -= 1;
        if (!alive || token !== generation) return;
        frames[index] = image;
        if (index === 0) setMode('frames');
        shown = -1; // une image de plus peut être plus proche de la position courante : on redessine
        render();
        pump(token);
      };
      image.onerror = () => {
        inflight -= 1;
        if (!alive || token !== generation) return;
        // Pas même la première image : le décor de secours prend le relais.
        if (index === 0) setMode('fallback');
        else pump(token);
      };
      image.src = frameUrl(kind, index);
    };

    const start = () => {
      generation += 1;
      frames = [];
      requested = new Set();
      inflight = 0;
      shown = -1;
      count = manifest?.[kind]?.count && manifest[kind]!.count > 1 ? manifest[kind]!.count : DEFAULT_COUNT;
      pump(generation);
    };

    const onOrientation = () => {
      const next: Kind = portrait.matches ? 'portrait' : 'landscape';
      if (next === kind) return;
      kind = next;
      setOrientation(next);
      start();
      requestAnimationFrame(resize);
    };

    // Le manifest donne le nombre d'images ; s'il manque, on part sur 120 (valeur de scripts/extract-scroll-frames.sh à 12 i/s sur 10 s).
    fetch(`${UNBOXING.basePath}/manifest.json`)
      .then((response) => (response.ok ? (response.json() as Promise<Manifest>) : null))
      .catch(() => null)
      .then((data) => {
        if (!alive) return;
        manifest = data;
        start();
      });

    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    observer?.observe(canvas);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    portrait.addEventListener('change', onOrientation);
    resize();

    return () => {
      alive = false;
      fitRef.current = () => {};
      generation += 1;
      if (raf) cancelAnimationFrame(raf);
      observer?.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      portrait.removeEventListener('change', onOrientation);
    };
  }, []);

  // Le format affiché change les positions des étiquettes : on les recale une fois la nouvelle mise en page posée.
  useEffect(() => {
    fitRef.current();
  }, [orientation, mode]);

  return (
    <section id="coffret" className="section unboxing" aria-labelledby="unboxing-title" data-mode={mode} data-still={still ? '' : undefined}>
      <div className="container">
        <Spaghetti as="h2" id="unboxing-title" ghost={UNBOXING.titleGhost}>
          {UNBOXING.title}
        </Spaghetti>
      </div>
      <div ref={trackRef} className="unboxing-track" style={{ '--screens': UNBOXING.scrollScreens } as CSSProperties}>
        <div ref={stageRef} className="unboxing-stage">
          <div className="unboxing-frame">
            <canvas ref={canvasRef} className="unboxing-canvas" role="img" aria-label={UNBOXING.alt} />
            <p ref={hintRef} className="unboxing-hint">
              {UNBOXING.hint}
            </p>
            <div ref={artRef} className="unboxing-art">
              <ul className="unboxing-tags" aria-label="Les soins du coffret">
                {UNBOXING.products.map((product, position) => {
                  const layout = product[orientation];
                  return (
                    <li
                      key={product.slug}
                      ref={(element) => {
                        tagRefs.current[position] = element;
                      }}
                      className="unboxing-tag"
                    >
                      {/* Le nom dessiné est le lien vers la fiche ; le nom lu par les lecteurs d'écran est dans aria-label. */}
                      <Link className="unboxing-piece unboxing-name" href={productPath(product.slug)} aria-label={`${product.name}, ${product.size}`} style={pieceStyle(layout.name)}>
                        <img src={cld(`${UNBOXING.labelsPath}/${product.file}-nom.webp`)} alt="" width={product.nameSize[0]} height={product.nameSize[1]} decoding="async" draggable={false} />
                      </Link>
                      <span className="unboxing-piece unboxing-arrow" aria-hidden="true" style={pieceStyle(layout.arrow)}>
                        <img src={cld(`${UNBOXING.labelsPath}/${product.file}-fleche.webp`)} alt="" width={product.arrowSize[0]} height={product.arrowSize[1]} decoding="async" draggable={false} />
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
