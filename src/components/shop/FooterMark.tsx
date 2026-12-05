'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { BRAND_LOGO_BEIGE_SRC, BRAND_LOGO_SIZE } from '@/lib/constants/brand';
import { MAX_FINAL_SCALE, START_VIEWPORT_SHARE, markPose, poseOpacity, poseTransform, smoothStep, travelProgress, type MarkGeometry } from '@/lib/shop/footer-mark';
import { getSmoothScroller } from '@/lib/shop/smooth-scroller';

/**
 * Logo du pied de page : le logo beige de la marque (public/brand/logo-meera-kinks-beige.png), posé directement sur le fond marron.
 * Rendu côté serveur à l'emplacement d'arrivée, en bas, sous les textes et le mini-jeu. Dans le navigateur, il part de sa place en haut du
 * pied de page (à côté des liens des réseaux), descend À L'ARRIÈRE-PLAN avec le défilement jusqu'à cet emplacement (au centre de la page), puis
 * grossit un peu à la fin ; en remontant, il reprend sa place. Le défilement est celui de Lenis (src/components/shop/SmoothScroll.tsx) : le logo
 * en reçoit les événements déjà lissés. Sans Lenis (téléphone), le mouvement est lissé ici. Sans JavaScript, ou si la personne a demandé moins
 * d'animations, le logo reste simplement à l'emplacement d'arrivée.
 *
 * Toutes les pages (5 déc. 2026) : le pied de page vit dans le layout, il n'est donc PAS remonté quand on change de page. Le trajet (début, fin,
 * emplacements) était mesuré une seule fois, sur la première page affichée (la landing, très longue) : sur les autres pages il ne s'achevait jamais.
 * On remesure maintenant à chaque changement de page (`pathname`) et chaque fois que la hauteur de la page change (images, polices, contenu qui arrive).
 */
export function FooterMark({ src }: { src: string }) {
  const markRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();

  useEffect(() => {
    const mark = markRef.current;
    const footer = mark?.closest('footer');
    const from = footer?.querySelector<HTMLElement>('[data-mark-slot="from"]');
    const to = footer?.querySelector<HTMLElement>('[data-mark-slot="to"]');
    const image = mark?.querySelector('img');
    if (!mark || !footer || !from || !to) return;

    // Le fichier peut manquer sur Cloudinary (avant « npm run media:sync ») : on retombe sur le fichier du site, qui existe toujours.
    const useLocalFile = () => {
      if (image && !image.src.endsWith(BRAND_LOGO_BEIGE_SRC)) image.src = BRAND_LOGO_BEIGE_SRC;
    };
    if (image?.complete && image.naturalWidth === 0) useLocalFile();
    image?.addEventListener('error', useLocalFile);

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return () => image?.removeEventListener('error', useLocalFile);
    }

    let geometry: MarkGeometry | null = null;
    let startScroll = 0;
    let endScroll = 0;
    let current = 0;
    let target = 0;
    let frame = 0;

    const apply = () => {
      if (!geometry) return;
      const pose = markPose(current, geometry);
      mark.style.transform = poseTransform(pose);
      mark.style.opacity = poseOpacity(pose);
    };

    const measure = () => {
      // 1. Mesures à l'état naturel : logo dans l'emplacement d'arrivée, sans transformation.
      footer.removeAttribute('data-travel');
      mark.style.transform = '';
      mark.style.opacity = '';
      from.style.height = '';
      to.style.minHeight = '';
      const width = mark.offsetWidth;
      const height = mark.offsetHeight;
      if (!width || !height) return;
      const startScale = from.offsetWidth / width;
      const finalScale = Math.min((to.offsetWidth * 0.96) / width, MAX_FINAL_SCALE);
      // 2. Les emplacements gardent leur hauteur quand le logo en sort.
      from.style.height = `${height * startScale}px`;
      to.style.minHeight = `${height * finalScale}px`;
      // 3. Le logo devient absolu (data-travel) : ses positions se comptent depuis SON bloc contenant (le pied de page, ou le parent
      //    positionné le plus proche), jamais depuis un autre repère, sinon il sortirait du pied de page et ne serait plus visible.
      footer.setAttribute('data-travel', 'on');
      const origin = (mark.offsetParent ?? footer).getBoundingClientRect();
      const a = from.getBoundingClientRect();
      const b = to.getBoundingClientRect();
      geometry = {
        startScale,
        finalScale,
        width,
        height,
        from: { x: a.left - origin.left, y: a.top - origin.top },
        to: { x: b.left - origin.left, y: b.top - origin.top, width: b.width, height: b.height },
      };
      // 4. Trajet : il commence quand sa place d'origine entre dans l'écran et finit en bas de la page.
      const viewport = window.innerHeight;
      startScroll = a.top + window.scrollY - viewport * START_VIEWPORT_SHARE;
      endScroll = document.documentElement.scrollHeight - viewport;
      target = travelProgress(window.scrollY, startScroll, endScroll);
      current = target;
      apply();
    };

    const tick = () => {
      current = smoothStep(current, target);
      apply();
      frame = current === target ? 0 : requestAnimationFrame(tick);
    };
    const onScroll = () => {
      target = travelProgress(window.scrollY, startScroll, endScroll);
      if (getSmoothScroller()) {
        // Lenis a déjà lissé ce défilement : le logo le suit tel quel, image par image.
        current = target;
        apply();
        return;
      }
      if (!frame) frame = requestAnimationFrame(tick);
    };

    measure();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', measure);
    image?.addEventListener('load', measure); // la hauteur du logo est connue dès le départ, mais on remesure à l'arrivée du fichier
    const observer = new ResizeObserver(measure);
    observer.observe(footer);
    observer.observe(document.body); // la hauteur de la page change : la fin du défilement et la place du pied de page aussi
    const settle = window.setTimeout(measure, 400); // filet : une page qui vient d'arriver finit de se mettre en place (transition, images)
    void document.fonts?.ready.then(measure); // les polices changent la hauteur des textes du pied de page : on remesure quand elles sont chargées

    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', measure);
      image?.removeEventListener('load', measure);
      image?.removeEventListener('error', useLocalFile);
      observer.disconnect();
      window.clearTimeout(settle);
      cancelAnimationFrame(frame);
      footer.removeAttribute('data-travel');
      mark.style.transform = '';
      mark.style.opacity = '';
      from.style.height = '';
      to.style.minHeight = '';
    };
  }, [pathname]);

  return (
    <div ref={markRef} className="footer-mark" aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element -- logo décoratif aux dimensions connues, mesuré et déplacé par le script */}
      <img src={src} alt="" width={BRAND_LOGO_SIZE.width} height={BRAND_LOGO_SIZE.height} decoding="async" draggable={false} />
    </div>
  );
}
