import type { CollectContext } from '@/server/services/monitoring/types';

// Appel HTTP vers un fournisseur : délai maximal, une reprise après attente croissante (réseau, délai, 429, 5xx), et des erreurs
// dont le texte ne contient JAMAIS l'adresse appelée, une clé, un jeton ni le corps de la réponse (ce texte est affiché et journalisé).

export class ProviderError extends Error {
  constructor(
    message: string,
    readonly status: number | null = null,
  ) {
    super(message);
    this.name = 'ProviderError';
  }
}

/** Ce que l'on peut dire d'un code HTTP sans rien révéler. */
export function describeHttpStatus(status: number): string {
  if (status === 401 || status === 403) return `Clé refusée ou droits insuffisants (HTTP ${status}).`;
  if (status === 404) return 'Ressource introuvable (HTTP 404) : vérifie l’identifiant du projet ou du compte.';
  if (status === 429) return 'Le fournisseur limite les requêtes (HTTP 429) : réessaie dans quelques minutes.';
  if (status >= 500) return `Le fournisseur rencontre un problème (HTTP ${status}).`;
  return `Réponse inattendue du fournisseur (HTTP ${status}).`;
}

type FetchContext = Pick<CollectContext, 'fetchImpl' | 'timeoutMs' | 'retries' | 'retryWaitMs' | 'sleep'>;

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function providerFetch(url: string, init: RequestInit, context: FetchContext): Promise<{ status: number; text: string }> {
  const sleep = context.sleep ?? defaultSleep;
  const attempts = Math.max(0, context.retries) + 1;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const canRetry = attempt < attempts;
    let response: Response;
    try {
      const signal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(context.timeoutMs) : null;
      response = await context.fetchImpl(url, { ...init, signal });
    } catch (error) {
      const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
      if (canRetry) {
        await sleep(context.retryWaitMs * attempt);
        continue;
      }
      throw new ProviderError(timedOut ? `Le fournisseur n’a pas répondu en ${Math.round(context.timeoutMs / 1000)} secondes.` : 'Le fournisseur est injoignable.');
    }
    if ((response.status === 429 || response.status >= 500) && canRetry) {
      await sleep(context.retryWaitMs * attempt);
      continue;
    }
    if (!response.ok) throw new ProviderError(describeHttpStatus(response.status), response.status);
    const text = await response.text().catch(() => '');
    return { status: response.status, text };
  }
  throw new ProviderError('Le fournisseur est injoignable.');
}

export function parseJsonBody(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new ProviderError('Réponse du fournisseur illisible.');
  }
}

export const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Nombre fini, ou null : une réponse de fournisseur n'est jamais crue sur parole. */
export const readNumber = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);

/** Message à afficher pour une erreur de collecte : celui d'une ProviderError, sinon un texte générique (jamais le message brut). */
export const safeMessage = (error: unknown): string => (error instanceof ProviderError ? error.message : 'Erreur inattendue pendant la lecture.');
