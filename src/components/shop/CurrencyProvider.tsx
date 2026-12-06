'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  BASE_CURRENCY,
  CURRENCY_CHECKED_KEY,
  FIXED_RATES,
  formatPrice,
  hasRate,
  isCurrencyCode,
  parseRates,
  readCurrencyFromCookieHeader,
  serializeCurrencyCookie,
  type CurrencyCode,
  type ExchangeRates,
} from '@/lib/currency';
import { mayReadPreferences, mayWritePreferences, setPreferencesConsent } from '@/lib/consent';
import { formatFcfa } from '@/lib/money';
import { usePreferencesConsent } from './useConsent';

export interface CurrencyProposal {
  currency: CurrencyCode;
  /** « la France » : pour « depuis la France ». */
  from: string | null;
}

export interface CurrencyContextValue {
  /** Devise réellement affichée : celle choisie si son taux est connu, sinon le FCFA. */
  currency: CurrencyCode;
  rates: ExchangeRates;
  /** Devise proposée au visiteur qui n'a encore rien choisi (null = rien à proposer). */
  proposal: CurrencyProposal | null;
  /** Le dernier choix a échoué : le taux de la devise n'est pas disponible. */
  unavailable: boolean;
  format: (amountFcfa: number) => string;
  /** Choisit une devise. Elle est gardée d'une visite à l'autre SEULEMENT si les préférences sont activées. false : taux indisponible. */
  choose: (code: CurrencyCode) => Promise<boolean>;
  acceptProposal: () => Promise<void>;
  declineProposal: () => void;
  /** Les préférences sont activées : la devise choisie est gardée d'une visite à l'autre. */
  remembered: boolean;
  /** Le visiteur active les préférences (une seule catégorie) et garde la devise affichée. */
  rememberChoice: () => void;
}

// Valeur par défaut = FCFA partout : le HTML rendu par le serveur, les tests et tout composant hors fournisseur affichent des FCFA.
const DEFAULT_VALUE: CurrencyContextValue = {
  currency: BASE_CURRENCY,
  rates: FIXED_RATES,
  proposal: null,
  unavailable: false,
  format: formatFcfa,
  choose: async () => false,
  acceptProposal: async () => undefined,
  declineProposal: () => undefined,
  remembered: false,
  rememberChoice: () => undefined,
};

/** Exporté pour les tests : ils fournissent une devise sans passer par le navigateur. */
export const CurrencyContext = createContext<CurrencyContextValue>(DEFAULT_VALUE);

export function useCurrency(): CurrencyContextValue {
  return useContext(CurrencyContext);
}

// ---------- Navigateur (jamais appelé pendant le rendu serveur) ----------

interface CurrencyAnswer {
  suggested: CurrencyCode | null;
  from: string | null;
  rates: ExchangeRates;
}

let pending: Promise<CurrencyAnswer | null> | null = null;

/** Une seule requête à la fois, quel que soit le nombre de composants qui la demandent. Jamais d'erreur visible : null = pas de réponse. */
function requestCurrency(): Promise<CurrencyAnswer | null> {
  if (!pending) {
    pending = (async () => {
      try {
        const response = await fetch('/api/v1/currency', { headers: { Accept: 'application/json' }, credentials: 'same-origin' });
        if (!response.ok) return null;
        const body = (await response.json()) as { ok?: boolean; data?: { suggested?: unknown; from?: unknown; rates?: unknown } };
        if (!body.ok || !body.data) return null;
        return {
          suggested: isCurrencyCode(body.data.suggested) ? body.data.suggested : null,
          from: typeof body.data.from === 'string' ? body.data.from.slice(0, 40) : null,
          rates: parseRates(body.data.rates),
        };
      } catch {
        return null;
      } finally {
        pending = null;
      }
    })();
  }
  return pending;
}

function readSavedCurrency(): CurrencyCode | null {
  try {
    return readCurrencyFromCookieHeader(document.cookie);
  } catch {
    return null;
  }
}

function saveCurrency(code: CurrencyCode): void {
  try {
    document.cookie = serializeCurrencyCookie(code, { secure: location.protocol === 'https:' });
  } catch {
    /* cookies bloqués : le choix vaut pour la page ouverte */
  }
}

function wasCheckedThisSession(): boolean {
  try {
    return window.sessionStorage.getItem(CURRENCY_CHECKED_KEY) === '1';
  } catch {
    return false;
  }
}

function markCheckedThisSession(): void {
  try {
    window.sessionStorage.setItem(CURRENCY_CHECKED_KEY, '1');
  } catch {
    /* stockage indisponible : on redemandera à la prochaine page */
  }
}

