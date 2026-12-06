'use client';

import { useEffect, useRef, useState } from 'react';
import {
  CATEGORY_TEXTS,
  CHOICE_HINT,
  CHOICE_STATUS,
  CHOICE_TITLE,
  CONSENT_ACCEPT_ALL_LABEL,
  CONSENT_REFUSE_ALL_LABEL,
  PREFERENCES_STATUS,
  TRANSLATION_RESET_NOTE,
} from '@/content/cookies';
import { setConsent, setConsents, setPreferencesConsent } from '@/lib/consent';
import { ConsentRow } from './ConsentRow';
import { NewsletterForm } from './NewsletterForm';
import { useConsent, usePreferencesConsent } from './useConsent';

/** Après l'arrêt d'une traduction, la page (encore traduite) se recharge pour revenir au français : un court instant pour lire pourquoi. */
const RELOAD_DELAY_MS = 1200;

/**
 * « Vos choix » sur /cookies (lot 3) : un interrupteur par catégorie avec son état courant, les nécessaires toujours actifs, le bloc
 * « Offres par e-mail » (hors cookies : inscription avec confirmation, désinscription en un clic). Chaque interrupteur s'applique tout de
 * suite : on peut changer d'avis à tout moment (P-44). Refuser la mesure d'audience efface ce qui avait été gardé, comme avant.
 */
export function CookieChoice({ homeAnalytics = false }: { homeAnalytics?: boolean }) {
  const analytics = useConsent();
  const preferences = usePreferencesConsent();
  const [reloading, setReloading] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const loading = analytics === 'pending' || preferences === 'pending';

  function reloadSoon() {
    setReloading(true);
    timer.current = window.setTimeout(() => window.location.reload(), RELOAD_DELAY_MS);
  }

  function togglePreferences(on: boolean) {
    const { translationCleared } = setPreferencesConsent(on ? 'granted' : 'denied');
    if (translationCleared) reloadSoon();
  }

  function setAll(choice: 'granted' | 'denied') {
    const { translationCleared } = setConsents({ preferences: choice, analytics: choice });
    if (translationCleared) reloadSoon();
  }

  return (
    <section className="cookie-choice" aria-labelledby="choix-actuel">
      <h2 id="choix-actuel">{CHOICE_TITLE}</h2>
      <p className="help-text">{CHOICE_HINT}</p>

      <div className="consent-list">
        <ConsentRow title={CATEGORY_TEXTS.necessary.title} badge={CATEGORY_TEXTS.necessary.badge} description={CATEGORY_TEXTS.necessary.description} checked locked />
        <ConsentRow
          title={CATEGORY_TEXTS.preferences.title}
          description={CATEGORY_TEXTS.preferences.description}
          checked={preferences === 'granted'}
          disabled={loading}
          status={PREFERENCES_STATUS[preferences]}
          onChange={togglePreferences}
        />
        <ConsentRow
          title={CATEGORY_TEXTS.analytics.title}
          description={CATEGORY_TEXTS.analytics.description(homeAnalytics)}
          checked={analytics === 'granted'}
          disabled={loading}
          status={CHOICE_STATUS[analytics]}
          onChange={(on) => setConsent(on ? 'granted' : 'denied')}
        />
      </div>

      <div className="cookie-banner-actions">
        <button type="button" className="btn" onClick={() => setAll('granted')} disabled={loading}>
          {CONSENT_ACCEPT_ALL_LABEL}
        </button>
        <button type="button" className="btn" onClick={() => setAll('denied')} disabled={loading}>
          {CONSENT_REFUSE_ALL_LABEL}
        </button>
      </div>
      {reloading && (
        <p role="status" className="help-text">
          {TRANSLATION_RESET_NOTE}
        </p>
      )}

      <div className="consent-email">
        <h3>
          {CATEGORY_TEXTS.email.title} <span className="consent-row-badge">{CATEGORY_TEXTS.email.badge}</span>
        </h3>
        <p>{CATEGORY_TEXTS.email.description}</p>
        <NewsletterForm hideHeading />
      </div>
    </section>
  );
}
