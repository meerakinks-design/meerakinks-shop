import { SMASH_BOARD, SMASH_RETENTION } from '@/lib/constants/smash-board';
import type { LeaderboardData, PlayerSummary, ScoreResponse } from '@/lib/smash/board-types';
import { checkPlausible } from '@/lib/smash/plausibility';
import { PSEUDO_TAKEN_MESSAGE } from '@/lib/smash/pseudo';
import { RANK_DATE_ORDER, aheadOfWhere } from '@/lib/smash/ranking';
import { retentionCutoff } from '@/lib/retention';
import type { PseudoInput, ScoreInput } from '@/lib/validation/smash.schema';
import { generateSessionToken, hashToken } from '@/server/auth/tokens';
import { prisma } from '@/server/db';
import { HttpError } from '@/server/http';
import { logInfo } from '@/server/logger';

// Classement du mini-jeu : joueurs (pseudo), parties et classement. Règles pures : lib/smash/{pseudo,plausibility,ranking}.ts.
// Le navigateur n'écrit JAMAIS directement dans le classement : il annonce une partie (`startSession`), puis un résultat (`submitScore`)
// que le serveur contrôle avant de l'enregistrer.

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

const PLAYER_SELECT = {
  id: true,
  pseudo: true,
  pseudoKey: true,
  hidden: true,
  gamesCount: true,
  bestSeconds: true,
  bestScore: true,
  bestAt: true,
  lastSeenAt: true,
} as const;

/** Le joueur tel que le service le manipule (jamais renvoyé tel quel au navigateur). */
export interface PlayerRecord {
  id: string;
  pseudo: string;
  pseudoKey: string;
  hidden: boolean;
  gamesCount: number;
  bestSeconds: number;
  bestScore: number;
  bestAt: Date | null;
  lastSeenAt: Date;
}

const isUniqueViolation = (error: unknown): boolean => typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'P2002';

const pseudoTaken = () => new HttpError(409, 'CONFLICT', PSEUDO_TAKEN_MESSAGE, { fields: { pseudo: [PSEUDO_TAKEN_MESSAGE] } });

/** Joueurs qui figurent au classement : visibles, avec au moins une partie enregistrée. */
const RANKED = { hidden: false, bestAt: { not: null } } as const;

/** Rang du joueur (1 = premier), ou null s'il n'est pas classé (aucune partie, ou masqué par la modération). */
async function rankOf(player: PlayerRecord): Promise<number | null> {
  if (player.hidden || !player.bestAt) return null;
  const ahead = await prisma.gamePlayer.count({ where: aheadOfWhere({ id: player.id, bestSeconds: player.bestSeconds, bestScore: player.bestScore, bestAt: player.bestAt }) });
  return ahead + 1;
}

export async function summarizePlayer(player: PlayerRecord): Promise<PlayerSummary> {
  return { pseudo: player.pseudo, bestSeconds: player.bestSeconds, bestScore: player.bestScore, gamesCount: player.gamesCount, rank: await rankOf(player) };
}

/** Le classement : le meilleur résultat de chaque joueur visible, dans l'ordre durée, score, date. */
export async function getLeaderboard(limit: number = SMASH_BOARD.listSize): Promise<LeaderboardData> {
  const [rows, total] = await Promise.all([
    prisma.gamePlayer.findMany({
      where: RANKED,
      orderBy: [{ bestSeconds: 'desc' }, { bestScore: 'desc' }, { bestAt: RANK_DATE_ORDER }, { id: 'asc' }],
      take: limit,
      select: { pseudo: true, bestSeconds: true, bestScore: true },
    }),
    prisma.gamePlayer.count({ where: RANKED }),
  ]);
  return { entries: rows.map((row, index) => ({ rank: index + 1, pseudo: row.pseudo, seconds: row.bestSeconds, score: row.bestScore })), total };
}

/** Retrouve le joueur d'un cookie. La date de dernière visite est rafraîchie au plus une fois par jour (elle sert à la purge, pas à l'affichage). */
export async function findPlayerByToken(token: string, now: Date = new Date()): Promise<PlayerRecord | null> {
  const player = await prisma.gamePlayer.findUnique({ where: { tokenHash: hashToken(token) }, select: PLAYER_SELECT });
  if (!player) return null;
  if (now.getTime() - player.lastSeenAt.getTime() > DAY_MS) {
    await prisma.gamePlayer.update({ where: { id: player.id }, data: { lastSeenAt: now } });
  }
  return player;
}

/** Crée le joueur. Le secret n'est renvoyé qu'ici, une seule fois : le serveur n'en garde que le hash. */
export async function registerPlayer(input: PseudoInput): Promise<{ player: PlayerSummary; token: string }> {
  const token = generateSessionToken();
  try {
    const created = await prisma.gamePlayer.create({ data: { pseudo: input.pseudo, pseudoKey: input.key, tokenHash: hashToken(token) }, select: PLAYER_SELECT });
    return { player: await summarizePlayer(created), token };
  } catch (error) {
    if (isUniqueViolation(error)) throw pseudoTaken();
    throw error;
  }
}

