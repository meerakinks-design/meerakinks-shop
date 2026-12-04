// Limites des offres GRATUITES des services surveillés (lot 4, /admin/infrastructure), seuils d'alerte et durées.
//
// Les fournisseurs changent leurs offres : AUCUN chiffre n'est écrit ailleurs que dans ce fichier (ni dans l'interface, ni dans
// les e-mails : ils lisent ces constantes). Chaque valeur porte sa source et la date de vérification. Si la boutique passe à une
// offre payante, ou si un fournisseur modifie son offre, on change la valeur ICI et rien d'autre.
//
// Unités : octets en base 1 000 (1 Go = 1 000 000 000 octets), le plus petit des deux usages courants : on alerte plutôt trop tôt
// que trop tard.

/** Date à laquelle toutes les limites ci-dessous ont été relues sur les pages officielles des fournisseurs. */
export const LIMITS_VERIFIED_ON = '2026-12-01';

const GB = 1_000_000_000;

/**
 * Resend, offre Free : 100 e-mails par jour (remise à zéro à minuit UTC) et 3 000 par mois ; les e-mails REÇUS comptent aussi.
 * Source : resend.com/docs/knowledge-base/account-quotas-and-limits (vérifié le 2026-12-01).
 */
export const RESEND_LIMITS = {
  emails_day: 100,
  emails_month: 3_000,
} as const;

/**
 * Neon, offre Free (par projet) : 1 Go de stockage Postgres (passé de 0,5 à 1 Go en 2026 : certaines pages anciennes du
 * fournisseur indiquent encore 0,5 Go), 100 heures de calcul (CU-heures) par mois, 5 Go de transfert public par mois.
 * Source : neon.com/faqs/free-plan-limits-and-quotas, mise à jour du 2026-11-03 (vérifié le 2026-12-01).
 */
export const NEON_LIMITS = {
  storage_bytes: 1 * GB,
  compute_cu_hours: 100,
  transfer_bytes: 5 * GB,
} as const;

/**
 * Cloudinary, offre Free : 25 crédits par mois (1 crédit = 1 000 transformations, ou 1 Go de stockage, ou 1 Go de bande passante).
 * L'API d'usage renvoie elle-même la limite du compte : cette valeur ne sert que si la réponse ne la contient pas.
 * Source : cloudinary.com/pricing et Admin API « usage » (vérifié le 2026-12-01).
 */
export const CLOUDINARY_LIMITS = {
  credits: 25,
} as const;

/**
 * Vercel, offre Hobby (par mois) : 100 Go de transfert de données rapide, 1 000 000 de requêtes CDN, 1 000 000 d'appels de fonctions.
 * Source : vercel.com/docs/plans/hobby, page mise à jour le 2026-09-14 (vérifié le 2026-12-01).
 */
export const VERCEL_LIMITS = {
  fast_data_transfer_bytes: 100 * GB,
  cdn_requests: 1_000_000,
  function_invocations: 1_000_000,
} as const;

/**
 * L'offre Hobby de Vercel est réservée à l'usage personnel et non commercial (« fair use guidelines »). Tant que le site est sur
 * Hobby, la page Infrastructure affiche un rappel à relire avant la vraie mise en vente. Passer à `'pro'` retire le rappel (et il
 * faut alors aussi mettre à jour VERCEL_LIMITS).
 */
export const VERCEL_PLAN: 'hobby' | 'pro' = 'hobby';

/** Seuils de consommation, en % de la limite (cahier : plan promotions/newsletter/cookies/monitoring, §8.2). Du plus bas au plus haut. */
export const USAGE_THRESHOLDS = {
  ATTENTION: 70, // à partir de 70 % : badge jaune + e-mail
  WARNING: 85, // à partir de 85 % : préparer l'optimisation
  CRITICAL: 95, // à partir de 95 % : intervention prioritaire
  LIMIT: 100, // 100 % et plus : limite atteinte
} as const;

/** Durée de conservation des relevés et des alertes de surveillance (aucune donnée personnelle : seulement des compteurs). */
export const MONITORING_RETENTION_DAYS = 400;

/** Une mesure (API, base, comptage) plus ancienne que ça est signalée « ancienne » : la tâche quotidienne aurait dû la renouveler. */
export const MONITORING_STALE_AFTER_HOURS = 48;

/** Bouton « Actualiser » : une seule collecte par fenêtre de cette durée, pour tous les comptes (jamais de rafale vers les fournisseurs). */
export const MONITORING_REFRESH_WINDOW_SECONDS = 60;

/** Délai maximal d'UN appel à un fournisseur. Un service lent ne doit jamais bloquer la page ni les autres services. */
export const MONITORING_REQUEST_TIMEOUT_MS = 10_000;
/** Reprises après un échec passager (réseau, délai, 429, 5xx) : une seule, après une attente croissante. */
export const MONITORING_RETRIES = 1;
export const MONITORING_RETRY_WAIT_MS = 600;

/** Nombre de jours d'historique tracés dans les courbes. */
export const MONITORING_HISTORY_DAYS = 30;

/** Tableaux de bord des fournisseurs (liens de chaque carte). */
export const SERVICE_DASHBOARD_URLS = {
  NEON: 'https://console.neon.tech',
  CLOUDINARY: 'https://console.cloudinary.com',
  VERCEL: 'https://vercel.com/dashboard',
  RESEND: 'https://resend.com/overview',
} as const;

export const MONITORING_PATH = '/admin/infrastructure';
export const MONITORING_REFRESH_API_PATH = '/api/v1/admin/monitoring/refresh';
export const MONITORING_USAGE_API_PATH = '/api/v1/admin/monitoring/usage';

/**
 * Newsletter (lot 2) : part du quota d'e-mails du jour gardée pour les e-mails de COMMANDE (accusé de réception, alerte de la vendeuse,
 * statut) et de confirmation d'inscription. Une campagne ne s'en sert jamais : les alertes de commande ne sont donc jamais retardées.
 */
export const ORDER_EMAIL_DAILY_RESERVE = 40;

/** Plafond quotidien de la newsletter = limite Resend du jour − réserve. Dérivé de RESEND_LIMITS : changer la limite change le plafond. */
export const NEWSLETTER_DAILY_CAP = RESEND_LIMITS.emails_day - ORDER_EMAIL_DAILY_RESERVE;
