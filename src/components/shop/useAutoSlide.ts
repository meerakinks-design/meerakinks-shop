'use client';

import { useEffect, type RefObject } from 'react';
import { AUTOPLAY_INTERVAL_MS, INTERACTION_HOLD_MS, slideTarget } from '@/lib/shop/slider';

/**
 * Fait avancer toute seule, toutes les 4 s, une rangée de cartes qui se balaie au doigt (téléphone et petite tablette uniquement).
 * Elle s'arrête quand la visiteuse touche, survole ou navigue au clavier (puis reprend après INTERACTION_HOLD_MS), quand la rangée n'est pas à
 * l'écran, quand l'onglet est caché, et si « mouvement réduit » est demandé. Au bout, elle revient au début (même règle que le slide des captures).
 */
export function useAutoSlide(rootRef: RefObject<HTMLElement | null>, trackSelector: string, slideSelector: string, mobileQuery = '(max-width: 899px)') {
  useEffect(() => {
    const root = rootRef.current;
    const track = root?.querySelector<HTMLElement>(trackSelector);
    if (!root || !track) return undefined;
    const mobile = window.matchMedia(mobileQuery);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    let visible = false;
    let engaged = false;
    let holdUntil = 0;
    const observer = new IntersectionObserver((entries) => {
      visible = entries.some((entry) => entry.isIntersecting);
    }, { threshold: 0.25 });
    observer.observe(track);

    const hold = () => {
      holdUntil = Date.now() + INTERACTION_HOLD_MS;
    };
    const engage = () => {
      engaged = true;
    };
    const release = () => {
      engaged = false;
    };
    const events: Array<[string, () => void]> = [['touchstart', hold], ['pointerdown', hold], ['wheel', hold], ['keydown', hold], ['mouseenter', engage], ['mouseleave', release], ['focusin', engage], ['focusout', release]];
    for (const [name, handler] of events) root.addEventListener(name, handler, { passive: true });

    const timer = window.setInterval(() => {
      if (!mobile.matches || reduce.matches || !visible || engaged || document.hidden || Date.now() < holdUntil) return;
      const first = track.querySelector<HTMLElement>(slideSelector);
      if (!first) return;
      const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
      const left = slideTarget({ scrollLeft: track.scrollLeft, clientWidth: track.clientWidth, scrollWidth: track.scrollWidth, step: first.offsetWidth + gap }, 1);
      track.scrollTo({ left, behavior: 'smooth' });
    }, AUTOPLAY_INTERVAL_MS);

    return () => {
      window.clearInterval(timer);
      observer.disconnect();
      for (const [name, handler] of events) root.removeEventListener(name, handler);
    };
  }, [rootRef, trackSelector, slideSelector, mobileQuery]);
}
