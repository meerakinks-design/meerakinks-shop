'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import Spaghetti from '@/components/shop/Spaghetti';
import { UNBOXING } from '@/content/unboxing';
import { cld } from '@/lib/cloudinary-static';
import { prefersReducedMotion } from '@/lib/shop/motion';

/**
 * Coffret piloté par le scroll (voir docs/SCROLL-COFFRET.md). Une scène épinglée (`position: sticky`, sans GSAP : rien à enregistrer, rien
 * qui puisse casser avec Lenis) : le défilement de la page fait avancer une séquence d'images WebP tirées de la vidéo, dessinées sur un
 * canvas. Rien n'est posé par-dessus l'image (13 déc. 2026 : plus de noms de soins ni de flèches) : seulement la vidéo, image par image.
 *
 *  - Images : public/scroll/<version>/{portrait,landscape}/0001.webp… + manifest.json (<version> = UNBOXING.version : un dossier NEUF à chaque nouvelle vidéo) (scripts/extract-scroll-frames.sh), LUES DEPUIS CLOUDINARY via `cld()`,
 *    avec secours sur les fichiers de public/scroll (à garder dans le dépôt)
 *    (`npm run media:sync -- --include scroll`). Le format suit l'orientation de l'écran. Les images se chargent par proximité avec la position
 *    de défilement : la première suffit à afficher la scène. `?v=` (UNBOXING.version) évite qu'un navigateur garde les images de l'ancienne vidéo.
 *  - PLEIN ÉCRAN (ordinateur et téléphone) : le cadre couvre toute la scène (l'image est dessinée en « cover » : elle remplit l'écran, le surplus est rogné).
 *  - Pendant le chargement : l'espace reste VIDE (aucun dessin de remplacement). Sans image du tout (404) : la section est masquée.
 *  - « Moins d'animations » : pas d'épinglage, coffret ouvert (dernière image).
 * Le titre est dans le HTML dès le rendu serveur.
 */

type Kind = 'portrait' | 'landscape';
type Mode = 'loading' | 'frames' | 'fallback';
type Manifest = Partial<Record<Kind, { count: number; width: number; height: number }>>;

const MAX_PARALLEL = 6;
// Plein écran : le canvas ne dépasse pas cette taille (en pixels, sur son grand côté). Les images de la vidéo sont bien plus petites : au-delà, on dessine plus pour rien.
const MAX_CANVAS_SIDE = 1920;
const clamp = (value: number, min: number, max: number) => (value < min ? min : value > max ? max : value);
const ease = (value: number) => {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
};
const frameUrl = (kind: Kind, index: number) => `${cld(`${UNBOXING.basePath}/${kind}/${String(index + 1).padStart(4, '0')}.webp`)}?v=${UNBOXING.version}`;
/** Secours : le même fichier servi par le site (public/scroll), quand Cloudinary ne l'a pas sous ce nom. */
const siteFrameUrl = (kind: Kind, index: number) => `${UNBOXING.basePath}/${kind}/${String(index + 1).padStart(4, '0')}.webp?v=${UNBOXING.version}`;

export function ScrollUnboxing() {
  const trackRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hintRef = useRef<HTMLParagraphElement>(null);
  const [mode, setMode] = useState<Mode>('loading');
  const [still, setStill] = useState(false);

  useEffect(() => {
    const track = trackRef.current;
    const stage = stageRef.current;
    const canvas = canvasRef.current;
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
    let count: number = UNBOXING.frames[kind];
    // UNE seule source par série, décidée sur la première image : Cloudinary, sinon le site. Jamais un mélange des deux
    // (une image venue de Cloudinary et la suivante du site pouvaient appartenir à deux vidéos différentes).
    let fromSite = false;
    let firstSettled = false; // la première image a répondu : les autres peuvent partir
    let retried = new Set<number>();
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
      context.clearRect(0, 0, canvas.width, canvas.height); // jamais deux images superposées
      context.imageSmoothingQuality = 'high';
      context.drawImage(image, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
      shown = index;
    };

    const frameIndex = () => Math.round(clamp(current, 0, 1) * (count - 1));

    const render = () => {
      if (hintRef.current) hintRef.current.style.opacity = String(1 - ease(current / 0.06));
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

    const resize = () => {
      const box = canvas.getBoundingClientRect();
      const ratio = Math.min(window.devicePixelRatio || 1, 2, MAX_CANVAS_SIDE / Math.max(1, box.width, box.height));
      canvas.width = Math.max(1, Math.round(box.width * ratio));
      canvas.height = Math.max(1, Math.round(box.height * ratio));
      shown = -1;
      onScroll();
      render();
    };

    // Chargement : l'image la plus proche de la position courante d'abord, six requêtes à la fois.
    const pump = (token: number) => {
      while (alive && token === generation && inflight < MAX_PARALLEL) {
        // Tant que la première image n'a pas répondu, rien d'autre n'est demandé : c'est elle qui choisit la source de toute la série.
        if (requested.has(0) && !firstSettled) return;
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
      const url = fromSite ? siteFrameUrl(kind, index) : frameUrl(kind, index);
      const image = new Image();
      image.decoding = 'async';
      image.onload = () => {
        inflight -= 1;
        if (!alive || token !== generation) return;
        frames[index] = image;
        if (index === 0) {
          firstSettled = true;
          setMode('frames');
        }
        shown = -1; // une image de plus peut être plus proche de la position courante : on redessine
        render();
        pump(token);
      };
      image.onerror = () => {
        inflight -= 1;
        if (!alive || token !== generation) return;
        if (index === 0) {
          // Cloudinary n'a pas la première image : toute la série sera lue sur le site (public/scroll/<version>).
          if (!fromSite) {
            fromSite = true;
            load(0, token);
            return;
          }
          // Pas même sur le site : la section est masquée.
          firstSettled = true;
          setMode('fallback');
          return;
        }
        // Une autre image : un seul nouvel essai au même endroit (coupure passagère), puis on la saute (l'image chargée la plus proche est dessinée).
        if (!retried.has(index)) {
          retried.add(index);
          load(index, token);
          return;
        }
        pump(token);
      };
      image.src = url;
    };

    const start = () => {
      generation += 1;
      frames = [];
      requested = new Set();
      retried = new Set();
      fromSite = false;
      firstSettled = false;
      inflight = 0;
      shown = -1;
      count = manifest?.[kind]?.count && manifest[kind]!.count > 1 ? manifest[kind]!.count : UNBOXING.frames[kind];
      pump(generation);
    };

    const onOrientation = () => {
      const next: Kind = portrait.matches ? 'portrait' : 'landscape';
      if (next === kind) return;
      kind = next;
      start();
      requestAnimationFrame(resize);
    };

    // Le manifest donne le nombre d'images de chaque série ; s'il manque, on prend UNBOXING.frames.
    fetch(`${UNBOXING.basePath}/manifest.json?v=${UNBOXING.version}`)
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
      generation += 1;
      if (raf) cancelAnimationFrame(raf);
      observer?.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      portrait.removeEventListener('change', onOrientation);
    };
  }, []);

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
          </div>
        </div>
      </div>
    </section>
  );
}
