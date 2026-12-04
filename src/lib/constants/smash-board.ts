// Classement du mini-jeu « Cosmetic Smash » : TOUS les réglages au même endroit (règles du pseudo, limites d'abus, durées de
// conservation, noms du cookie et des routes). Les valeurs marquées 🟡 sont des propositions : à valider avec la cliente.
// La politique de confidentialité et la page des cookies lisent ces valeurs : le texte publié et le comportement ne peuvent pas diverger.

/** Règles du pseudo (affiché à tous dans le classement). */
export const SMASH_PSEUDO = {
  minLength: 3,
  maxLength: 16,
  /** Au moins deux lettres : « 123 » n'est pas un pseudo. */
  minLetters: 2,
  /** Au plus quatre chiffres : « Fatou2024 » passe, un numéro de téléphone ne passe pas (donnée personnelle). */
  maxDigits: 4,
} as const;

/** Taille du classement affiché. */
export const SMASH_BOARD = {
  podiumSize: 3,
  /** Joueurs listés (podium compris) dans la réponse de l'API. */
  listSize: 20,
} as const;

/**
 * Cookie d'identité du joueur : il porte un secret aléatoire (jamais lisible par le code de la page : HttpOnly), seul son hash est
 * en base. `Path` le limite à l'API du jeu : il n'est envoyé nulle part ailleurs sur le site.
 */
export const SMASH_COOKIE = { name: 'meera_smash', path: '/api/v1/smash', days: 365 } as const;

/** Pseudo mémorisé dans le navigateur (sans secret) : il évite de redemander le pseudo et d'appeler l'API aux visiteurs qui n'en ont pas. */
export const SMASH_STORAGE_KEY = 'meera_smash_pseudo';

export const SMASH_API = {
  player: '/api/v1/smash/player',
  session: '/api/v1/smash/session',
  score: '/api/v1/smash/score',
  leaderboard: '/api/v1/smash/leaderboard',
} as const;

/** Limites par fenêtre. Les clés sont brouillées (jamais d'adresse IP en clair en base). 🟡 Larges : des opérateurs mobiles partagent une même adresse. */
export const SMASH_RATE_LIMITS = {
  /** Création d'un pseudo, par adresse. */
  register: { limit: 20, windowSeconds: 3600 },
  /** Changement ou suppression du pseudo, par joueur. */
  account: { limit: 10, windowSeconds: 86_400 },
  /** Départ de partie, par joueur : un enchaînement rapide de parties courtes reste permis. */
  sessionPlayer: { limit: 240, windowSeconds: 3600 },
  sessionIp: { limit: 600, windowSeconds: 3600 },
  /** Envoi d'un résultat. */
  scorePlayer: { limit: 240, windowSeconds: 3600 },
  scoreIp: { limit: 600, windowSeconds: 3600 },
  /** Lecture du classement (déjà servie par le cache du réseau). */
  read: { limit: 120, windowSeconds: 60 },
} as const;

/** Le classement est servi 30 s par le réseau de diffusion, puis rafraîchi en arrière-plan : la base n'est pas interrogée à chaque visiteur. */
export const SMASH_LEADERBOARD_CACHE = 'public, s-maxage=30, stale-while-revalidate=60';

/**
 * Contrôle d'une partie par le serveur. Le jeu tourne dans le navigateur : on ne peut pas PROUVER qu'un résultat est authentique,
 * seulement refuser ce qui est impossible (voir `lib/smash/plausibility.ts`).
 */
export const SMASH_SESSION = {
  /**
   * Écart toléré entre la durée annoncée et le temps réel écoulé depuis le départ enregistré par le serveur 🟡. La requête de départ
   * part en même temps que la partie : elle peut arriver un peu après (mauvaise 4G), la réponse finale un peu avant.
   */
  clockToleranceMs: 8_000,
  /** Durée maximale crédible d'une partie 🟡 (au-delà, c'est un onglet laissé ouvert, pas un exploit). */
  maxDurationMs: 2 * 60 * 60 * 1000,
} as const;

/**
 * Conservation 🟡 (propositions, à valider avec la cliente et un professionnel : ce n'est pas un avis juridique).
 *  - un joueur qui n'a plus joué depuis ce délai est supprimé, avec toutes ses parties ;
 *  - l'historique détaillé des parties est gardé moins longtemps : le record du joueur, lui, reste sur sa fiche ;
 *  - une partie commencée mais jamais terminée (onglet fermé) est effacée au bout de quelques heures.
 */
export const SMASH_RETENTION = {
  playerInactiveMonths: 24,
  historyDays: 180,
  abandonedSessionHours: 48,
} as const;
