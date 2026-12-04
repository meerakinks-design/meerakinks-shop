// Constantes du paiement en ligne SasPay : AUCUN secret ici (les clés vivent dans les variables d'environnement).
// Source de vérité du prestataire : https://api.saspay.me/api/v1 (spécification OpenAPI). Rien d'autre n'est supposé.

export const ONLINE_PROVIDER = 'SASPAY';

export const SASPAY_DEFAULT_API_BASE = 'https://api.saspay.me/api/v1';

/** Adresse à coller dans le tableau de bord SasPay (Développeur → Webhooks), précédée de l'adresse publique du site. */
export const SASPAY_WEBHOOK_PATH = '/api/v1/webhooks/saspay';

export const SASPAY_HEADERS = {
  signature: 'x-webhook-signature',
  timestamp: 'x-webhook-timestamp',
  event: 'x-webhook-event',
} as const;

/** Un webhook plus vieux (ou plus récent) que cet écart avec l'horloge du serveur est rejeté : protège du rejeu. */
export const SASPAY_SIGNATURE_TOLERANCE_SECONDS = 300;

/** Événements utilisés. Les autres (règlements, transferts…) sont accusés réception sans rien faire. */
export const SASPAY_EVENTS = {
  success: 'transaction.success',
  failed: 'transaction.failed',
  test: 'webhook.test',
} as const;

/** `ADD_ON` : le payeur paie les frais EN PLUS. `DEDUCTED` : les frais sont prélevés sur le montant (la cliente paie exactement le montant affiché). */
export const SASPAY_FEE_MODES = ['ADD_ON', 'DEDUCTED'] as const;
export type SaspayFeeMode = (typeof SASPAY_FEE_MODES)[number];
export const SASPAY_DEFAULT_FEE_MODE: SaspayFeeMode = 'DEDUCTED';

export const ONLINE_CURRENCY = 'XOF';

export const SASPAY_REQUEST_TIMEOUT_MS = 8_000;
export const SASPAY_WEBHOOK_MAX_BYTES = 64 * 1024;

/** Une session ouverte est proposée de nouveau (même lien) pendant cette durée ; ensuite on en crée une autre. Un paiement tardif reste accepté. */
export const ONLINE_ATTEMPT_TTL_MINUTES = 60;
/** Une tentative sans lien depuis moins de ce délai est « en cours de préparation » (double clic) : on répond d'attendre au lieu d'ouvrir deux sessions. */
export const ONLINE_ATTEMPT_PREPARING_SECONDS = 15;

/** Garde-fous anti-abus. La référence de commande est le seul secret de la page : on freine les essais en série. */
export const ONLINE_PAYMENT_RATE_LIMITS = {
  startPerIp: { limit: 12, windowSeconds: 600 },
  startPerOrder: { limit: 6, windowSeconds: 3600 },
  statusPerIp: { limit: 90, windowSeconds: 600 },
} as const;
