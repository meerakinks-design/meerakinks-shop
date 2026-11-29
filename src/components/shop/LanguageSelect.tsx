'use client';

import { useEffect, useId, useState } from 'react';
import {
  LANGUAGES,
  SOURCE_LANGUAGE,
  isLanguageCode,
  parseTranslateCookie,
  translateCookieWrites,
  type LanguageCode,
} from '@/lib/shop/language';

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
 * Les noms des langues sont écrits dans leur langue et marqués `translate="no"` : Google ne doit jamais les traduire.
 */
export function LanguageSelect() {
  const id = useId();
  const [language, setLanguage] = useState<LanguageCode>(SOURCE_LANGUAGE);

  // Lu après l'affichage (jamais pendant le rendu serveur) : pas de décalage entre serveur et navigateur.
  useEffect(() => {
    setLanguage(parseTranslateCookie(document.cookie));
  }, []);

  function choose(value: string) {
    if (!isLanguageCode(value) || value === language) return;
    setLanguage(value);
    for (const cookie of translateCookieWrites(value, window.location.hostname, window.location.protocol === 'https:')) {
      document.cookie = cookie;
    }
    // Le menu est ouvert par l'ancre #menu : on la retire pour qu'il ne se rouvre pas après le rechargement.
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    window.location.reload();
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
    </div>
  );
}
