'use client';

import { useEffect, useRef } from 'react';
import { START_VIEWPORT_SHARE, markPose, poseTransform, smoothStep, travelProgress, type MarkGeometry } from '@/lib/shop/footer-mark';

/**
 * Logo du pied de page : le nom de la marque (sans la tête aux cheveux crépus), écrit dans la police du logo.
 * Rendu côté serveur à l'emplacement d'arrivée, sous les textes et le mini-jeu (comme l'ancien filigrane). Dans le navigateur, il part de sa place
 * en haut du pied de page (à côté des liens des réseaux), descend avec le défilement jusqu'à cet emplacement, puis grossit un peu à la fin ; en
 * remontant, il reprend sa place. Le mouvement est lissé (le logo rattrape le défilement en douceur, sans jamais bloquer le défilement lui-même).
 * Sans JavaScript, ou si la personne a demandé moins d'animations, le logo reste simplement à l'emplacement d'arrivée.
 */
export function FooterMark({ children }: { children: string }) {
  const markRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const mark = markRef.current;
    const footer = mark?.closest('footer');
    const from = footer?.querySelector<HTMLElement>('[data-mark-slot="from"]');
    const to = footer?.querySelector<HTMLElement>('[data-mark-slot="to"]');
    if (!mark || !footer || !from || !to) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let geometry: MarkGeometry | null = null;
    let startScroll = 0;
    let endScroll = 0;
    let current = 0;
    let target = 0;
    let frame = 0;

    const apply = () => {
      if (geometry) mark.style.transform = poseTransform(markPose(current, geometry));
    };

    const measure = () => {
      // 1. Mesures à l'état naturel : logo dans l'emplacement d'arrivée, sans transformation.
      footer.removeAttribute('data-travel');
      mark.style.transform = '';
      from.style.height = '';
      to.style.minHeight = '';
      const width = mark.offsetWidth;
      const height = mark.offsetHeight;
      if (!width || !height) return;
      const startScale = from.offsetWidth / width;
      const finalScale = Math.min((to.offsetWidth * 0.96) / width, 1.3);
      // 2. Les emplacements gardent leur hauteur quand le logo en sort.
      from.style.height = `${height * startScale}px`;
      to.style.minHeight = `${height * finalScale}px`;
      const box = footer.getBoundingClientRect();
      const a = from.getBoundingClientRect();
      const b = to.getBoundingClientRect();
      geometry = {
        startScale,
        finalScale,
        width,
        height,
        from: { x: a.left - box.left, y: a.top - box.top },
        to: { x: b.left - box.left, y: b.top - box.top, width: b.width, height: b.height },
      };
      // 3. Trajet : il commence quand sa place d'origine entre dans l'écran et finit en bas de la page.
      const viewport = window.innerHeight;
      startScroll = box.top + window.scrollY + geometry.from.y - viewport * START_VIEWPORT_SHARE;
      endScroll = document.documentElement.scrollHeight - viewport;
      target = travelProgress(window.scrollY, startScroll, endScroll);
      current = target;
      footer.setAttribute('data-travel', 'on');
      apply();
    };

    const tick = () => {
      current = smoothStep(current, target);
      apply();
      frame = current === target ? 0 : requestAnimationFrame(tick);
    };
    const onScroll = () => {
      target = travelProgress(window.scrollY, startScroll, endScroll);
      if (!frame) frame = requestAnimationFrame(tick);
    };

    measure();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', measure);
    const observer = new ResizeObserver(measure);
    observer.observe(footer);
    void document.fonts?.ready.then(measure); // la police du logo change sa largeur : on remesure quand elle est chargée

    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', measure);
      observer.disconnect();
      cancelAnimationFrame(frame);
      footer.removeAttribute('data-travel');
      mark.style.transform = '';
      from.style.height = '';
      to.style.minHeight = '';
    };
  }, []);

  return (
    <p ref={markRef} className="footer-mark" aria-hidden="true">
      {children}
    </p>
  );
}
