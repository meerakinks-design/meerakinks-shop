'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { SCROLL_DEAD_ZONE, approach, copiesNeeded, laneSign, targetSpeed, wrap, type ScrollDirection } from '@/lib/shop/kinetic-loop';

interface VoicesRegionProps {
  label: string;
  /** Les trois pistes (cartes déjà rendues par le serveur). Le HTML du serveur contient chaque carte UNE seule fois ; les copies de la boucle naissent dans le navigateur. */
  lanes: readonly (readonly ReactNode[])[];
  controls?: { pause: string; play: string };
}

/**
 * Boucle cinétique des retours écrits (7 déc. 2026). Trois pistes : colonnes verticales sur ordinateur (≥ 900 px), lignes horizontales sur téléphone.
 * Chaque piste tourne en boucle sans fin (son contenu est répété, puis remis à zéro sans saut) ; les pistes 1 et 3 vont dans un sens, la piste du milieu dans
 * l'autre, et tout s'inverse quand la page change de sens (voir lib/shop/kinetic-loop.ts). La vitesse suit celle du défilement : le sens et l'élan sont lus
 * sur la position de la page, déjà lissée par Lenis (SmoothScroll) : image par image, comme le logo du pied de page.
 * Elle s'arrête quand les retours sont survolés à la souris ou prise au clavier, par le bouton, hors de l'écran, onglet caché, et n'existe pas du tout si
 * « moins d'animations » est demandé : la mise en page reste alors à l'arrêt (voir testimonials.css).
 */
