// Consentement par catégorie (cahier P-44, D-17, D-22 ; lot 3 du plan).
//
// Trois niveaux, un seul vocabulaire :
//  - NÉCESSAIRES (choix mémorisé, panier, reçu, repère du jeu) : toujours actifs, aucun consentement à demander ;
//  - PRÉFÉRENCES (devise d'affichage, langue) : cookie `boutique_consent_prefs` ;
//  - MESURE D'AUDIENCE (analytique maison, Vercel Web Analytics, alerte « nouvelle visite ») : cookie `boutique_consent`,
//    INCHANGÉ depuis le premier jour : un visiteur qui avait déjà choisi ne revoit pas la bannière.
// Les offres par e-mail ne sont pas un cookie : elles passent par l'inscription avec confirmation (lot 2).
//
// Chaque choix est mémorisé dans un cookie PROPRE au site (aucun service tiers), lisible côté navigateur ET côté serveur :
// l'analytique maison refuse tout envoi sans consentement. Ce module est isomorphe : les fonctions pures (parse / serialize)
// servent partout ; les fonctions « navigateur » ne font rien quand `document` n'existe pas (rendu serveur, tests).
//
// Règle de lecture des PRÉFÉRENCES : « granted » lit ET écrit les cookies ; « denied » ignore et efface ce qui existait ;
// « unset » (visiteur d'avant la mise à jour, qui n'a jamais été interrogé sur les préférences) CONSERVE ce qu'il avait déjà choisi
// lui-même (devise, langue), sans rien écrire de nouveau tant qu'il n'a pas dit oui.

import { CURRENCY_CHECKED_KEY, CURRENCY_COOKIE_NAME } from '@/lib/currency';
import { SOURCE_LANGUAGE, TRANSLATE_COOKIE, parseTranslateCookie, translateCookieWrites } from '@/lib/shop/language';

export const CONSENT_COOKIE_NAME = 'boutique_consent';
/** Cookie des PRÉFÉRENCES (devise, langue) : même forme et même durée que le choix d'audience, nom distinct (lot 3). */
export const PREFERENCES_COOKIE_NAME = 'boutique_consent_prefs';
/** Durée de mémorisation du choix 🟡 (à valider avec la cliente et le professionnel, cahier P-44). */
export const CONSENT_COOKIE_DAYS = 180;
export const CONSENT_CHANGE_EVENT = 'boutique:consent-change';

export type ConsentChoice = 'granted' | 'denied';
/** Les deux catégories qui demandent un accord (les nécessaires n'en demandent pas, les offres par e-mail ne sont pas des cookies). */
export type ConsentCategory = 'analytics' | 'preferences';
export const CONSENT_CATEGORY_COOKIES: Record<ConsentCategory, string> = { analytics: CONSENT_COOKIE_NAME, preferences: PREFERENCES_COOKIE_NAME };
/**
 * - `pending` : rendu serveur / hydratation en cours — on ne sait pas encore (on n'affiche rien, on ne mesure rien) ;
 * - `unset`   : aucun choix enregistré — la bannière s'affiche, rien n'est mesuré ;
 * - `granted` / `denied` : choix enregistré.
 */
export type ConsentState = 'pending' | 'unset' | ConsentChoice;

/**
 * Identifiants de l'analytique maison dans le navigateur, effacés au refus (étape 10).
 * 🟡 Le nom définitif est fixé à la construction de l'étape 10 : la liste est ici pour que « Refuser » les
 * efface dès qu'ils existent. Vercel Web Analytics ne pose pas de cookie : rien à effacer pour lui.
 */
export const ANALYTICS_COOKIE_NAMES = ['boutique_vid'] as const;
/** `boutique_arrival` : repère de l'onglet (sessionStorage) indiquant que l'arrivée a déjà été signalée. */
export const ANALYTICS_STORAGE_KEYS = ['boutique_vid', 'boutique_arrival'] as const;

// ---------- Fonctions pures ----------

export function parseConsent(value: string | null | undefined): ConsentChoice | null {
  return value === 'granted' || value === 'denied' ? value : null;
}

/** Lit le choix d'UN cookie de consentement dans un en-tête `Cookie` (navigateur : `document.cookie` ; serveur : `request.headers`). */
export function readChoiceFromCookieHeader(name: string, header: string | null | undefined): ConsentChoice | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator === -1) continue;
    if (part.slice(0, separator).trim() !== name) continue;
    return parseConsent(part.slice(separator + 1).trim());
  }
  return null;
}

