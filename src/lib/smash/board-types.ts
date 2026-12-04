// Formes échangées entre l'API du classement et l'interface (le contrat partagé navigateur / serveur). Jamais d'identifiant interne ni de date exacte.

export interface LeaderboardEntry {
  rank: number;
  pseudo: string;
  /** Durée tenue, en secondes entières. */
  seconds: number;
  score: number;
}

export interface LeaderboardData {
  /** Le podium puis la suite du classement, dans l'ordre (du 1er au dernier). */
  entries: LeaderboardEntry[];
  /** Nombre de joueurs classés. */
  total: number;
}

/** Le joueur et son record (sa meilleure partie). `rank` est null tant qu'il n'a pas de partie enregistrée, ou s'il est masqué par la modération. */
export interface PlayerSummary {
  pseudo: string;
  bestSeconds: number;
  bestScore: number;
  gamesCount: number;
  rank: number | null;
}

export interface PlayerResponse {
  player: PlayerSummary | null;
}

export interface SessionResponse {
  sessionId: string;
}

export interface ScoreResponse extends LeaderboardData {
  /** La partie vient d'améliorer le record personnel. */
  isRecord: boolean;
  player: PlayerSummary;
}
