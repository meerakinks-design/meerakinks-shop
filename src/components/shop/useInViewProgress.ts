'use client';

import { useEffect, useRef, useState } from 'react';
import { clamp01 } from '@/lib/shop/count-up';

/**
 * Avance un temps `t` de 0 à 1 (une seule fois) quand l'élément arrive à l'écran au défilement.
 *  - Rendu serveur, sans JavaScript, robot ou lecteur d'écran : `t = 1`, donc le chiffre FINAL est dans le HTML (rien à attendre).
 *  - Un élément déjà visible au chargement n'est pas rejoué (aucun clignotement) ; un élément encore sous la ligne des 85 % de l'écran
 *    est remis à 0 puis joué à son arrivée (même règle que l'effet « spaghetti » des titres).
 *  - Mouvement réduit demandé : `t` reste à 1, aucune animation.
 * `delayMs` décale le départ (pour étager plusieurs compteurs côte à côte).
 */
export function useInViewProgress<T extends HTMLElement>(durationMs: number, delayMs = 0) {
  const ref = useRef<T>(null);
  const [t, setT] = useState(1);

  useEffect(() => {
    const element = ref.current;
    if (!element || typeof IntersectionObserver === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (element.getBoundingClientRect().top < window.innerHeight * 0.85) return; // déjà à l'écran : on laisse le chiffre final

    setT(0);
    let frame = 0;
    let timer = 0;
    const play = () => {
      const start = performance.now();
      const tick = (now: number) => {
        const next = clamp01((now - start) / durationMs);
        setT(next);
        if (next < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    };
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        timer = window.setTimeout(play, delayMs);
      },
      { rootMargin: '0px 0px -15% 0px', threshold: 0.2 },
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, [durationMs, delayMs]);

  return { ref, t };
}
