'use client';

import { usePathname } from 'next/navigation';
import {
  CURRENCY_BANNER_LABEL,
  CURRENCY_DECLINE_LABEL,
  CURRENCY_PROPOSAL_NOTE,
  CURRENCY_RATE_SOURCE,
  currencyAcceptLabel,
  currencyProposal,
} from '@/content/devises';
import { CURRENCIES, type CurrencyCode } from '@/lib/currency';
import { PUBLIC_ROUTES } from '@/lib/constants/routes';
import { useCurrency } from './CurrencyProvider';

interface CurrencyProposalCardProps {
  currency: CurrencyCode;
  from: string | null;
  onAccept: () => void;
  onDecline: () => void;
}

/**
 * La carte de proposition : même modèle que la bannière des cookies (carte fixe en bas, deux boutons de même poids, ne bloque rien).
 * Séparée du composant qui décide de l'afficher pour pouvoir être contrôlée seule.
 */
export function CurrencyProposalCard({ currency, from, onAccept, onDecline }: CurrencyProposalCardProps) {
  const info = CURRENCIES[currency];
  return (
    <section className="cookie-banner currency-banner" aria-label={CURRENCY_BANNER_LABEL}>
      <div className="cookie-banner-inner">
        <p>
          {currencyProposal(from, info.plural)} {CURRENCY_PROPOSAL_NOTE}
          {!info.fixed && (
            <>
              {' '}
              <a href={CURRENCY_RATE_SOURCE.href} target="_blank" rel="noopener noreferrer">
                {CURRENCY_RATE_SOURCE.label}
              </a>
            </>
          )}
        </p>
        <div className="cookie-banner-actions">
          <button type="button" className="btn" onClick={onAccept}>
            {currencyAcceptLabel(currency)}
          </button>
          <button type="button" className="btn" onClick={onDecline}>
            {CURRENCY_DECLINE_LABEL}
          </button>
        </div>
      </div>
    </section>
  );
}

/**
 * Proposition de devise : s'affiche pour un visiteur dont le pays n'utilise pas le FCFA (France → euros, Maroc → dirhams,
 * États-Unis → dollars…), qu'il ait accepté, refusé ou pas encore répondu à la bannière des cookies : choisir sa devise n'est pas
 * de la mesure d'audience. Pas sur /cookies, où le choix se fait déjà.
 */
export function CurrencyBanner() {
  const { proposal, acceptProposal, declineProposal } = useCurrency();
  const pathname = usePathname();
  if (!proposal || pathname === PUBLIC_ROUTES.cookies) return null;

  // La carte disparaît : on rend le focus au contenu pour ne pas laisser un utilisateur au clavier « dans le vide ».
  const refocus = () => document.getElementById('contenu')?.focus({ preventScroll: true });

  return (
    <CurrencyProposalCard
      currency={proposal.currency}
      from={proposal.from}
      onAccept={() => void acceptProposal().then(refocus)}
      onDecline={() => {
        declineProposal();
        refocus();
      }}
    />
  );
}