// Repère « pays déjà vérifié » : dans le stockage de l'onglet SEULEMENT si les préférences sont activées. Sinon, en mémoire : il vaut tant
// que le site reste ouvert (la navigation d'une page à l'autre ne reposera pas la question) et ne laisse rien dans le navigateur.
let checkedInMemory = false;
const wasChecked = (): boolean => checkedInMemory || wasCheckedThisSession();
function markChecked(persist: boolean): void {
  checkedInMemory = true;
  if (persist) markCheckedThisSession();
}

/**
 * Devise d'affichage des prix. Première image identique pour tous, serveur compris (FCFA) : les pages restent statiques. Après
 * l'affichage :
 *  - une devise déjà choisie (cookie `boutique_devise`) est appliquée, sauf si le visiteur a REFUSÉ les préférences ;
 *  - sinon, UNE demande au serveur donne la devise du pays du visiteur ; si ce n'est pas le FCFA et que son taux est connu, la
 *    proposition s'affiche (avec ou sans consentement à la mesure d'audience : ce n'est pas de la mesure) ; un visiteur qui a refusé
 *    les préférences ne reçoit aucune proposition (il peut toujours choisir lui-même dans le menu) ;
 *  - un visiteur dont le pays paie en FCFA ne voit rien et n'est plus interrogé pendant la session.
 * Le cookie n'est posé que lorsque le visiteur choisit lui-même ET que les préférences sont activées ; sinon le choix vaut pour la
 * visite en cours (en mémoire), rien n'est écrit dans le navigateur.
 */
export function CurrencyProvider({ children }: { children: ReactNode }) {
  const [chosen, setChosen] = useState<CurrencyCode>(BASE_CURRENCY);
  const [rates, setRates] = useState<ExchangeRates>(FIXED_RATES);
  const [proposal, setProposal] = useState<CurrencyProposal | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const ratesRef = useRef(rates);
  ratesRef.current = rates;
  const preferences = usePreferencesConsent();
  const preferencesRef = useRef(preferences);
  preferencesRef.current = preferences;
  const chosenRef = useRef(chosen);
  chosenRef.current = chosen;

  const load = useCallback(async () => {
    const answer = await requestCurrency();
    if (answer) {
      ratesRef.current = answer.rates;
      setRates(answer.rates);
    }
    return answer;
  }, []);

  useEffect(() => {
    if (preferences === 'pending') return; // hydratation en cours : le choix sur les préférences n'est pas encore lu
    if (!mayReadPreferences(preferences)) return; // préférences refusées : rien n'est appliqué ni proposé
    const saved = readSavedCurrency();
    if (saved) {
      if (saved !== BASE_CURRENCY) {
        if (saved !== chosenRef.current) setChosen(saved);
        void load();
      }
      return;
    }
    if (wasChecked()) return;
    let cancelled = false;
    void load().then((answer) => {
      if (cancelled || !answer) return;
      if (answer.suggested && hasRate(answer.suggested, answer.rates)) setProposal({ currency: answer.suggested, from: answer.from });
      else markChecked(mayWritePreferences(preferencesRef.current));
    });
    return () => {
      cancelled = true;
    };
  }, [load, preferences]);

  const choose = useCallback(
    async (code: CurrencyCode): Promise<boolean> => {
      if (code !== BASE_CURRENCY && !hasRate(code, ratesRef.current)) {
        const answer = await load();
        if (!answer || !hasRate(code, answer.rates)) {
          setUnavailable(true);
          return false;
        }
      }
      setUnavailable(false);
      setChosen(code);
      setProposal(null);
      const persist = mayWritePreferences(preferencesRef.current);
      if (persist) saveCurrency(code); // sans « oui » aux préférences, le choix vaut pour la visite en cours : aucun cookie
      markChecked(persist);
      return true;
    },
    [load],
  );

  const acceptProposal = useCallback(async () => {
    if (!proposal) return;
    const done = await choose(proposal.currency);
    if (!done) setProposal(null);
  }, [choose, proposal]);

  const declineProposal = useCallback(() => {
    setProposal(null);
    const persist = mayWritePreferences(preferencesRef.current);
    if (persist) saveCurrency(BASE_CURRENCY);
    markChecked(persist);
  }, []);

  const rememberChoice = useCallback(() => {
    setPreferencesConsent('granted');
    saveCurrency(chosenRef.current);
    markChecked(true);
  }, []);

  const currency = hasRate(chosen, rates) ? chosen : BASE_CURRENCY;
  const value = useMemo<CurrencyContextValue>(
    () => ({
      currency,
      rates,
      proposal,
      unavailable,
      format: (amountFcfa: number) => formatPrice(amountFcfa, currency, rates),
      choose,
      acceptProposal,
      declineProposal,
      remembered: preferences === 'granted',
      rememberChoice,
    }),
    [currency, rates, proposal, unavailable, choose, acceptProposal, declineProposal, preferences, rememberChoice],
  );

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}
