'use client';

import { useEffect, useState } from 'react';
import type { ApiResult } from '@/lib/api-result';

export type LiveSearchStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface LiveSearchState<T> {
  status: LiveSearchStatus;
  /** Le texte auquel `data` répond (peut retarder sur ce qui est tapé pendant une nouvelle recherche). */
  text: string;
  data: T | null;
}

const IDLE = { status: 'idle', text: '', data: null } as const;

/**
 * Recherche « pendant qu'on tape » : interroge `endpoint?q=…` peu après la dernière frappe (pas une requête par lettre), annule la requête
 * précédente, et ignore toute réponse qui n'est plus d'actualité. La réponse précédente reste affichée pendant la suivante : la liste ne
 * clignote pas à chaque lettre. `enabled` faux ou texte vide : rien n'est demandé et l'état revient à zéro.
 */
export function useLiveSearch<T>(endpoint: string, text: string, enabled: boolean, delayMs = 180): LiveSearchState<T> {
  const [state, setState] = useState<LiveSearchState<T>>(IDLE);

  useEffect(() => {
    if (!enabled || !text) {
      setState(IDLE);
      return undefined;
    }
    const controller = new AbortController();
    setState((current) => ({ ...current, status: 'loading' }));
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`${endpoint}?q=${encodeURIComponent(text)}`, {
          signal: controller.signal,
          credentials: 'same-origin',
          headers: { accept: 'application/json' },
        });
        const body = (await response.json().catch(() => null)) as ApiResult<T> | null;
        if (controller.signal.aborted) return;
        if (!response.ok || !body || !body.ok) throw new Error('search-failed');
        setState({ status: 'ready', text, data: body.data });
      } catch {
        if (controller.signal.aborted) return;
        setState({ status: 'error', text, data: null });
      }
    }, delayMs);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [endpoint, text, enabled, delayMs]);

  return state;
}
