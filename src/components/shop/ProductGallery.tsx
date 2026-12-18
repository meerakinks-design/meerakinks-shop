'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ProductImage } from './ProductImage';
import { ProductZoom } from './ProductZoom';
import { SoldOutMark } from './StockNotice';

function Magnifier() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l5 5M11 8v6M8 11h6" />
    </svg>
  );
}

function Arrow({ direction }: { direction: 'prev' | 'next' }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={direction === 'prev' ? 'M19 12H5M11 6l-6 6 6 6' : 'M5 12h14M13 6l6 6-6 6'} />
    </svg>
  );
}

/**
 * Galerie balayable (cahier §4.3) : les photos défilent au doigt (défilement natif aimanté), avec flèches
 * précédent/suivant en surimpression et pastilles de position. La première photo est chargée en priorité (LCP).
 * Toucher une photo (ou la loupe en haut à droite) l'ouvre en grand dans le zoom (ProductZoom) pour voir le produit de près.
 */
export function ProductGallery({ images, name, soldOut = false }: { images: ReadonlyArray<{ url: string; alt: string }>; name: string; soldOut?: boolean }) {
  const trackRef = useRef<HTMLUListElement>(null);
  const frame = useRef(0);
  const [index, setIndex] = useState(0);
  const [zoomIndex, setZoomIndex] = useState<number | null>(null); // photo ouverte dans le zoom ; null = fermé
  const count = images.length;

  const goTo = useCallback(
    (target: number) => {
      const track = trackRef.current;
      if (!track || count < 2) return;
      const next = (target + count) % count; // boucle : après la dernière photo, retour à la première
      const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      track.scrollTo({ left: next * track.clientWidth, behavior: calm ? 'auto' : 'smooth' });
    },
    [count],
  );

  const handleScroll = useCallback(() => {
    if (frame.current) return;
    frame.current = window.requestAnimationFrame(() => {
      frame.current = 0;
      const track = trackRef.current;
      if (track && track.clientWidth > 0) setIndex(Math.round(track.scrollLeft / track.clientWidth));
    });
  }, []);

  useEffect(() => () => window.cancelAnimationFrame(frame.current), []);

  // À la fermeture du zoom, la galerie se met sur la dernière photo regardée.
  const closeZoom = () => {
    if (zoomIndex !== null && zoomIndex !== index) goTo(zoomIndex);
    setZoomIndex(null);
  };

  const slides = count > 0 ? images : [null];

  return (
    <div className={`gallery${soldOut ? ' is-sold-out' : ''}`} role="group" aria-roledescription="carrousel" aria-label={`Photos de ${name}`}>
      <div className="gallery-stage">
        {soldOut && <SoldOutMark />}
        <ul className="gallery-track" ref={trackRef} onScroll={handleScroll} tabIndex={count > 1 ? 0 : -1}>
          {slides.map((image, position) => (
            <li key={image?.url ?? 'placeholder'} className="gallery-slide" role="group" aria-roledescription="diapositive" aria-label={`Photo ${position + 1} sur ${slides.length}`}>
              {image ? (
                // Toucher la photo l'agrandit. Hors tabulation et masqué aux lecteurs d'écran : le bouton « Agrandir la photo » (loupe) est l'accès au clavier.
                <button type="button" className="gallery-zoom-hit" tabIndex={-1} aria-hidden="true" onClick={() => setZoomIndex(position)}>
                  <ProductImage image={image} sizes="(min-width: 900px) 50vw, 100vw" priority={position === 0} widths={[480, 720, 960, 1200]} />
                </button>
              ) : (
                <ProductImage image={image} sizes="(min-width: 900px) 50vw, 100vw" priority={position === 0} widths={[480, 720, 960, 1200]} />
              )}
            </li>
          ))}
        </ul>
        {count > 0 && (
          <button type="button" className="gallery-zoom-badge" onClick={() => setZoomIndex(Math.min(index, count - 1))} aria-label="Agrandir la photo pour voir le produit de près" aria-haspopup="dialog">
            <Magnifier />
          </button>
        )}
        {count > 1 && (
          <>
            <button type="button" className="gallery-arrow gallery-prev" onClick={() => goTo(index - 1)} aria-label="Photo précédente">
              <Arrow direction="prev" />
            </button>
            <button type="button" className="gallery-arrow gallery-next" onClick={() => goTo(index + 1)} aria-label="Photo suivante">
              <Arrow direction="next" />
            </button>
          </>
        )}
      </div>
      {count > 1 && (
        <div className="gallery-dots">
          {images.map((image, position) => (
            <button key={image.url} type="button" className="gallery-dot" aria-label={`Voir la photo ${position + 1} sur ${count}`} aria-current={position === index ? 'true' : undefined} onClick={() => goTo(position)} />
          ))}
        </div>
      )}
      {count > 0 && <ProductZoom images={images} name={name} open={zoomIndex !== null} index={zoomIndex ?? 0} onIndexChange={setZoomIndex} onClose={closeZoom} />}
    </div>
  );
}
