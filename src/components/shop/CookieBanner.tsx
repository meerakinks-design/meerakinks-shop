'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  CATEGORY_TEXTS,
  CONSENT_ACCEPT_ALL_LABEL,
  CONSENT_BANNER_LABEL,
  CONSENT_CUSTOMIZE_LABEL,
  CONSENT_LEARN_MORE_LABEL,
  CONSENT_REFUSE_ALL_LABEL,
  CONSENT_SAVE_LABEL,
  bannerText,
} from '@/content/cookies';
import { setConsents, type ConsentChoice } from '@/lib/consent';
import { PUBLIC_ROUTES } from '@/lib/constants/routes';
import { ConsentRow } from './ConsentRow';
import { useConsent } from './useConsent';

/**
 * Bannière de consentement (P-44), par catégories (lot 3). Elle ne bloque rien : le site reste utilisable, le panier et la commande
 * aussi. « Tout accepter », « Tout refuser » et « Personnaliser » ont exactement le même poids visuel. « Personnaliser » ouvre un
 * interrupteur par catégorie, tous éteints au départ (jamais précochés). Elle n'apparaît que lorsqu'aucun choix sur la mesure d'audience
 * n'est enregistré : un visiteur qui avait déjà choisi AVANT la mise à jour ne la revoit pas (son choix est conservé). Jamais pendant le
 * rendu serveur (le HTML statique est identique pour tous), et pas sur /cookies, où le choix se fait déjà.
 */
export function CookieBanner({ homeAnalytics }: { homeAnalytics: boolean }) {
  const state = useConsent();
  const pathname = usePathname();
  const [customizing, setCustomizing] = useState(false);
  const [draft, setDraft] = useState({ preferences: false, analytics: false });
  if (state !== 'unset' || pathname === PUBLIC_ROUTES.cookies) return null;

  function save(choices: { preferences: ConsentChoice; analytics: ConsentChoice }) {
    const { translationCleared } = setConsents(choices);
    if (translationCleared) window.location.reload();
    // La bannière disparaît : on rend le focus au contenu pour ne pas laisser un utilisateur au clavier « dans le vide ».
    document.getElementById('contenu')?.focus({ preventScroll: true });
  }

  return (
    <section className="cookie-banner" aria-label={CONSENT_BANNER_LABEL}>
      <div className="cookie-banner-inner">
        <p>
          {bannerText(homeAnalytics)}{' '}
          <Link href={PUBLIC_ROUTES.cookies}>{CONSENT_LEARN_MORE_LABEL}</Link>
        </p>

        {customizing && (
          <div className="consent-panel" id="cookie-banner-panel">
            <ConsentRow title={CATEGORY_TEXTS.necessary.title} badge={CATEGORY_TEXTS.necessary.badge} description={CATEGORY_TEXTS.necessary.description} checked locked />
            <ConsentRow title={CATEGORY_TEXTS.preferences.title} description={CATEGORY_TEXTS.preferences.description} checked={draft.preferences} onChange={(checked) => setDraft((current) => ({ ...current, preferences: checked }))} />
            <ConsentRow title={CATEGORY_TEXTS.analytics.title} description={CATEGORY_TEXTS.analytics.description(homeAnalytics)} checked={draft.analytics} onChange={(checked) => setDraft((current) => ({ ...current, analytics: checked }))} />
            <button type="button" className="btn consent-panel-save" onClick={() => save({ preferences: draft.preferences ? 'granted' : 'denied', analytics: draft.analytics ? 'granted' : 'denied' })}>
              {CONSENT_SAVE_LABEL}
            </button>
          </div>
        )}

        <div className="cookie-banner-actions">
          <button type="button" className="btn" onClick={() => save({ preferences: 'granted', analytics: 'granted' })}>
            {CONSENT_ACCEPT_ALL_LABEL}
          </button>
          <button type="button" className="btn" onClick={() => save({ preferences: 'denied', analytics: 'denied' })}>
            {CONSENT_REFUSE_ALL_LABEL}
          </button>
          {/* « Personnaliser » reste au même endroit (le focus clavier ne se perd pas) : il ouvre et referme le panneau. */}
          <button type="button" className="btn" aria-expanded={customizing} aria-controls="cookie-banner-panel" onClick={() => setCustomizing((open) => !open)}>
            {CONSENT_CUSTOMIZE_LABEL}
          </button>
        </div>
      </div>
    </section>
  );
}
