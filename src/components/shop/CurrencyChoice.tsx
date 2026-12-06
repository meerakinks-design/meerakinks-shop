'use client';

import { CURRENCY_CHOICE_TITLE, currencyChoiceStatus } from '@/content/devises';
import { useCurrency } from './CurrencyProvider';
import { CurrencySelect } from './CurrencySelect';

/** « Votre devise d'affichage » sur /cookies, à côté du choix sur la mesure d'audience : on peut changer à tout moment. */
export function CurrencyChoice() {
  const { currency, remembered } = useCurrency();
  return (
    <section className="cookie-choice currency-choice" aria-labelledby="devise-actuelle">
      <h2 id="devise-actuelle">{CURRENCY_CHOICE_TITLE}</h2>
      <p role="status">{currencyChoiceStatus(currency, remembered)}</p>
      <CurrencySelect variant="page" />
    </section>
  );
}
