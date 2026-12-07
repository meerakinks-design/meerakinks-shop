'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import Spaghetti from '@/components/shop/Spaghetti';
import { UNBOXING } from '@/content/unboxing';
import { productPath } from '@/lib/constants/routes';
import { cld } from '@/lib/cloudinary-static';
import { prefersReducedMotion } from '@/lib/shop/motion';

/**
 * Coffret piloté par le scroll (voir docs/SCROLL-COFFRET.md). Une scène épinglée (`position: sticky`, sans GSAP : rien à enregistrer, rien
 * qui puisse casser avec Lenis) : le défilement de la page fait avancer une séquence d'images WebP tirées de la vidéo, dessinées sur un
 * canvas ; les trois cartes des soins apparaissent aux seuils `from` de src/content/unboxing.ts.
 *
 *  - Images : public/scroll/{portrait,landscape}/0001.webp… (scripts/extract-scroll-frames.sh), servies depuis Cloudinary si configuré.
 *    Le format suit l'orientation de l'écran. Les images se chargent par proximité avec la position de défilement : la première suffit à afficher la scène.
 *  - Sans image (404, fichier absent) : un décor CSS de secours (couvercle qui se soulève) suit la même progression.
 *  - « Moins d'animations » : pas d'épinglage, coffret ouvert (dernière image), cartes visibles.
 * Le texte (titre, cartes, liens) est dans le HTML dès le rendu serveur.
 */

type Kind = 'portrait' | 'landscape';
type Mode = 'loading' | 'frames' | 'fallback';
type Manifest = Partial<Record<Kind, { count: number; width: number; height: number }>>;

const DEFAULT_COUNT = 120;
const MAX_PARALLEL = 6;
const clamp = (value: number, min: number, max: number) => (value < min ? min : value > max ? max : value);
const ease = (value: number) => {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
};
const frameUrl = (kind: Kind, index: number) => cld(`${UNBOXING.basePath}/${kind}/${String(index + 1).padStart(4, '0')}.webp`);

export function ScrollUnboxing() {
  const trackRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hintRef = useRef<HTMLParagraphElement>(null);
  const cardRefs = useRef<(HTMLLIElement | null)[]>([]);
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
      stage.style.setProperty('--p', current.toFixed(4));
      if (hintRef.current) hintRef.current.style.opacity = String(1 - ease(current / 0.06));
      UNBOXING.products.forEach((product, position) => {
        const card = cardRefs.current[position];
        if (!card) return;
        const on = reduced ? 1 : ease((current - product.from) / 0.07);
        card.style.setProperty('--on', on.toFixed(3));
        card.dataset.on = on > 0.02 ? 'true' : 'false';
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

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const box = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(box.width * ratio));
      canvas.height = Math.max(1, Math.round(box.height * ratio));
      shown = -1;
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
            <div className="unboxing-decor" aria-hidden="true">
              <span className="unboxing-box">Meëra Kinks</span>
            </div>
            <p ref={hintRef} className="unboxing-hint">
              {UNBOXING.hint}
            </p>
            <ul className="unboxing-cards" aria-label="Les soins du coffret">
              {UNBOXING.products.map((product, position) => (
                <li
                  key={product.slug}
                  ref={(element) => {
                    cardRefs.current[position] = element;
                  }}
                  className="unboxing-card"
                >
                  <Link href={productPath(product.slug)}>
                    <b>{product.name}</b>
                    <span>{product.size}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div className="unboxing-progress" aria-hidden="true">
            <i />
          </div>
        </div>
      </div>
    </section>
  );
}
