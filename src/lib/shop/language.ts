// Langues du site : le français est la langue d'origine ; les trois autres sont traduites par Google Traduction
// (widget « Website Translator », piloté par le cookie `googtrans`). Aucune traduction n'est écrite à la main.

export const LANGUAGES = [
  { code: 'fr', label: 'Français' },
  { code: 'en', label: 'English' },
  { code: 'ar', label: 'العربية' },
  { code: 'es', label: 'Español' },
] as const;

export type LanguageCode = (typeof LANGUAGES)[number]['code'];

export const SOURCE_LANGUAGE: LanguageCode = 'fr';
export const TRANSLATE_COOKIE = 'googtrans';
/** Valeur de `includedLanguages` du widget : exactement les langues de la liste (fr, en, ar, es). */
export const INCLUDED_LANGUAGES = LANGUAGES.map((language) => language.code).join(',');
export const GOOGLE_TRANSLATE_SCRIPT = 'https://translate.google.com/translate_a/element.js';
export const TRANSLATE_INIT_CALLBACK = 'googleTranslateElementInit';
/** Un an : le choix de la visiteuse suit toutes les pages. */
const COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export function isLanguageCode(value: unknown): value is LanguageCode {
  return LANGUAGES.some((language) => language.code === value);
}

/** Langue demandée d'après `document.cookie` (« googtrans=/fr/en » ou « /auto/en ») ; le français si absent ou inconnu. */
export function parseTranslateCookie(cookieHeader: string): LanguageCode {
  const entry = cookieHeader.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${TRANSLATE_COOKIE}=`));
  if (!entry) return SOURCE_LANGUAGE;
  let value = entry.slice(TRANSLATE_COOKIE.length + 1);
  try {
    value = decodeURIComponent(value);
  } catch {
    return SOURCE_LANGUAGE;
  }
  const match = /^\/(?:auto|fr)\/([a-z]{2})$/.exec(value);
  return match && isLanguageCode(match[1]) ? match[1] : SOURCE_LANGUAGE;
}

/** Valeur lue par Google : « /fr/en » = de la langue d'origine vers l'anglais. */
export function translateCookieValue(code: LanguageCode): string {
  return `/${SOURCE_LANGUAGE}/${code}`;
}

/**
 * Domaines sous lesquels Google a pu poser le cookie : le nom d'hôte, puis chaque domaine parent précédé d'un point
 * (shop.exemple.com → .shop.exemple.com, .exemple.com). Sert à l'effacer COMPLÈTEMENT au retour au français.
 * Jamais pour une adresse IP ni localhost (un cookie sans domaine suffit).
 */
export function cookieDomains(hostname: string): string[] {
  if (!hostname.includes('.') || /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) return [];
  const parts = hostname.split('.');
  const domains: string[] = [hostname];
  for (let i = 0; i <= parts.length - 2; i += 1) domains.push(`.${parts.slice(i).join('.')}`);
  return domains;
}

/** Les chaînes à écrire dans `document.cookie` pour choisir `code` (français = effacer le cookie partout). */
export function translateCookieWrites(code: LanguageCode, hostname: string, secure: boolean): string[] {
  const flags = `path=/; SameSite=Lax${secure ? '; Secure' : ''}`;
  const domains = ['', ...cookieDomains(hostname).map((domain) => `; domain=${domain}`)];
  if (code === SOURCE_LANGUAGE) {
    return domains.map((domain) => `${TRANSLATE_COOKIE}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; ${flags}${domain}`);
  }
  // Un seul cookie, sur le nom d'hôte seul : celui que Google relit au chargement suivant.
  return [`${TRANSLATE_COOKIE}=${translateCookieValue(code)}; max-age=${COOKIE_MAX_AGE}; ${flags}`];
}
