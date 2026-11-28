'use client';

import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { cloudinaryResponsive } from '@/lib/cloudinary-url';
import { AUTOPLAY_INTERVAL_MS, INTERACTION_HOLD_MS, fitsWithoutScrolling, slideTarget } from '@/lib/shop/slider';

export interface TestimonialSlide {
  id: string;
  url: string;
  alt: string;
}

export interface TestimonialsLabels {
  region: string;
  previous: string;
  next: string;
  pause: string;
  play: string;
  /** Modèle avec {position} et {total} : « Témoignage {position} sur {total} ». */
  slide: string;
}

const WIDTHS = [360, 540, 720] as const;
const SIZES = '(min-width: 900px) 17.5rem, 72vw';

const Chevron = ({ direction }: { direction: 'left' | 'right' }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d={direction === 'left' ? 'm15 5-7 7 7 7' : 'm9 5 7 7-7 7'} />
  </svg>
);

/**
 * Captures d'écran de retours clients en slide : défilement automatique, flèches gauche et droite aux deux extrémités (le slide boucle),
 * balayage au doigt, flèches du clavier. Le défilement automatique s'arrête quand la visiteuse survole, touche ou navigue au clavier,
 * quand le slide n'est pas à l'écran, quand l'onglet est caché, quand « mouvement réduit » est demandé, et à tout moment avec le bouton Pause
 * (règle d'accessibilité : un contenu qui bouge seul doit pouvoir être arrêté).
 */
export function TestimonialsSlider({ items, labels }: { items: readonly TestimonialSlide[]; labels: TestimonialsLabels }) {
  const trackRef = useRef<HTMLUListElement>(null);
  const holdUntil = useRef(0);
  const [wantsPlay, setWantsPlay] = useState(true);
  const [hovering, setHovering] = useState(false);
  const [focusing, setFocusing] = useState(false);
  const [visible, setVisible] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [scrollable, setScrollable] = useState(items.length > 1);

  // Mouvement réduit : pas de lecture automatique, défilement sans animation.
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduceMotion(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  // Le slide n'avance que s'il est à l'écran.
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const observer = new IntersectionObserver((entries) => setVisible(entries.some((entry) => entry.isIntersecting)), { threshold: 0.25 });
    observer.observe(track);
    return () => observer.disconnect();
  }, []);

  // Les flèches n'existent que si tout ne tient pas déjà dans la largeur.
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const measure = () => setScrollable(!fitsWithoutScrolling(track));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(track);
    return () => observer.disconnect();
  }, [items.length]);

  const go = useCallback(
    (direction: 1 | -1) => {
      const track = trackRef.current;
      const first = track?.querySelector<HTMLElement>('.testi-slide');
      if (!track || !first) return;
      const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
      const left = slideTarget({ scrollLeft: track.scrollLeft, clientWidth: track.clientWidth, scrollWidth: track.scrollWidth, step: first.offsetWidth + gap }, direction);
      track.scrollTo({ left, behavior: reduceMotion ? 'auto' : 'smooth' });
    },
    [reduceMotion],
  );

  const hold = useCallback(() => {
    holdUntil.current = Date.now() + INTERACTION_HOLD_MS;
  }, []);

  const autoplay = wantsPlay && !hovering && !focusing && visible && !reduceMotion && scrollable;
  useEffect(() => {
    if (!autoplay) return;
    const timer = window.setInterval(() => {
      if (document.hidden || Date.now() < holdUntil.current) return;
      go(1);
    }, AUTOPLAY_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [autoplay, go]);

  function press(direction: 1 | -1) {
    hold();
    go(direction);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLUListElement>) {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') hold();
  }

  return (
    <div className="testi" role="group" aria-roledescription="carrousel" aria-label={labels.region}>
      <div className="testi-stage">
        {scrollable && (
          <button type="button" className="testi-btn testi-prev" aria-label={labels.previous} onClick={() => press(-1)}>
            <Chevron direction="left" />
          </button>
        )}
        <ul
          ref={trackRef}
          className="testi-track"
          // Contenu qui défile : atteignable au clavier (flèches gauche et droite).
          tabIndex={0}
          aria-live={autoplay ? 'off' : 'polite'}
          onMouseEnter={() => setHovering(true)}
          onMouseLeave={() => setHovering(false)}
          onFocus={() => setFocusing(true)}
          onBlur={() => setFocusing(false)}
          onTouchStart={hold}
          onWheel={hold}
          onKeyDown={handleKeyDown}
        >
          {items.map((item, index) => (
            <li key={item.id} className="testi-slide" role="group" aria-roledescription="diapositive" aria-label={labels.slide.replace('{position}', String(index + 1)).replace('{total}', String(items.length))}>
              <div className="testi-frame">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img {...cloudinaryResponsive(item.url, WIDTHS)} sizes={SIZES} alt={item.alt} width={405} height={720} loading="lazy" decoding="async" draggable={false} />
              </div>
            </li>
          ))}
        </ul>
        {scrollable && (
          <button type="button" className="testi-btn testi-next" aria-label={labels.next} onClick={() => press(1)}>
            <Chevron direction="right" />
          </button>
        )}
      </div>
      {scrollable && !reduceMotion && (
        <p className="testi-foot">
          <button type="button" className="btn btn-quiet testi-pause" aria-pressed={!wantsPlay} onClick={() => setWantsPlay((value) => !value)}>
            {wantsPlay ? labels.pause : labels.play}
          </button>
        </p>
      )}
    </div>
  );
}
