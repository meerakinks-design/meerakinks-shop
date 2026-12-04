'use client';

import { useEffect, useState, type ReactNode } from 'react';

// Les minuteries du navigateur plafonnent à ~24,8 jours ; au-delà on se réveille plus tôt et on revérifie.
const MAX_TIMER_MS = 2_000_000_000;

/**
 * Masque son contenu dès que la fin de la promotion est dépassée, sans rechargement. La page, elle, est régénérée par le serveur toutes les
 * 5 minutes : ce petit composant évite seulement qu'un bandeau reste affiché après la fin pendant une visite. Le HTML initial contient le
 * bandeau (aucun décalage de mise en page) ; rien ne bouge tant que la promotion court.
 */
export function PromoClock({ endsAt, children }: { endsAt: string; children: ReactNode }) {
  const [ended, setEnded] = useState(false);

  useEffect(() => {
    const end = Date.parse(endsAt);
    if (Number.isNaN(end)) return undefined;
    let timer: number | undefined;
    const check = () => {
      const remaining = end - Date.now();
      if (remaining <= 0) {
        setEnded(true);
        return;
      }
      timer = window.setTimeout(check, Math.min(remaining, MAX_TIMER_MS));
    };
    check();
    return () => window.clearTimeout(timer);
  }, [endsAt]);

  return ended ? null : <>{children}</>;
}
