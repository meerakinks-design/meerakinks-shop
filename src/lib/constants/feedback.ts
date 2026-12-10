// Retours clients (avis sur le site et le service) : sujets, limites, seuils, durées. Une seule source pour le navigateur et le serveur.
// 🟡 = valeur proposée, à valider (durées de conservation, seuil d'affichage des étoiles).

/** Interrupteur : actif par défaut ; `NEXT_PUBLIC_FEEDBACK_ENABLED=0` masque le bouton, les invitations, et ferme la route. Figé au build. */
export const FEEDBACK_ENABLED = process.env.NEXT_PUBLIC_FEEDBACK_ENABLED !== '0';

/** Sujets d'amélioration (choix multiple). Ordre = ordre d'affichage. */
export const FEEDBACK_TOPICS = ['SITE_DESIGN', 'SITE_SPEED', 'PRODUCTS', 'PRICES', 'ORDERING', 'PAYMENT', 'DELIVERY', 'SERVICE', 'OTHER'] as const;
export type FeedbackTopic = (typeof FEEDBACK_TOPICS)[number];

export const FEEDBACK_TOPIC_LABELS: Record<FeedbackTopic, string> = {
  SITE_DESIGN: 'Présentation du site',
  SITE_SPEED: 'Rapidité du site',
  PRODUCTS: 'Choix de produits',
  PRICES: 'Prix',
  ORDERING: 'Passer commande',
  PAYMENT: 'Paiement',
  DELIVERY: 'Livraison',
  SERVICE: 'Accueil et échanges avec Meëra',
  OTHER: 'Autre chose',
};

export const FEEDBACK_STATUSES = ['NEW', 'SEEN', 'TREATED'] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];
export const FEEDBACK_STATUS_LABELS: Record<FeedbackStatus, string> = { NEW: 'Nouveau', SEEN: 'Lu', TREATED: 'Traité' };

export const FEEDBACK_RATING = { min: 1, max: 5 } as const;
export const FEEDBACK_LIMITS = { message: 1000, firstName: 30, email: 120 } as const;

/** Une note ≤ 2 (sur le site OU sur le service) déclenche une alerte « ⚠️ » à la vendeuse. */
export const FEEDBACK_LOW_RATING_MAX = 2;

/** Étoiles de la landing : affichées à partir de ce nombre de retours (une moyenne sur 2 avis ne dit rien). 🟡 */
export const FEEDBACK_MIN_RATINGS_TO_SHOW = 5;
/** Nombre maximal de commentaires cités sur la landing. */
export const FEEDBACK_PUBLIC_COMMENTS_MAX = 3;
/** Une citation n'est montrée qu'avec une note d'au moins ... (le tri est fait par la vendeuse, ceci est un second garde-fou). */
export const FEEDBACK_PUBLIC_COMMENT_MIN_RATING = 4;

/** Conservation 🟡 : coordonnées effacées 90 jours après « traité », 24 mois après réception sinon. Notes et texte restent, sans coordonnées. */
export const FEEDBACK_RETENTION = { afterTreatedDays: 90, maxMonths: 24 } as const;

export const FEEDBACK_RATE_LIMITS = { perIp: { limit: 5, windowSeconds: 3600 } } as const;

export const FEEDBACK_ADMIN_PATH = '/admin/retours';
export const FEEDBACK_ALERT_PREFIX = 'feedback:';
export const FEEDBACK_API_PATH = '/api/v1/feedback';
export const FEEDBACK_SUMMARY_API_PATH = '/api/v1/feedback/summary';

/** Paramètre d'adresse qui ouvre la fenêtre avec la référence de commande préremplie (confirmation de commande, e-mail « livrée »). */
export const FEEDBACK_ORDER_PARAM = 'avis';

export const FEEDBACK_ALERT_DEDUPE_KEY = (feedbackId: string): string => `${FEEDBACK_ALERT_PREFIX}${feedbackId}`;

/** Identifiant du retour dans la clé de déduplication de l'alerte (`feedback:<id>`) ; null si la clé n'est pas de ce type. */
export function feedbackIdFromDedupeKey(dedupeKey: string): string | null {
  if (!dedupeKey.startsWith(FEEDBACK_ALERT_PREFIX)) return null;
  const id = dedupeKey.slice(FEEDBACK_ALERT_PREFIX.length);
  return /^[A-Za-z0-9_-]{8,40}$/.test(id) ? id : null;
}
