'use client';

import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { GLOBE_REST_LON, globeToHtml, renderGlobe } from '@/lib/shop/ascii-globe';
import { countAt, easeInOutCubic, ringFill } from '@/lib/shop/count-up';
import { useCurrency } from './CurrencyProvider';
import { useInViewProgress } from './useInViewProgress';

interface CounterCopy {
  value: number;
  suffix: string;
  label: string;
}

export interface TrustStatsCopy {
  region: string;
  clients: CounterCopy;
  satisfaction: CounterCopy;
  delivery: { label: string };
  /** Tarif « à partir de » de la livraison et de l'expédition : `amount` en FCFA (table des frais), affiché dans la devise choisie. */
  fees: { label: string; amount: number; /** « environ » : le tarif réel dépend de la commune ou du poids, ce n'est qu'une estimation. */ approx: string };
}

const COUNT_MS = 1800;
const RING_MS = 2300;
const ROUTE_MS = 2600;
/** Globe : une image toutes les 70 ms (≈ 14 par seconde, assez pour du texte), un tour complet en 40 s. */
const GLOBE_FRAME_MS = 70;
const GLOBE_DEG_PER_SECOND = 9;
const PULSE_MS = 450;

/**
 * Chiffres clés de la section guide : « 50+ clientes livrées » (compteur au défilement), « 99 % de satisfaction » (compteur progressif
 * dans un anneau qui se remplit), la livraison en Côte d'Ivoire et à l'international (globe terrestre en ASCII qui tourne, itinéraires qui se tracent)
 * et le tarif de livraison et d'expédition « à partir de » (compteur au défilement lui aussi, dans la devise choisie par la visiteuse).
 * Mise en page (5 déc. 2026) : les chiffres forment la colonne de DROITE et défilent ; le titre et le texte restent fixes à gauche (voir stage.css).
 * Le HTML du serveur contient déjà les chiffres FINAUX : l'animation ne se joue que dans le navigateur, une fois, à l'arrivée à l'écran,
 * et pas du tout si « mouvement réduit » est demandé. Les lecteurs d'écran lisent toujours le chiffre final, jamais le défilement des nombres.
 */
export function TrustStats({ copy }: { copy: TrustStatsCopy }) {
  return (
    <ul className="trust-stats" role="list" aria-label={copy.region}>
      <li className="trust-card">
        <ClientsCounter {...copy.clients} />
      </li>
      <li className="trust-card">
        <SatisfactionRing {...copy.satisfaction} />
      </li>
      <li className="trust-card">
        <DeliveryGlobe label={copy.delivery.label} />
      </li>
      <li className="trust-card">
        <FeesFrom {...copy.fees} />
      </li>
    </ul>
  );
}

function Figure({ shown, final }: { shown: string; final: string }) {
  return (
    <>
      <span aria-hidden="true">{shown}</span>
      <span className="visually-hidden">{final}</span>
    </>
  );
}

function ClientsCounter({ value, suffix, label }: CounterCopy) {
  const { ref, t } = useInViewProgress<HTMLDivElement>(COUNT_MS);
  return (
    <div ref={ref} className="trust-body">
      <p className="trust-figure">
        <Figure shown={`${countAt(value, t)}${suffix}`} final={`${value}${suffix}`} />
      </p>
      <p className="trust-label">{label}</p>
    </div>
  );
}

/**
 * « 1 000 FCFA » (ou l'équivalent dans la devise choisie) : le tarif le plus bas des frais de livraison et d'expédition (« à partir de »). Comme le « 50+ » (5 déc. 2026),
 * le chiffre défile de 0 jusqu'au tarif quand la carte arrive à l'écran, puis s'arrête sur la valeur exacte (la même règle pour tous les compteurs :
 * le HTML du serveur contient déjà le tarif final, aucun défilement en « mouvement réduit », les lecteurs d'écran lisent toujours le tarif final).
 * Le défilement se joue en FCFA et chaque étape est convertie par le même `format` que tous les prix du site : le dernier pas tombe exactement sur `format(amount)`.
 */
function FeesFrom({ amount, label, approx }: { amount: number; label: string; approx: string }) {
  const { format } = useCurrency();
  const { ref, t } = useInViewProgress<HTMLDivElement>(COUNT_MS, 150);
  return (
    <div ref={ref} className="trust-body">
      {/* « environ » (7 déc. 2026) : le prix de livraison dépend de la commune ou du poids, on n'en connaît qu'une fourchette. Lu par les lecteurs d'écran (pas aria-hidden) ; l'espace après le mot sépare « environ » du montant à la lecture. */}
      <p className="trust-figure trust-figure-price">
        <span className="trust-approx">{approx} </span>
        <Figure shown={format(countAt(amount, t))} final={format(amount)} />
      </p>
      <p className="trust-label">{label}</p>
    </div>
  );
}

