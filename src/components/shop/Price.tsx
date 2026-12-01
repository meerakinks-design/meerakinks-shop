'use client';

import { cartCurrencyNote, checkoutCurrencyNote } from '@/content/devises';
import { FICHE } from '@/content/fiche-produit';
import { BASE_CURRENCY } from '@/lib/currency';
import { formatFcfa } from '@/lib/money';
import { useCurrency } from './CurrencyProvider';

/** Un prix dans la devise choisie par le visiteur (FCFA par défaut, y compris dans le HTML rendu par le serveur). Du texte, sans balise. */
export function Price({ amount }: { amount: number }) {
  return <>{useCurrency().format(amount)}</>;
}

/** Ancien prix barré ; la lecture d'écran annonce « Ancien prix » suivi du montant dans la même devise. */
export function OldPrice({ amount }: { amount: number }) {
  const text = useCurrency().format(amount);
  return <s aria-label={`Ancien prix ${text}`}>{text}</s>;
}

/** « Économie : 500 FCFA » (texte seul), dans la devise choisie : sous le prix d'une offre. */
export function Saving({ amount }: { amount: number }) {
  return <>{FICHE.saving(useCurrency().format(amount))}</>;
}

/**
 * Rappel que le paiement se fait en FCFA, affiché seulement quand une autre devise est choisie.
 *  - `cart` : sous le panier, dont les prix sont dans la devise choisie ; donne le total à payer en FCFA.
 *  - `checkout` : sous les totaux de la commande (déjà en FCFA) ; donne le repère dans la devise choisie.
 */
export function CurrencyNote({ variant, totalFcfa }: { variant: 'cart' | 'checkout'; totalFcfa: number | null }) {
  const { currency, format } = useCurrency();
  if (currency === BASE_CURRENCY) return null;
  const text =
    variant === 'cart'
      ? cartCurrencyNote(currency, totalFcfa === null ? null : formatFcfa(totalFcfa))
      : checkoutCurrencyNote(totalFcfa === null ? null : format(totalFcfa));
  return (
    <p className="currency-note" role="note">
      {text}
    </p>
  );
}
