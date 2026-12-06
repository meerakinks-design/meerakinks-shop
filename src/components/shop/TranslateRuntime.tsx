'use client';

import { useEffect } from 'react';
import { clearPreferencesBrowserData, mayReadPreferences } from '@/lib/consent';
import {
  GOOGLE_TRANSLATE_SCRIPT,
  INCLUDED_LANGUAGES,
  SOURCE_LANGUAGE,
  TRANSLATE_INIT_CALLBACK,
  parseTranslateCookie,
} from '@/lib/shop/language';
import { usePreferencesConsent } from './useConsent';

type TranslateWindow = Window & {
  [TRANSLATE_INIT_CALLBACK]?: () => void;
  google?: { translate?: { TranslateElement: new (options: Record<string, unknown>, elementId: string) => unknown } };
  __kinksDomPatched?: boolean;
};

const HOST_ID = 'google_translate_element';

/**
 * Google Traduction remplace les textes de la page par des balises <font>. React, lui, retire ou déplace ces textes
 * quand il met à jour l'écran (compteur du panier, modals) : sans garde-fou, il plante sur « removeChild » ou
 * « insertBefore » (problème connu, facebook/react#11538). On ignore donc ces deux opérations quand le nœud a déjà
 * été déplacé par la traduction. Posé UNIQUEMENT quand une traduction est active.
 */
function protectReactFromTranslation(win: TranslateWindow) {
  if (win.__kinksDomPatched) return;
  win.__kinksDomPatched = true;
  const { removeChild, insertBefore } = Node.prototype;
  Node.prototype.removeChild = function patchedRemoveChild<T extends Node>(this: Node, child: T): T {
    if (child.parentNode !== this) return child;
    return removeChild.call(this, child) as T;
  };
  Node.prototype.insertBefore = function patchedInsertBefore<T extends Node>(this: Node, node: T, reference: Node | null): T {
    if (reference && reference.parentNode !== this) return node;
    return insertBefore.call(this, node, reference) as T;
  };
}

/**
 * Charge Google Traduction SEULEMENT si la visiteuse a choisi une autre langue que le français (cookie `googtrans`) :
 * en français, aucune requête ne part vers Google. Le widget est caché ; l'interface visible est le <select> du menu.
 * Rattaché aux PRÉFÉRENCES (lot 3) : si elles sont refusées, rien n'est chargé chez Google et le cookie de langue restant est effacé.
 */
export function TranslateRuntime() {
  const preferences = usePreferencesConsent();
  useEffect(() => {
    if (preferences === 'pending') return; // hydratation en cours
    const win = window as TranslateWindow;
    if (!mayReadPreferences(preferences)) {
      if (parseTranslateCookie(document.cookie) !== SOURCE_LANGUAGE) clearPreferencesBrowserData(); // un reste d'avant le refus
      return;
    }
    if (parseTranslateCookie(document.cookie) === SOURCE_LANGUAGE) return;
    if (document.querySelector('script[data-google-translate]')) return;

    protectReactFromTranslation(win);
    win[TRANSLATE_INIT_CALLBACK] = () => {
      const TranslateElement = win.google?.translate?.TranslateElement;
      if (!TranslateElement) return;
      new TranslateElement({ pageLanguage: SOURCE_LANGUAGE, includedLanguages: INCLUDED_LANGUAGES, autoDisplay: false }, HOST_ID);
    };
    const script = document.createElement('script');
    script.src = `${GOOGLE_TRANSLATE_SCRIPT}?cb=${TRANSLATE_INIT_CALLBACK}`;
    script.async = true;
    script.dataset.googleTranslate = '';
    document.body.appendChild(script);
  }, [preferences]);

  return <div id={HOST_ID} className="gt-host" aria-hidden="true" />;
}
