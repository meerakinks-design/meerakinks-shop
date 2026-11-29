import { FIXED_RATES, ratesFromEurPayload, type ExchangeRates } from '@/lib/currency';

/**
 * Taux de change du marché pour l'AFFICHAGE des prix (cahier §3.1 bis). Source : ExchangeRate-API, formule ouverte sans clé
 * (base EUR, mise à jour une fois par jour). La réponse est gardée 12 heures par Next : le serveur ne l'interroge donc au plus
 * que deux fois par jour, quel que soit le nombre de visiteurs.
 *
 * Si la source ne répond pas (panne, délai dépassé, réponse invalide), on retombe sur les taux FIXES (FCFA et euro) : les autres
 * devises ne sont alors ni proposées ni affichées. AUCUN taux de secours n'est inventé : un prix faux serait pire qu'un prix en FCFA.
 */
export const EXCHANGE_RATES_URL = 'https://open.er-api.com/v6/latest/EUR';
export const EXCHANGE_RATES_REVALIDATE_SECONDS = 12 * 60 * 60;
const EXCHANGE_RATES_TIMEOUT_MS = 4000;

export async function getExchangeRates(fetchImpl: typeof fetch = fetch): Promise<ExchangeRates> {
  try {
    const response = await fetchImpl(EXCHANGE_RATES_URL, {
      signal: AbortSignal.timeout(EXCHANGE_RATES_TIMEOUT_MS),
      next: { revalidate: EXCHANGE_RATES_REVALIDATE_SECONDS },
    });
    if (!response.ok) return FIXED_RATES;
    return ratesFromEurPayload(await response.json());
  } catch {
    return FIXED_RATES;
  }
}