/** Choix sur la MESURE D'AUDIENCE (cookie `boutique_consent`, inchangé). */
export function readConsentFromCookieHeader(header: string | null | undefined): ConsentChoice | null {
  return readChoiceFromCookieHeader(CONSENT_COOKIE_NAME, header);
}

/** Choix sur les PRÉFÉRENCES (cookie `boutique_consent_prefs`). */
export function readPreferencesFromCookieHeader(header: string | null | undefined): ConsentChoice | null {
  return readChoiceFromCookieHeader(PREFERENCES_COOKIE_NAME, header);
}

export function serializeChoiceCookie(name: string, choice: ConsentChoice, options: { secure: boolean }): string {
  const attributes = [
    `${name}=${choice}`,
    'Path=/',
    `Max-Age=${CONSENT_COOKIE_DAYS * 24 * 60 * 60}`,
    'SameSite=Lax',
  ];
  if (options.secure) attributes.push('Secure');
  return attributes.join('; ');
}

export function serializeConsentCookie(choice: ConsentChoice, options: { secure: boolean }): string {
  return serializeChoiceCookie(CONSENT_COOKIE_NAME, choice, options);
}

export function serializeCookieDeletion(name: string, options: { secure: boolean }): string {
  const attributes = [`${name}=`, 'Path=/', 'Max-Age=0', 'SameSite=Lax'];
  if (options.secure) attributes.push('Secure');
  return attributes.join('; ');
}

// ---------- Navigateur ----------

// Si le navigateur refuse d'enregistrer le cookie (cookies bloqués), le choix vaut pour la page ouverte :
// sans cela, la bannière réapparaîtrait aussitôt après « Refuser ».
let memoryChoice: ConsentChoice | null = null;

function isSecurePage(): boolean {
  return typeof location !== 'undefined' && location.protocol === 'https:';
}

/** Choix actuel (null = aucun). Ne lève jamais. */
export function readConsent(): ConsentChoice | null {
  if (typeof document === 'undefined') return null;
  try {
    return readConsentFromCookieHeader(document.cookie) ?? memoryChoice;
  } catch {
    return memoryChoice;
  }
}

export function getConsentSnapshot(): ConsentState {
  return readConsent() ?? 'unset';
}

/** Rendu serveur et hydratation : « pending », pour que le HTML statique soit identique pour tous. */
export function getServerConsentSnapshot(): ConsentState {
  return 'pending';
}

/** Abonnement pour `useSyncExternalStore` : changement dans cet onglet, ou dans un autre (au retour sur l'onglet). */
export function subscribeConsent(onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  window.addEventListener(CONSENT_CHANGE_EVENT, onChange);
  window.addEventListener('focus', onChange);
  return () => {
    window.removeEventListener(CONSENT_CHANGE_EVENT, onChange);
    window.removeEventListener('focus', onChange);
  };
}