export async function renamePlayer(player: PlayerRecord, input: PseudoInput): Promise<PlayerSummary> {
  try {
    const updated = await prisma.gamePlayer.update({ where: { id: player.id }, data: { pseudo: input.pseudo, pseudoKey: input.key }, select: PLAYER_SELECT });
    return await summarizePlayer(updated);
  } catch (error) {
    if (isUniqueViolation(error)) throw pseudoTaken();
    throw error;
  }
}

/** Droit à l'effacement : le joueur et toutes ses parties disparaissent (suppression en cascade). */
export async function deletePlayer(player: PlayerRecord): Promise<void> {
  await prisma.gamePlayer.deleteMany({ where: { id: player.id } });
}

/** Annonce une partie : le serveur note l'heure de départ. La durée annoncée à la fin ne pourra pas dépasser le temps écoulé depuis. */
export async function startSession(player: PlayerRecord): Promise<{ sessionId: string }> {
  const session = await prisma.gameSession.create({ data: { playerId: player.id }, select: { id: true } });
  return { sessionId: session.id };
}

/**
 * Contrôle puis enregistre le résultat d'une partie. Chaque partie ne compte qu'UNE fois : une deuxième réception du même résultat (réseau
 * qui réessaie) renvoie simplement la situation actuelle. Un résultat impossible pour le jeu est refusé et gardé (motif court) pour la modération.
 */
export async function submitScore(player: PlayerRecord, input: ScoreInput, now: Date = new Date()): Promise<ScoreResponse> {
  const session = await prisma.gameSession.findFirst({ where: { id: input.sessionId, playerId: player.id }, select: { id: true, status: true, startedAt: true } });
  if (!session) throw new HttpError(404, 'NOT_FOUND', 'Cette partie est introuvable : elle n’a pas pu être enregistrée.');

  if (session.status === 'STARTED') {
    const verdict = checkPlausible(input, now.getTime() - session.startedAt.getTime());
    if (!verdict.ok) {
      await prisma.gameSession.updateMany({ where: { id: session.id, status: 'STARTED' }, data: { status: 'REJECTED', finishedAt: now, rejectReason: verdict.reason } });
      logInfo('smash.score_rejected', { reason: verdict.reason });
      throw new HttpError(422, 'VALIDATION_ERROR', 'Ce résultat n’a pas pu être validé.');
    }
    const seconds = Math.floor(input.durationMs / 1000);
    const isRecord = await prisma.$transaction(async (tx) => {
      // « Réserve » la partie : si elle a déjà été comptée entre-temps, on s'arrête là (aucun double comptage).
      const claim = await tx.gameSession.updateMany({
        where: { id: session.id, playerId: player.id, status: 'STARTED' },
        data: { status: 'VALID', finishedAt: now, durationMs: input.durationMs, durationSeconds: seconds, score: input.score, smashed: input.smashed, trapsHit: input.trapsHit, bestStreak: input.bestStreak },
      });
      if (claim.count !== 1) return false;
      // Mise à jour conditionnelle EN UNE REQUÊTE : deux parties qui se terminent en même temps ne peuvent pas s'écraser.
      const better = await tx.gamePlayer.updateMany({
        where: { id: player.id, OR: [{ bestSeconds: { lt: seconds } }, { bestSeconds: seconds, bestScore: { lt: input.score } }] },
        data: { bestSeconds: seconds, bestScore: input.score, bestAt: now },
      });
      await tx.gamePlayer.update({ where: { id: player.id }, data: { gamesCount: { increment: 1 }, lastSeenAt: now } });
      return better.count === 1;
    });
    return await standing(player.id, isRecord);
  }
  if (session.status === 'VALID') return await standing(player.id, false);
  throw new HttpError(422, 'VALIDATION_ERROR', 'Ce résultat n’a pas pu être validé.');
}

/** La situation du joueur après sa partie : son record, son rang et le classement (relus APRÈS l'écriture). */
async function standing(playerId: string, isRecord: boolean): Promise<ScoreResponse> {
  const fresh = await prisma.gamePlayer.findUnique({ where: { id: playerId }, select: PLAYER_SELECT });
  if (!fresh) throw new HttpError(404, 'NOT_FOUND', 'Joueur introuvable.');
  const [player, board] = await Promise.all([summarizePlayer(fresh), getLeaderboard()]);
  return { ...board, isRecord, player };
}

/** Fin de conservation (tâche quotidienne) : voir SMASH_RETENTION. Les records restent sur la fiche du joueur tant qu'il n'est pas supprimé. */
export async function purgeSmashData(now: Date = new Date()): Promise<{ abandoned: number; history: number; players: number }> {
  const abandoned = await prisma.gameSession.deleteMany({ where: { status: 'STARTED', startedAt: { lt: new Date(now.getTime() - SMASH_RETENTION.abandonedSessionHours * HOUR_MS) } } });
  const history = await prisma.gameSession.deleteMany({ where: { status: { in: ['VALID', 'REJECTED'] }, startedAt: { lt: new Date(now.getTime() - SMASH_RETENTION.historyDays * DAY_MS) } } });
  const players = await prisma.gamePlayer.deleteMany({ where: { lastSeenAt: { lt: retentionCutoff(now, SMASH_RETENTION.playerInactiveMonths) } } });
  return { abandoned: abandoned.count, history: history.count, players: players.count };
}