export function VoicesRegion({ label, lanes, controls }: VoicesRegionProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [looping, setLooping] = useState(false);
  const [copies, setCopies] = useState(1);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  pausedRef.current = paused;

  // Active la boucle dans le navigateur, sauf demande de « moins d'animations » (qui peut aussi changer en cours de route).
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      setLooping(!reduce.matches);
      setCopies(reduce.matches ? 1 : (current) => Math.max(2, current));
    };
    sync();
    reduce.addEventListener('change', sync);
    return () => reduce.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!looping || !root) return undefined;
    const laneElements = Array.from(root.querySelectorAll<HTMLElement>('.voices-lane'));
    const tracks = laneElements.map((lane) => lane.querySelector<HTMLElement>('.voices-track'));
    const desktop = window.matchMedia('(min-width: 900px)');
    const lengths = laneElements.map(() => 0);
    const positions = laneElements.map(() => 0);
    const speeds = laneElements.map(() => 0);
    let frame = 0;
    let last = 0;
    let lastY = window.scrollY;
    let direction: ScrollDirection = 1; // on arrive sur la section en descendant
    let pageSpeed = 0;
    let visible = false;
    let hovered = false;
    let focused = false;

    // Longueur d'un tour = écart entre le début de deux copies voisines (l'espace entre les cartes y est compris).
    const measure = () => {
      const vertical = desktop.matches;
      let needed = 2;
      laneElements.forEach((lane, index) => {
        const lists = tracks[index]?.children;
        const first = lists?.[0]?.getBoundingClientRect();
        const second = lists?.[1]?.getBoundingClientRect();
        lengths[index] = first && second ? (vertical ? second.top - first.top : second.left - first.left) : 0;
        needed = Math.max(needed, copiesNeeded(vertical ? lane.clientHeight : lane.clientWidth, lengths[index]!));
      });
      setCopies((current) => (needed > current ? needed : current));
    };

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (last === 0) {
        last = now;
        lastY = window.scrollY;
        return;
      }
      const seconds = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (seconds <= 0) return;
      const y = window.scrollY;
      const delta = y - lastY;
      lastY = y;
      if (Math.abs(delta) > SCROLL_DEAD_ZONE) direction = delta > 0 ? 1 : -1;
      pageSpeed = approach(pageSpeed, Math.abs(delta) / seconds, seconds, 0.15);
      const stopped = pausedRef.current || hovered || focused;
      const vertical = desktop.matches;
      tracks.forEach((track, index) => {
        const length = lengths[index]!;
        if (!track || length <= 0) return;
        speeds[index] = approach(speeds[index]!, stopped ? 0 : targetSpeed(laneSign(index, direction), pageSpeed), seconds);
        positions[index] = wrap(positions[index]! + speeds[index]! * seconds, length);
        const offset = -positions[index]!;
        track.style.transform = vertical ? `translate3d(0, ${offset}px, 0)` : `translate3d(${offset}px, 0, 0)`;
      });
    };

    // Ne tourne que lorsque la zone est à l'écran et l'onglet visible : aucun calcul pour rien.
    const sync = () => {
      const run = visible && !document.hidden;
      if (run && !frame) {
        last = 0;
        frame = requestAnimationFrame(tick);
      } else if (!run && frame) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    };
    const intersection = new IntersectionObserver((entries) => {
      visible = entries.some((entry) => entry.isIntersecting);
      sync();
    });
    intersection.observe(root);

    const onPointerEnter = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') hovered = true;
    };
    const onPointerLeave = () => {
      hovered = false;
    };
    const onFocusIn = (event: FocusEvent) => {
      // Seulement le clavier : un simple clic dans la zone ne doit pas l'arrêter pour de bon.
      focused = (event.target as HTMLElement).matches(':focus-visible');
    };
    const onFocusOut = () => {
      focused = false;
    };
    // Le survol ne compte que sur les retours : le bouton « Lecture » est à côté, pas dedans, sinon il resterait sans effet tant que la souris est dessus.
    const windowElement = root.querySelector<HTMLElement>('.voices-window') ?? root;
    windowElement.addEventListener('pointerenter', onPointerEnter);
    windowElement.addEventListener('pointerleave', onPointerLeave);
    root.addEventListener('focusin', onFocusIn);
    root.addEventListener('focusout', onFocusOut);
    document.addEventListener('visibilitychange', sync);

    // Changement d'axe (rotation de l'écran, fenêtre redimensionnée) : on repart de zéro dans la bonne direction.
    const onBreakpoint = () => {
      positions.fill(0);
      speeds.fill(0);
      tracks.forEach((track) => track && (track.style.transform = ''));
      measure();
    };
    desktop.addEventListener('change', onBreakpoint);

    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(root);
    tracks.forEach((track) => track && resize.observe(track)); // une image ou une police qui arrive change la hauteur d'une carte, donc la longueur d'un tour
    void document.fonts?.ready.then(measure);

    return () => {
      cancelAnimationFrame(frame);
      intersection.disconnect();
      resize.disconnect();
      windowElement.removeEventListener('pointerenter', onPointerEnter);
      windowElement.removeEventListener('pointerleave', onPointerLeave);
      root.removeEventListener('focusin', onFocusIn);
      root.removeEventListener('focusout', onFocusOut);
      document.removeEventListener('visibilitychange', sync);
      desktop.removeEventListener('change', onBreakpoint);
      tracks.forEach((track) => track && (track.style.transform = ''));
    };
  }, [looping]);

  return (
    <div ref={rootRef} className="voices" role="region" aria-label={label} tabIndex={0} data-loop={looping ? 'on' : 'off'}>
      <div className="voices-window">
        {lanes.map((items, lane) => (
          <div key={lane} className="voices-lane" data-lane={lane}>
            <div className="voices-track">
              {Array.from({ length: copies }, (_, copy) => (
                // Les copies servent seulement à boucler : cachées aux lecteurs d'écran, qui lisent chaque retour une fois.
                <ul key={copy} className="voices-list" {...(copy > 0 ? { 'aria-hidden': true } : {})}>
                  {items}
                </ul>
              ))}
            </div>
          </div>
        ))}
      </div>
      {looping && controls && (
        <p className="voices-controls">
          <button type="button" className="btn btn-quiet testi-pause" aria-pressed={paused} onClick={() => setPaused((value) => !value)}>
            {paused ? controls.play : controls.pause}
          </button>
        </p>
      )}
    </div>
  );
}
