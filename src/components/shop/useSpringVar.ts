'use client';

import { useCallback, useEffect, useRef } from 'react';
import { isSpringSettled, stepSpring, type SpringState } from '@/lib/shop/spring';

/**
 * Anime une variable CSS (`--p`, de 0 = fermé à 1 = ouvert, avec un léger rebond) sur l'élément `ref`, sans re-rendu React :
 * le CSS lit `--p` pour calculer les largeurs des formes « gooey ». Demande de réduire les animations : la valeur saute à la cible.
 */
export function useSpringVar<T extends HTMLElement>(cssVar = '--p') {
  const ref = useRef<T>(null);
  const state = useRef<SpringState>({ value: 0, velocity: 0 });
  const target = useRef(0);
  const frame = useRef(0);

  const write = useCallback(() => {
    ref.current?.style.setProperty(cssVar, String(Math.round(state.current.value * 1000) / 1000));
  }, [cssVar]);

  const tick = useCallback(() => {
    state.current = stepSpring(state.current, target.current);
    if (isSpringSettled(state.current, target.current)) {
      state.current = { value: target.current, velocity: 0 };
      frame.current = 0;
    } else {
      frame.current = requestAnimationFrame(tick);
    }
    write();
  }, [write]);

  /** Va vers la cible en s'animant. */
  const to = useCallback(
    (next: number) => {
      target.current = next;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        state.current = { value: next, velocity: 0 };
        write();
        return;
      }
      if (frame.current === 0) frame.current = requestAnimationFrame(tick);
    },
    [tick, write],
  );

  /** Saute à la valeur, sans animation (premier affichage). */
  const snap = useCallback(
    (next: number) => {
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      target.current = next;
      state.current = { value: next, velocity: 0 };
      write();
    },
    [write],
  );

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  return { ref, to, snap };
}
