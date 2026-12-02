'use client';

import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
import { useEffect } from 'react';
import { setSmoothScroller } from '@/lib/shop/smooth-scroller';

/**
 * Défilement doux de la vitrine avec Lenis. Le défilement reste celui du navigateur (la barre, la molette, le clavier, les ancres et le
 * bouton Retour fonctionnent comme avant) : Lenis ne fait qu'adoucir la molette et le pavé tactile de l'ordinateur ; au doigt, le défilement
 * reste natif. Il n'agit pas :
 *  - dans les modals (menu, panier, commande : des <dialog>) ni dans les zones qui défilent seules (galeries, témoignages, panier) ;
 *  - pendant l'écran d'introduction (la classe `is-intro` de <html>) ;
 *  - si la personne a demandé moins d'animations.
 * Le logo du pied de page (FooterMark) et le mur de témoignages épinglé (TestimonialsPin, ordinateur) suivent ce défilement : ils lisent les mêmes
 * événements de défilement, déjà lissés.
 */
export function SmoothScroll() {
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const lenis = new Lenis({
      autoRaf: true,
      lerp: 0.1,
      smoothWheel: true,
      allowNestedScroll: true,
      stopInertiaOnNavigate: true,
      prevent: (node) => node.tagName === 'DIALOG',
    });
    setSmoothScroller(lenis);

    const html = document.documentElement;
    const syncWithIntro = () => (html.classList.contains('is-intro') ? lenis.stop() : lenis.start());
    const observer = new MutationObserver(syncWithIntro);
    observer.observe(html, { attributes: true, attributeFilter: ['class'] });
    syncWithIntro();

    return () => {
      observer.disconnect();
      setSmoothScroller(null);
      lenis.destroy();
    };
  }, []);

  return null;
}
