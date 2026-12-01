'use client';

import { useEffect, useRef } from 'react';

interface HeroVideoProps {
  src: string;
  poster: string;
  alt: string;
}

/**
 * Courte vidéo du héro : lecture automatique, sans son, en boucle (c'est la seule façon d'autoriser la lecture automatique sur téléphone).
 * Si le visiteur a demandé de réduire les animations, la vidéo reste sur son image d'attente et ne démarre pas ; elle ne capte pas les clics.
 */
export function HeroVideo({ src, poster, alt }: HeroVideoProps) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video || typeof window.matchMedia !== 'function') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) video.pause();
  }, []);
  return (
    <video ref={ref} className="hero-poster-img hero-poster-video" src={src} poster={poster} aria-label={alt} autoPlay muted loop playsInline preload="auto" />
  );
}
