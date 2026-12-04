import {
  NEWSLETTER_CONFIRM_PAGE_PATH,
  NEWSLETTER_UNSUBSCRIBE_API_PATH,
  NEWSLETTER_UNSUBSCRIBE_PAGE_PATH,
} from '@/lib/constants/newsletter';

// Liens des e-mails de la newsletter. Fonctions PURES : la base du site est passée par l'appelant. Un lien d'e-mail est toujours ABSOLU
// (sans NEXT_PUBLIC_SITE_URL, on n'envoie rien). Le jeton est la seule donnée du lien : jamais l'adresse e-mail.

const withToken = (base: string, path: string, token: string): string => {
  const url = new URL(path, base);
  url.searchParams.set('token', token);
  return url.toString();
};

/** Page « Confirmer mon inscription » (un bouton : un scanner de liens ne confirme pas à la place de la personne). */
export const confirmationUrl = (siteUrl: string, token: string): string => withToken(siteUrl, NEWSLETTER_CONFIRM_PAGE_PATH, token);

/** Page « Se désinscrire » (lien visible dans l'e-mail). */
export const unsubscribePageUrl = (siteUrl: string, token: string): string => withToken(siteUrl, NEWSLETTER_UNSUBSCRIBE_PAGE_PATH, token);

/** Désinscription en un clic (RFC 8058) : adresse de l'en-tête List-Unsubscribe, appelée en POST par Gmail et Apple Mail. */
export const unsubscribeOneClickUrl = (siteUrl: string, token: string): string => withToken(siteUrl, NEWSLETTER_UNSUBSCRIBE_API_PATH, token);

/** En-têtes de désinscription des e-mails de campagne : un clic dans Gmail, sans ouvrir de page. */
export function unsubscribeHeaders(siteUrl: string, token: string): Record<string, string> {
  return {
    'List-Unsubscribe': `<${unsubscribeOneClickUrl(siteUrl, token)}>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  };
}

/** Adresse de la boutique avec le filtre « offres » (bouton unique de l'annonce). */
export const offersUrl = (siteUrl: string): string => new URL('/?filtre=offres#boutique', siteUrl).toString();