const RING_RADIUS = 46;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

function SatisfactionRing({ value, suffix, label }: CounterCopy) {
  const { ref, t } = useInViewProgress<HTMLDivElement>(RING_MS, 150);
  return (
    <div ref={ref} className="trust-body">
      <div className="trust-ring">
        <svg viewBox="0 0 120 120" aria-hidden="true" focusable="false">
          <circle className="trust-ring-track" cx="60" cy="60" r={RING_RADIUS} />
          <circle
            className="trust-ring-bar"
            cx="60"
            cy="60"
            r={RING_RADIUS}
            strokeDasharray={RING_LENGTH}
            strokeDashoffset={RING_LENGTH * (1 - ringFill(value, t))}
            transform="rotate(-90 60 60)"
          />
        </svg>
        <p className="trust-figure trust-figure-ring">
          <Figure shown={`${countAt(value, t)}${suffix}`} final={`${value}${suffix}`} />
        </p>
      </div>
      <p className="trust-label">{label}</p>
    </div>
  );
}

/**
 * Globe terrestre en ASCII (vrais continents, voir lib/shop/ascii-globe.ts) : il tourne doucement, Abidjan pulse, deux itinéraires
 * (Paris, New York) se tracent à l'arrivée à l'écran. Le HTML du serveur contient déjà une image fixe du globe (itinéraires finis).
 * La rotation ne tourne que lorsque la carte est à l'écran, jamais en « mouvement réduit », et s'arrête quand l'onglet est caché.
 * Le dessin est décoratif : masqué aux lecteurs d'écran, le libellé dessous dit l'essentiel.
 */
function DeliveryGlobe({ label }: { label: string }) {
  const { ref, t } = useInViewProgress<HTMLDivElement>(ROUTE_MS, 300);
  const preRef = useRef<HTMLPreElement>(null);
  const { lon, pulse } = useGlobeSpin(ref);
  const drawn = easeInOutCubic(t);
  const html = useMemo(() => globeToHtml(renderGlobe({ lon, routeProgress: drawn }), pulse), [lon, drawn, pulse]);
  useGlyphAdvance(preRef);
  return (
    <div ref={ref} className="trust-body">
      <pre ref={preRef} className="trust-globe" aria-hidden="true" dangerouslySetInnerHTML={{ __html: html }} />
      <p className="trust-label">{label}</p>
    </div>
  );
}

/** Méridien central et phase de pulsation, mis à jour ~14 fois par seconde tant que l'élément est à l'écran. */
function useGlobeSpin(ref: RefObject<HTMLElement>) {
  const [state, setState] = useState({ lon: GLOBE_REST_LON, pulse: 0 });

  useEffect(() => {
    const element = ref.current;
    if (!element || typeof IntersectionObserver === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let lon = GLOBE_REST_LON; // on repart de l'image fixe du serveur : aucun saut
    let frame = 0;
    let last = 0;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (last === 0) last = now;
      const elapsed = now - last;
      if (elapsed < GLOBE_FRAME_MS) return;
      last = now;
      lon = ((((lon + (elapsed / 1000) * GLOBE_DEG_PER_SECOND + 180) % 360) + 360) % 360) - 180;
      setState({ lon, pulse: Math.floor(now / PULSE_MS) % 3 });
    };
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.some((entry) => entry.isIntersecting);
      cancelAnimationFrame(frame);
      last = 0;
      if (visible) frame = requestAnimationFrame(tick);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [ref]);

  return state;
}

/**
 * Largeur réelle d'un caractère de la police à chasse fixe du navigateur (Consolas, Menlo, DejaVu… n'ont pas la même, 0,55 à 0,6 em) :
 * le CSS en tire la taille de police et la hauteur de ligne qui gardent la sphère ronde (une case = 2 fois plus haute que large).
 */
function useGlyphAdvance(ref: RefObject<HTMLElement>) {
  useEffect(() => {
    const element = ref.current;
    const context = element ? document.createElement('canvas').getContext('2d') : null;
    if (!element || !context) return;
    const style = getComputedStyle(element);
    context.font = `${style.fontWeight} 100px ${style.fontFamily}`;
    const advance = context.measureText('M').width / 100;
    if (advance > 0.4 && advance < 0.8) element.style.setProperty('--g-adv', advance.toFixed(4));
  }, [ref]);
}
