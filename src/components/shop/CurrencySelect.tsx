'use client';

import { useId, useState } from 'react';
import { PREFERENCES_PROMPT } from '@/content/cookies';
import { CURRENCY_SELECT_LABEL, CURRENCY_UNAVAILABLE } from '@/content/devises';
import { BASE_CURRENCY, CURRENCIES, CURRENCY_CODES, isCurrencyCode } from '@/lib/currency';
import { useCurrency } from './CurrencyProvider';

function CoinsIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="9" />
      <path d="M15 9.2c-.6-.8-1.7-1.2-3-1.2-1.7 0-3 .9-3 2.1 0 3 6.2 1.4 6.2 4.3 0 1.2-1.4 2-3.2 2-1.4 0-2.6-.5-3.2-1.4M12 6.5V8m0 8v1.5" />
    </svg>
  );
}

/**
 * Choix de la devise d'affichage des prix (menu hamburger et page « Gérer mes cookies »). Le choix est mémorisé dans le cookie
 * `boutique_devise` SEULEMENT si les préférences sont activées ; sinon il vaut pour la visite en cours et une phrase le dit, avec un
 * bouton pour activer les préférences (une seule catégorie, un geste explicite). Si le taux d'une devise n'est pas disponible, le prix
 * reste en FCFA et un message le dit.
 */
export function CurrencySelect({ variant = 'menu' }: { variant?: 'menu' | 'page' }) {
  const id = useId();
  const { currency, choose, unavailable, remembered, rememberChoice } = useCurrency();
  const [busy, setBusy] = useState(false);

  async function change(value: string) {
    if (!isCurrencyCode(value) || value === currency) return;
    setBusy(true);
    await choose(value);
    setBusy(false);
  }

  return (
    <div className={variant === 'menu' ? 'menu-lang menu-currency' : 'menu-lang currency-select-page'} {...(variant === 'menu' ? { 'data-rise': '' } : {})}>
      <label className="menu-lang-label" htmlFor={id}>
        <CoinsIcon />
        <span>{CURRENCY_SELECT_LABEL}</span>
      </label>
      <select id={id} className="menu-lang-select" value={currency} onChange={(event) => void change(event.target.value)} disabled={busy}>
        {CURRENCY_CODES.map((code) => (
          <option key={code} value={code}>
            {CURRENCIES[code].name}
          </option>
        ))}
      </select>
      {unavailable && (
        <p className="menu-lang-note" role="status">
          {CURRENCY_UNAVAILABLE}
        </p>
      )}
      {!remembered && currency !== BASE_CURRENCY && (
        <p className="menu-lang-note" role="status">
          {PREFERENCES_PROMPT.currency}{' '}
          <button type="button" className="link-button" onClick={rememberChoice}>
            {PREFERENCES_PROMPT.currencyAccept}
          </button>
        </p>
      )}
    </div>
  );
}