/** Identifiant du visiteur posé par l'analytique maison, s'il existe dans ce navigateur. */
function readVisitorCookie(): string | null {
  try {
    const match = document.cookie.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${ANALYTICS_COOKIE_NAMES[0]}=`));
    return match ? decodeURIComponent(match.slice(ANALYTICS_COOKIE_NAMES[0].length + 1)) : null;
  } catch {
    return null;
  }
}

/**
 * Au refus, demande aussi au serveur d'effacer ce qu'il a enregistré pour CE navigateur (visite et événements). À
 * appeler AVANT la suppression du cookie : c'est lui qui porte l'identifiant. Jamais bloquant, jamais d'erreur visible.
 */
function requestServerErasure(): void {
  const visitorKey = readVisitorCookie();
  if (!visitorKey || typeof fetch !== 'function') return;
  try {
    void fetch('/api/v1/track/forget', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ visitorKey }) }).catch(() => undefined);
  } catch {
    /* l'effacement dans le navigateur a lieu quand même */
  }
}

/** Efface ce que l'analytique maison a pu enregistrer dans ce navigateur (appelé au refus). */
export function clearAnalyticsBrowserData(): void {
  if (typeof document === 'undefined') return;
  const secure = isSecurePage();
  try {
    for (const name of ANALYTICS_COOKIE_NAMES) document.cookie = serializeCookieDeletion(name, { secure });
  } catch {
    /* cookies indisponibles : rien à effacer */
  }
  for (const storage of ['localStorage', 'sessionStorage'] as const) {
    try {
      for (const key of ANALYTICS_STORAGE_KEYS) window[storage].removeItem(key);
    } catch {
      /* stockage indisponible */
    }
  }
}

/** Enregistre le choix. « Refuser » efface aussi ce qui concerne ce navigateur (cahier P-44). */
export function setConsent(choice: ConsentChoice): void {
  if (typeof document === 'undefined') return;
  try {
    document.cookie = serializeConsentCookie(choice, { secure: isSecurePage() });
  } catch {
    /* cookies bloqués : on retombe sur la mémoire de la page */
  }
  let stored: ConsentChoice | null = null;
  try {
    stored = readConsentFromCookieHeader(document.cookie);
  } catch {
    stored = null;
  }
  memoryChoice = stored === choice ? null : choice;
  if (choice === 'denied') {
    requestServerErasure();
    clearAnalyticsBrowserData();
  }
  window.dispatchEvent(new Event(CONSENT_CHANGE_EVENT));
}

// ---------- Préférences (devise, langue) ----------

// Même repli que pour la mesure d'audience : cookies bloqués, le choix vaut pour la page ouverte.
let memoryPreferences: ConsentChoice | null = null;

/** Choix actuel sur les préférences (null = aucun). Ne lève jamais. */
export function readPreferencesConsent(): ConsentChoice | null {
  if (typeof document === 'undefined') return null;
  try {
    return readPreferencesFromCookieHeader(document.cookie) ?? memoryPreferences;
  } catch {
    return memoryPreferences;
  }
}

export function getPreferencesSnapshot(): ConsentState {
  return readPreferencesConsent() ?? 'unset';
}

/** Rendu serveur et hydratation : « pending » (le HTML statique est identique pour tous). */
export function getServerPreferencesSnapshot(): ConsentState {
  return 'pending';
}

/**
 * Efface ce que les préférences ont pu enregistrer dans ce navigateur : la devise choisie, le repère « pays déjà vérifié » et la langue
 * (cookie lu par Google Traduction, effacé sous tous ses domaines possibles). `translationCleared` : une traduction était active, la page
 * affichée est encore traduite : l'appelant la recharge pour revenir au français.
 */
export function clearPreferencesBrowserData(): { translationCleared: boolean } {
  if (typeof document === 'undefined') return { translationCleared: false };
  const secure = isSecurePage();
  let translationCleared = false;
  try {
    translationCleared = parseTranslateCookie(document.cookie) !== SOURCE_LANGUAGE;
    document.cookie = serializeCookieDeletion(CURRENCY_COOKIE_NAME, { secure });
    const hostname = (typeof location !== 'undefined' && location.hostname) || '';
    for (const cookie of translateCookieWrites(SOURCE_LANGUAGE, hostname, secure)) document.cookie = cookie;
  } catch {
    /* cookies indisponibles : rien à effacer */
  }
  try {
    window.sessionStorage.removeItem(CURRENCY_CHECKED_KEY);
  } catch {
    /* stockage indisponible */
  }
  return { translationCleared };
}

/** Enregistre le choix sur les préférences. « Refuser » efface aussi la devise et la langue gardées dans ce navigateur. */
export function setPreferencesConsent(choice: ConsentChoice): { translationCleared: boolean } {
  if (typeof document === 'undefined') return { translationCleared: false };
  try {
    document.cookie = serializeChoiceCookie(PREFERENCES_COOKIE_NAME, choice, { secure: isSecurePage() });
  } catch {
    /* cookies bloqués : on retombe sur la mémoire de la page */
  }
  let stored: ConsentChoice | null = null;
  try {
    stored = readPreferencesFromCookieHeader(document.cookie);
  } catch {
    stored = null;
  }
  memoryPreferences = stored === choice ? null : choice;
  const result = choice === 'denied' ? clearPreferencesBrowserData() : { translationCleared: false };
  window.dispatchEvent(new Event(CONSENT_CHANGE_EVENT));
  return result;
}

/** Enregistre les deux choix d'un coup (bannière, page « Gérer mes cookies »). Ne recharge rien : l'appelant le fait si `translationCleared`. */
export function setConsents(choices: Record<ConsentCategory, ConsentChoice>): { translationCleared: boolean } {
  setConsent(choices.analytics);
  return setPreferencesConsent(choices.preferences);
}

/** Les préférences permettent-elles de LIRE un cookie de devise ou de langue déjà présent ? Sauf refus, oui (voir la règle en tête de fichier). */
export function mayReadPreferences(state: ConsentState): boolean {
  return state !== 'denied';
}

/** Les préférences permettent-elles d'ÉCRIRE un cookie de devise ou de langue ? Seulement après un « oui ». */
export function mayWritePreferences(state: ConsentState): boolean {
  return state === 'granted';
}
