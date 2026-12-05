// Newsletter (lot 2) : réglages, limites et chemins. Une seule source pour le serveur, les formulaires et les textes légaux.

/**
 * Version du texte de consentement. À CHANGER dès que la phrase de la case ou les engagements de la politique de confidentialité changent :
 * chaque inscription garde la version qu'elle a acceptée (preuve du consentement).
 */
export const NEWSLETTER_CONSENT_VERSION = '2026-12-01';

export const NEWSLETTER_SOURCES = ['FOOTER', 'CONTACT', 'ORDER'] as const;
export type NewsletterSourceValue = (typeof NEWSLETTER_SOURCES)[number];
export const NEWSLETTER_STATUSES = ['PENDING', 'ACTIVE', 'UNSUBSCRIBED'] as const;
export type NewsletterStatusValue = (typeof NEWSLETTER_STATUSES)[number];

export const NEWSLETTER_EMAIL_MAX = 254;

/** Un seul e-mail de confirmation par adresse et par 24 h : le formulaire ne peut pas servir à arroser une boîte. */
export const CONFIRMATION_COOLDOWN_HOURS = 24;

/** Une inscription jamais confirmée est supprimée après ce délai (tâche de rétention). */
export const PENDING_PURGE_DAYS = 7;

/** Limites de débit du formulaire d'inscription : par visiteur (IP pseudonymisée) et globale. */
export const NEWSLETTER_RATE_LIMITS = {
  perIp: { limit: 5, windowSeconds: 3600 },
  perEmail: { limit: 3, windowSeconds: 24 * 3600 },
  global: { limit: 300, windowSeconds: 3600 },
} as const;

/** Limite des actions par jeton (confirmation, désinscription) : une personne ne tente pas des centaines de jetons. */
export const NEWSLETTER_TOKEN_RATE_LIMIT = { limit: 30, windowSeconds: 3600 } as const;

/** Jeton : 32 octets aléatoires en base64url = 43 caractères. */
export const NEWSLETTER_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** Envoi d'une campagne : e-mails par appel (Resend accepte 100 au plus par lot) et budget de temps d'un appel. */
export const NEWSLETTER_BATCH_SIZE = 50;
export const NEWSLETTER_TIME_BUDGET_MS = 25_000;
export const NEWSLETTER_CRON_TIME_BUDGET_MS = 40_000;
export const NEWSLETTER_REQUEST_TIMEOUT_MS = 15_000;

/** Annonce de promotion : nombre maximal de cartes produit dans l'e-mail (Gmail coupe un message au-delà de ~100 Ko). Le reste est sur le site. */
export const PROMO_EMAIL_MAX_PRODUCTS = 20;

/** Reprises d'un envoi : attente croissante (minutes), puis abandon. */
export const NEWSLETTER_MAX_ATTEMPTS = 5;
export const NEWSLETTER_RETRY_DELAYS_MINUTES: readonly [number, ...number[]] = [5, 30, 120, 360];
/** Un envoi « réservé » dont l'exécution a été interrompue redevient disponible après ce délai. */
export const NEWSLETTER_LEASE_MINUTES = 10;

export const NEWSLETTER_API_PATH = '/api/v1/newsletter';
export const NEWSLETTER_CONFIRM_API_PATH = '/api/v1/newsletter/confirm';
export const NEWSLETTER_UNSUBSCRIBE_API_PATH = '/api/v1/newsletter/unsubscribe';
export const NEWSLETTER_CONFIRM_PAGE_PATH = '/newsletter/confirmation';
export const NEWSLETTER_UNSUBSCRIBE_PAGE_PATH = '/newsletter/desabonnement';

export const ADMIN_SUBSCRIBERS_PATH = '/admin/abonnes';
export const ADMIN_CAMPAIGNS_PATH = '/admin/campagnes';
