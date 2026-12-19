'use client';

import { gsap } from 'gsap';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { LOADER_PRODUCTS } from '@/content/loader';
import { prefersReducedMotion } from '@/lib/shop/motion';

/**
 * Loader d'entrée de la vitrine : il s'affiche TOUJOURS, d'abord, avant la page, à chaque ouverture ou rechargement du site, sur n'importe quelle page
 * (pas seulement l'accueil, pas une seule fois par session). Passer d'une page à l'autre dans le site ne le relance pas (le layout reste monté).
 *  1. quatre cercles concentriques (marron, jaune-orangé, orange, beige) s'ouvrent depuis le centre ;
 *  2. les cinq soins de la gamme, WebP détourés (/loader/*.webp), sans tache de couleur derrière, apparaissent, flottent, puis s'envolent ;
 *  3. le logo de la marque ferme la séquence ; le rideau se retire et la page est là.
 * « D'abord » : le calque est dans le HTML envoyé par le serveur (layout de la vitrine, tout premier élément, hors de l'attente des données), plein
 * écran marron dès la première image peinte ; l'animation démarre dès que le JavaScript est chargé. La page est dans le HTML dessous (référencement,
 * accessibilité) : le loader n'est qu'un calque. Le serveur et le navigateur rendent la même chose au départ : aucun décalage d'hydratation.
 * Filets de sécurité : sans JavaScript (<noscript>) ou si le JavaScript n'arrive jamais, le calque se retire seul (voir ui.css, intro-failsafe).
 * « Moins d'animations » : version calme, sans mouvement (logo sur fond beige un instant, puis fondu).
 */
interface IntroLoaderProps {
  logoSrc: string;
  /** Conservé pour compatibilité : la tête aux deux puffs n'est plus un objet du loader (elle est déjà dans le logo). */
  iconSrc?: string;
  storeName: string;
  /** Adresses des cinq WebP détourés, dans l'ordre de ITEMS (par défaut : les fichiers locaux de /loader). */
  productSrcs?: readonly string[];
}

const ITEMS = LOADER_PRODUCTS;
/** Les images du loader n'apparaissent qu'après les cercles : elles ne doivent pas passer devant la photo principale de la page (LCP). */
const LOW_PRIORITY = { fetchPriority: 'low' as const };

/** Durée d'affichage de la version calme (« moins d'animations »), puis du fondu de sortie, en millisecondes. */
const CALM_HOLD_MS = 900;
const CALM_FADE_MS = 350;

type Phase = 'boot' | 'playing' | 'calm' | 'leaving';

