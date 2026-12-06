'use client';

import { useEffect, useId, useState } from 'react';
import { PREFERENCES_PROMPT } from '@/content/cookies';
import { mayReadPreferences, setPreferencesConsent } from '@/lib/consent';
import {
  LANGUAGES,
  SOURCE_LANGUAGE,
  isLanguageCode,
  parseTranslateCookie,
  translateCookieWrites,
  type LanguageCode,
} from '@/lib/shop/language';
import { usePreferencesConsent } from './useConsent';

function GlobeIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.6 2.5 3.9 5.5 3.9 9s-1.3 6.5-3.9 9c-2.6-2.5-3.9-5.5-3.9-9S9.4 5.5 12 3Z" />
    </svg>
  );
}

/**
 * Choix de la langue (menu hamburger) : Français, English, العربية, Español. Le choix est enregistré dans le cookie
 * `googtrans` que lit Google Traduction, puis la page se recharge : `TranslateRuntime` (dans le layout) charge alors
 * Google et traduit le site. Le français ne charge rien chez Google.
 *
 * Rattaché aux PRÉFÉRENCES (lot 3) : traduire installe un cookie et charge un service tiers, donc il faut les avoir activées. Quand
 * elles ne le sont pas, choisir une autre langue ouvre une phrase avec UN bouton (« Activer et traduire ») : un geste explicite,
 * pour cette seule catégorie. Revenir au français ne demande rien.
 *
 * Les noms des langues sont écrits dans leur langue et marqués `translate="no"` : Google ne doit jamais les traduire.
 */
export function LanguageSelect() {
  const id = useId();
  const preferences = usePreferencesConsent();
  const [language, setLanguage] = useState<LanguageCode>(SOURCE_LANGUAGE);
  /** Langue demandée en attendant l'accord sur les préférences (le menu reste sur la langue actuelle). */
  const [asking, setAsking] = useState<LanguageCode | null>(null);

  // Lu après l'affichage (jamais pendant le rendu serveur) : pas de décalage entre serveur et navigateur. Préférences refusées : français.
  useEffect(() => {
    if (preferences === 'pending') return;
    setLanguage(mayReadPreferences(preferences) ? parseTranslateCookie(document.cookie) : SOURCE_LANGUAGE);
  }, [preferences]);

  function apply(value: LanguageCode) {
    setLanguage(value);
    for (const cookie of translateCookieWrites(value, window.location.hostname, window.location.protocol === 'https:')) {
      document.cookie = cookie;
    }
    // Le menu est ouvert par l'ancre #menu : on la retire pour qu'il ne se rouvre pas après le rechargement.
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    window.location.reload();
  }

  function choose(value: string) {
    if (!isLanguageCode(value) || value === language) return;
    if (value === SOURCE_LANGUAGE || preferences === 'granted') {
      setAsking(null);
      apply(value);
      return;
    }
    setAsking(value); // une autre langue sans « oui » aux préférences : on demande, sans rien écrire ni charger
  }

  function acceptAndTranslate() {
    if (!asking) return;
    setPreferencesConsent('granted');
    apply(asking);
  }

  return (
    <div className="menu-lang" data-rise="">
      <span className="menu-lang-icon" aria-hidden="true">
        <GlobeIcon />
      </span>
      <label className="visually-hidden" htmlFor={id}>
        Langue
      </label>
      <select id={id} className="menu-lang-select" value={language} onChange={(event) => choose(event.target.value)} translate="no" lang="fr">
        {LANGUAGES.map((item) => (
          <option key={item.code} value={item.code} lang={item.code}>
            {item.label}
          </option>
        ))}
      </select>
      {asking && (
        <div className="menu-lang-note consent-prompt" role="group" aria-label={PREFERENCES_PROMPT.languageAccept}>
          <p>{PREFERENCES_PROMPT.language}</p>
          <div className="cookie-banner-actions">
            <button type="button" className="btn" onClick={acceptAndTranslate} autoFocus>
              {PREFERENCES_PROMPT.languageAccept}
            </button>
            <button type="button" className="btn" onClick={() => setAsking(null)}>
              {PREFERENCES_PROMPT.languageCancel}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
