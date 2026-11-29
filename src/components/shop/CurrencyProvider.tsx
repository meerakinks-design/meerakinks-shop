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
import { formatFcfa } from '@/lib/money';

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
  /** Choisit une devise et la mémorise. false : taux indisponible, l'affichage ne change pas. */
  choose: (code: CurrencyCode) => Promise<boolean>;
  acceptProposal: () => Promise<void>;
  declineProposal: () => void;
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

/**
 * Devise d'affichage des prix. Première image identique pour tous, serveur compris (FCFA) : les pages restent statiques. Après
 * l'affichage :
 *  - une devise déjà choisie (cookie `boutique_devise`) est appliquée ;
 *  - sinon, UNE demande au serveur donne la devise du pays du visiteur ; si ce n'est pas le FCFA et que son taux est connu, la
 *    proposition s'affiche (avec ou sans consentement aux cookies de mesure : ce n'est pas de la mesure) ;
 *  - un visiteur dont le pays paie en FCFA ne voit rien et n'est plus interrogé pendant la session.
 * Le cookie n'est posé que lorsque le visiteur choisit lui-même.
 */
export function CurrencyProvider({ children }: { children: ReactNode }) {
  const [chosen, setChosen] = useState<CurrencyCode>(BASE_CURRENCY);
  const [rates, setRates] = useState<ExchangeRates>(FIXED_RATES);
  const [proposal, setProposal] = useState<CurrencyProposal | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const ratesRef = useRef(rates);
  ratesRef.current = rates;

  const load = useCallback(async () => {
    const answer = await requestCurrency();
    if (answer) {
      ratesRef.current = answer.rates;
      setRates(answer.rates);
    }
    return answer;
  }, []);

  useEffect(() => {
    const saved = readSavedCurrency();
    if (saved) {
      if (saved !== BASE_CURRENCY) {
        setChosen(saved);
        void load();
      }
      return;
    }
    if (wasCheckedThisSession()) return;
    let cancelled = false;
    void load().then((answer) => {
      if (cancelled || !answer) return;
      if (answer.suggested && hasRate(answer.suggested, answer.rates)) setProposal({ currency: answer.suggested, from: answer.from });
      else markCheckedThisSession();
    });
    return () => {
      cancelled = true;
    };
  }, [load]);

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
      saveCurrency(code);
      markCheckedThisSession();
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
    saveCurrency(BASE_CURRENCY);
    markCheckedThisSession();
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
    }),
    [currency, rates, proposal, unavailable, choose, acceptProposal, declineProposal],
  );

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}
