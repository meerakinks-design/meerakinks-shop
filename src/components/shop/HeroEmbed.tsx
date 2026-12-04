'use client';

import { useEffect, useState } from 'react';
import { embedUrl, type VideoLink } from '@/lib/video-link';

interface HeroEmbedProps {
  link: VideoLink;
  /** Image d'attente : l'affiche d'origine, visible tant que la vidéo n'a pas démarré (et pour toujours si le visiteur demande moins de mouvement). */
  poster: string;
  alt: string;
}

/**
 * Vidéo du héro venue d'une plateforme (YouTube, TikTok, Facebook, Vimeo) : lecture automatique, sans son, en boucle, sans commandes, qui remplit l'affiche
 * (le format est recadré comme `object-fit: cover`). L'affiche reste dessous et la vidéo apparaît en fondu quand elle est prête : si la plateforme est
 * lente ou bloquée, la page n'a pas de trou. Elle ne capte pas les clics. Si le visiteur a demandé de réduire les animations, elle n'est pas chargée.
 */
export function HeroEmbed({ link, poster, alt }: HeroEmbedProps) {
  const [ready, setReady] = useState(false);
  const [still, setStill] = useState(false);
  useEffect(() => {
    if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) setStill(true);
  }, []);
  const src = embedUrl(link, 'hero');
  return (
    <div className="hero-poster-img hero-poster-embed" role="img" aria-label={alt}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="hero-embed-poster" src={poster} alt="" />
      {src && !still && (
        <iframe
          className={`hero-embed-frame hero-embed-${link.orientation}`}
          data-ready={ready ? 'true' : 'false'}
          src={src}
          title={alt}
          loading="lazy"
          tabIndex={-1}
          aria-hidden="true"
          allow="autoplay; encrypted-media; picture-in-picture"
          referrerPolicy="strict-origin-when-cross-origin"
          sandbox="allow-scripts allow-same-origin allow-presentation"
          onLoad={() => setReady(true)}
        />
      )}
    </div>
  );
}
