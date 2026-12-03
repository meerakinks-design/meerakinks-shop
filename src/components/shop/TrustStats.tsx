'use client';

import { countAt, easeInOutCubic, quadraticPoint, ringFill, type Point } from '@/lib/shop/count-up';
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
}

const COUNT_MS = 1800;
const RING_MS = 2300;
const ROUTE_MS = 2600;

/**
 * Chiffres clés de la section guide : « 50+ clientes livrées » (compteur au défilement), « 99 % de satisfaction » (compteur progressif
 * dans un anneau qui se remplit) et la livraison en Côte d'Ivoire et à l'international (globe, itinéraires qui se tracent).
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
      <li className="trust-card trust-card-wide">
        <DeliveryGlobe label={copy.delivery.label} />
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

/** Abidjan (point de départ) et deux destinations : un globe stylisé, pas une carte exacte. */
const ORIGIN: Point = { x: 50, y: 78 };
const ROUTES: readonly { control: Point; to: Point }[] = [
  { control: { x: 56, y: 20 }, to: { x: 96, y: 38 } },
  { control: { x: 14, y: 44 }, to: { x: 28, y: 24 } },
];

const routePath = (control: Point, to: Point) => `M${ORIGIN.x} ${ORIGIN.y} Q${control.x} ${control.y} ${to.x} ${to.y}`;

function DeliveryGlobe({ label }: { label: string }) {
  const { ref, t } = useInViewProgress<HTMLDivElement>(ROUTE_MS, 300);
  const drawn = easeInOutCubic(t);
  return (
    <div ref={ref} className="trust-body">
      <svg className="trust-globe" viewBox="0 0 120 120" aria-hidden="true" focusable="false">
        <circle className="trust-globe-sea" cx="60" cy="60" r="52" />
        <g className="trust-globe-grid">
          <ellipse className="trust-meridian" cx="60" cy="60" rx="24" ry="52" />
          <ellipse className="trust-meridian trust-meridian-b" cx="60" cy="60" rx="24" ry="52" />
          <ellipse cx="60" cy="60" rx="52" ry="18" />
          <line x1="8" y1="60" x2="112" y2="60" />
          <line x1="60" y1="8" x2="60" y2="112" />
        </g>
        <circle className="trust-globe-edge" cx="60" cy="60" r="52" />
        {ROUTES.map((route) => {
          const dot = quadraticPoint(ORIGIN, route.control, route.to, drawn);
          return (
            <g key={`${route.to.x}-${route.to.y}`}>
              <path className="trust-route" d={routePath(route.control, route.to)} pathLength={1} strokeDasharray="1" strokeDashoffset={1 - drawn} />
              <circle className="trust-end" cx={route.to.x} cy={route.to.y} r="3.5" opacity={drawn >= 0.98 ? 1 : 0} />
              <circle className="trust-plane" cx={dot.x} cy={dot.y} r="3" opacity={drawn >= 0.98 ? 0 : 1} />
            </g>
          );
        })}
        <circle className="trust-origin-pulse" cx={ORIGIN.x} cy={ORIGIN.y} r="5" />
        <circle className="trust-origin" cx={ORIGIN.x} cy={ORIGIN.y} r="4.5" />
      </svg>
      <p className="trust-label">{label}</p>
    </div>
  );
}
