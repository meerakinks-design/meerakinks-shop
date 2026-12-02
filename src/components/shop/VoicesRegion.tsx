'use client';

import { useRef, type ReactNode } from 'react';
import { useAutoSlide } from './useAutoSlide';

/** Zone des retours écrits : sur téléphone, les cartes avancent toutes seules toutes les 4 s (les cartes elles-mêmes restent rendues côté serveur). */
export function VoicesRegion({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useAutoSlide(ref, '.voices-list', '.voice');
  return (
    <div ref={ref} className="voices" role="region" aria-label={label} tabIndex={0}>
      {children}
    </div>
  );
}
