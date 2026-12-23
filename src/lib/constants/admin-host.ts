// Back-office sur son propre sous-domaine (par ex. office.exemple.com). Importé par le middleware (runtime Edge) et par next.config :
// ce fichier ne doit rien importer de Node ni de Prisma.
//
// Variable ADMIN_HOST (facultative, côté serveur uniquement). Absente : rien ne change, l'admin reste sur /admin du site.
// Renseignée (en Production seulement) : l'admin n'est servi QUE sur ce domaine ; le site public répond « introuvable » à /admin et
// à /api/v1/admin ; et le sous-domaine renvoie tout le reste vers le site public.

/** « https://Office.Exemple.com:443/admin » → « office.exemple.com » ; null si vide ou invalide. */
export function normalizeAdminHost(raw: string | null | undefined): string | null {
  const value = (raw ?? '').trim().toLowerCase().replace(/^[a-z][a-z\d+.-]*:\/\//, '').split(/[/?#]/)[0]?.replace(/:\d+$/, '') ?? '';
  return /^[a-z\d]([a-z\d-]*[a-z\d])?(\.[a-z\d]([a-z\d-]*[a-z\d])?)+$/.test(value) ? value : null;
}

/** Le domaine du back-office configuré, ou null. */
export const configuredAdminHost = (): string | null => normalizeAdminHost(process.env.ADMIN_HOST);

/** En-tête Host d'une requête, sans le port, en minuscules. */
export const requestHostname = (hostHeader: string | null | undefined): string => (hostHeader ?? '').trim().toLowerCase().replace(/:\d+$/, '');

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Le back-office doit-il répondre « introuvable » à cette requête ? Vrai seulement si un domaine d'admin est configuré ET que la requête arrive
 * par un autre domaine (site public, adresse *.vercel.app, aperçu). Le poste local n'est jamais bloqué.
 */
export function adminBlockedOnHost(hostHeader: string | null | undefined, adminHost: string | null = configuredAdminHost()): boolean {
  if (!adminHost) return false;
  const host = requestHostname(hostHeader);
  return host !== adminHost && !LOCAL_HOSTS.has(host);
}

/** Adresse du back-office (origine sans barre finale) : le domaine d'admin s'il existe, sinon l'adresse du site ; null si aucune. */
export function adminOrigin(siteUrl: string | null | undefined, adminHost: string | null = configuredAdminHost()): string | null {
  if (adminHost) return `https://${adminHost}`;
  const site = (siteUrl ?? '').trim();
  if (!site) return null;
  try {
    return new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(site) ? site : `https://${site}`).origin;
  } catch {
    return null;
  }
}

/** Adresse de la boutique pour les liens « Voir la boutique » du back-office : absolue quand l'admin vit sur son sous-domaine. */
export function shopHomeHref(siteUrl: string | null | undefined): string {
  const site = (siteUrl ?? '').trim();
  if (!site) return '/';
  try {
    return `${new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(site) ? site : `https://${site}`).origin}/`;
  } catch {
    return '/';
  }
}

/** Chemins que le sous-domaine d'admin sert lui-même ; tout le reste est renvoyé vers le site public (voir next.config.mjs). */
export const ADMIN_HOST_OWN_PATHS = ['admin', 'api/v1/admin', '_next'] as const;
