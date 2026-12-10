// Sauvegarde automatique de la base (lot A, décembre 2026). Toutes les valeurs de réglage au même endroit.
// Principe : une copie CHIFFRÉE et restaurable de toutes les tables (+ un Excel lisible) part par e-mail chaque dimanche.
// Pourquoi : sur l'offre Neon gratuite, l'historique ne dure que 6 h et il n'y a pas d'instantané planifié (docs/SAUVEGARDES-NEON.md).

/** Version du format du fichier de sauvegarde. À augmenter si la structure change ; le script de restauration refuse une version inconnue. */
export const BACKUP_FORMAT_VERSION = 1;

/** Début de chaque fichier chiffré : permet de reconnaître un fichier de sauvegarde (et sa version de chiffrement) avant même de déchiffrer. */
export const BACKUP_MAGIC = 'MKBK1';

/**
 * Tables volontairement ABSENTES de la sauvegarde, avec le motif. Un test échoue si une table du schéma n'est ni sauvegardée
 * ni listée ici : ajouter une table sans décider de son sort est impossible.
 */
export const BACKUP_EXCLUDED_MODELS: Readonly<Record<string, string>> = {
  AdminSession: 'sessions de connexion : à recréer en se reconnectant ; inutile (et risqué) de les conserver',
  RateLimitBucket: 'compteurs anti-abus éphémères (quelques minutes à une journée)',
  VisitorEvent: 'journal détaillé des visites : volumineux et purement statistique (les visites elles-mêmes sont sauvegardées)',
};

/** Lignes lues par requête (pagination par clé primaire). */
export const BACKUP_PAGE_SIZE = 500;
/** La fonction Vercel dure 60 s : on s'arrête proprement à 30 s de lecture (il reste l'Excel et deux envois d'e-mail) plutôt que d'envoyer une sauvegarde tronquée sans le dire. */
export const BACKUP_TIME_BUDGET_MS = 30_000;
/** Taille maximale des données avant compression (garde-fou mémoire). */
export const BACKUP_MAX_RAW_BYTES = 120 * 1024 * 1024;
/** Resend refuse un e-mail de plus de 40 Mo APRÈS encodage base64 (+ 33 %) : 25 Mo de pièces jointes tiennent avec de la marge. */
export const BACKUP_EMAIL_MAX_ATTACHMENTS_BYTES = 25 * 1024 * 1024;

/** Au-delà de ce délai sans sauvegarde réussie, la vendeuse reçoit une alerte (une par semaine tant que ça dure). */
export const BACKUP_STALE_AFTER_DAYS = 9;
/** Historique des passages (table BackupRun) : une ligne par semaine, gardée plus d'un an. */
export const BACKUP_RUN_RETENTION_DAYS = 400;

/** Extension du fichier chiffré joint à l'e-mail. */
export const BACKUP_FILE_EXTENSION = 'mkbk';

export type BackupTrigger = 'CRON' | 'MANUAL';
export type BackupRunStatus = 'OK' | 'INCOMPLETE' | 'EMAIL_FAILED' | 'FAILED';

export const BACKUP_STATUS_LABELS: Record<BackupRunStatus, string> = {
  OK: 'Réussie et envoyée',
  INCOMPLETE: 'Incomplète (temps ou taille dépassés)',
  EMAIL_FAILED: 'Faite mais e-mail non envoyé',
  FAILED: 'Échec',
};

/** Page du back-office où l'état de la sauvegarde s'affiche (lien de l'e-mail d'alerte). */
export const BACKUP_ADMIN_PATH = '/admin/infrastructure';

/** Bouton « Sauvegarder maintenant » : trois passages par heure au plus. */
export const BACKUP_MANUAL_RATE_LIMIT = { limit: 3, windowSeconds: 3600 } as const;
export const BACKUP_MANUAL_API_PATH = '/api/v1/admin/backup';

/** Ce que l'écran dit selon le code court du motif. Jamais un message technique. */
export const BACKUP_ERROR_MESSAGES: Record<string, string> = {
  NO_KEY: 'La clé de chiffrement (BACKUP_ENCRYPTION_KEY) n’est pas configurée sur Vercel.',
  TIMEOUT: 'La base a mis trop de temps à répondre : rien n’a été joint pour ne pas envoyer une copie à moitié vide.',
  TOO_LARGE: 'La sauvegarde est trop lourde pour un e-mail : prévenez le développeur.',
  EMAIL_NOT_CONFIGURED: 'L’envoi d’e-mails n’est pas configuré (Resend) ou aucune adresse de notification n’est renseignée.',
  EMAIL_ERROR: 'La sauvegarde est faite mais l’e-mail n’est pas parti (Resend a refusé ou n’a pas répondu).',
  ERROR: 'La sauvegarde a échoué : voir les journaux Vercel.',
};