export function IntroLoader({ logoSrc, storeName, productSrcs }: IntroLoaderProps) {
  const root = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(true); // vrai dès le rendu du serveur : le calque est dans le premier HTML
  const [phase, setPhase] = useState<Phase>('boot'); // boot : plein écran marron, en attendant le JavaScript

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const html = document.documentElement;
    html.classList.add('is-intro'); // fige la page derrière (défilement, Lenis)
    const finish = () => {
      html.classList.remove('is-intro');
      setActive(false);
    };

    // « Moins d'animations » : le logo sur fond beige un instant, puis fondu. Aucun mouvement.
    if (prefersReducedMotion()) {
      setPhase('calm');
      const leave = window.setTimeout(() => setPhase('leaving'), CALM_HOLD_MS);
      const done = window.setTimeout(finish, CALM_HOLD_MS + CALM_FADE_MS);
      return () => {
        window.clearTimeout(leave);
        window.clearTimeout(done);
        html.classList.remove('is-intro');
      };
    }

    setPhase('playing');
    const ctx = gsap.context(() => {
      const items = gsap.utils.toArray<HTMLElement>('.intro-item');
      const floating: gsap.core.Tween[] = [];
      const targets = ITEMS.map((item) => ({ x: item.x, y: item.y, rotation: item.rotation }));
      const exits = targets.map((t) => ({ x: `${parseFloat(t.x) * 3.5}vw`, y: `${parseFloat(t.y) * 3.5}vh`, rotation: t.rotation * 2.5 }));

      gsap.set('.intro-logo', { xPercent: -50, yPercent: -50, scale: 0.5, opacity: 0 });
      gsap.set(items, { xPercent: -50, yPercent: -50, scale: 0 });

      const tl = gsap.timeline({
        delay: 0.2,
        onComplete: finish,
      });

      // 1. Cercles concentriques
      tl.to('.intro-revealer', { clipPath: 'circle(100% at 50% 50%)', duration: 0.9, stagger: 0.2, ease: 'power2.inOut' });
      // Les trois premiers cercles s'effacent ; le dernier (beige) reste : c'est le fond des objets et du logo (charte : logo
      // original uniquement sur fond beige).
      tl.set('.intro-revealer-1, .intro-revealer-2, .intro-revealer-3, .intro-bg', { display: 'none' });

      // 2. Objets : apparition, dispersion, flottaison
      items.forEach((item, i) => {
        const target = targets[i];
        if (!target) return;
        tl.to(
          item,
          {
            x: target.x,
            y: target.y,
            scale: 1,
            rotation: target.rotation,
            duration: 0.9,
            ease: 'power3.out',
            onStart: () => {
              const inner = item.firstElementChild;
              if (inner) floating[i] = gsap.to(inner, { y: gsap.utils.random(-12, -22), duration: gsap.utils.random(1.4, 2.2), ease: 'sine.inOut', yoyo: true, repeat: -1 });
            },
          },
          i === 0 ? '-=0.45' : '<0.08',
        );
      });
      tl.to('.intro-logo', { scale: 1, opacity: 1, duration: 0.8, ease: 'power3.out' }, '<');
      tl.to({}, { duration: 0.7 });

      // 3. Envol des objets et du logo, rideau retiré
      tl.add(() => floating.forEach((tween) => tween?.kill()));
      items.forEach((item, i) => {
        const exit = exits[i];
        if (!exit) return;
        tl.to(item, { x: exit.x, y: exit.y, scale: 2.5, rotation: exit.rotation, duration: 0.65, ease: 'power2.in' }, i === 0 ? '>' : '<0.07');
      });
      tl.to('.intro-logo', { y: '-120vh', scale: 2.2, duration: 0.65, ease: 'power2.in' }, '<');
      tl.to(el, { opacity: 0, duration: 0.25, ease: 'none' }, '-=0.1');
    }, el);
    return () => {
      ctx.revert();
      html.classList.remove('is-intro');
    };
  }, []);

  if (!active) return null;

  return (
    <div ref={root} className={`intro-loader is-${phase}`} role="status" aria-label={`Chargement de ${storeName}`}>
      {/* Sans JavaScript, rien ne retirerait le calque : on le masque. */}
      <noscript>
        <style>{'.intro-loader{display:none!important}'}</style>
      </noscript>
      <div className="intro-bg" />
      <div className="intro-revealer intro-revealer-1" />
      <div className="intro-revealer intro-revealer-2" />
      <div className="intro-revealer intro-revealer-3" />
      <div className="intro-revealer intro-revealer-4" />
      <div className="intro-items" aria-hidden="true">
        {ITEMS.map((item, index) => (
          <div key={item.name} className="intro-item">
            <div className="intro-product" style={{ '--lift': item.lift, '--ratio': item.width / item.height } as CSSProperties}>
              <img className="intro-product-img" src={productSrcs?.[index] ?? `/loader/${item.name}.webp`} alt={item.alt} width={item.width} height={item.height} decoding="async" {...LOW_PRIORITY} />
            </div>
          </div>
        ))}
      </div>
      <div className="intro-logo">
        <img src={logoSrc} alt="" width={240} height={94} decoding="async" {...LOW_PRIORITY} />
      </div>
    </div>
  );
}
