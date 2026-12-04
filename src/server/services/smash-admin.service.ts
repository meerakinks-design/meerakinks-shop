import { RANK_DATE_ORDER } from '@/lib/smash/ranking';
import { prisma } from '@/server/db';
import { HttpError } from '@/server/http';
import { auditEntry } from '@/server/services/audit.service';

// Modération du classement du mini-jeu (back-office). Le jeu tourne dans le navigateur : un tricheur patient peut passer le contrôle de
// plausibilité (lib/smash/plausibility.ts). Ce service est le garde-fou : masquer un joueur (il joue toujours, sans figurer au
// classement), ou le supprimer (pseudo déplacé, demande d'effacement d'une personne qui n'a plus accès à son appareil).
// Chaque action est journalisée avec l'identifiant du joueur, jamais son pseudo : un pseudo peut contenir une donnée personnelle saisie par erreur.

/** Joueurs affichés d'un coup : le classement n'en montre que 20, la modération en voit assez pour repérer un tricheur sans pagination. */
export const ADMIN_PLAYERS_LIMIT = 100;

export interface AdminPlayerRow {
  id: string;
  pseudo: string;
  hidden: boolean;
  gamesCount: number;
  bestSeconds: number;
  bestScore: number;
  bestAt: Date | null;
  createdAt: Date;
  lastSeenAt: Date;
  /** Parties refusées par le contrôle de plausibilité : plusieurs de suite = quelqu'un essaie d'envoyer de faux résultats. */
  rejectedCount: number;
}

export interface AdminPlayersView {
  rows: AdminPlayerRow[];
  /** Joueurs qui correspondent à la recherche (peut dépasser les lignes affichées). */
  total: number;
  hiddenCount: number;
}

const notFound = () => new HttpError(404, 'NOT_FOUND', 'Ce joueur n’existe plus (peut-être déjà supprimé).');

/** Les joueurs dans l'ordre du classement (durée, score, date), masqués compris, avec leur nombre de parties refusées. */
export async function listSmashPlayers(query = ''): Promise<AdminPlayersView> {
  const q = query.trim().slice(0, 40);
  const where = q ? { pseudo: { contains: q, mode: 'insensitive' as const } } : {};
  const [players, total, hiddenCount] = await Promise.all([
    prisma.gamePlayer.findMany({
      where,
      orderBy: [{ bestSeconds: 'desc' }, { bestScore: 'desc' }, { bestAt: RANK_DATE_ORDER }, { id: 'asc' }],
      take: ADMIN_PLAYERS_LIMIT,
      select: { id: true, pseudo: true, hidden: true, gamesCount: true, bestSeconds: true, bestScore: true, bestAt: true, createdAt: true, lastSeenAt: true },
    }),
    prisma.gamePlayer.count({ where }),
    prisma.gamePlayer.count({ where: { hidden: true } }),
  ]);
  const rejected = players.length === 0
    ? []
    : await prisma.gameSession.groupBy({ by: ['playerId'], where: { status: 'REJECTED', playerId: { in: players.map((player) => player.id) } }, _count: { _all: true } });
  const rejectedBy = new Map(rejected.map((entry) => [entry.playerId, entry._count._all]));
  return { rows: players.map((player) => ({ ...player, rejectedCount: rejectedBy.get(player.id) ?? 0 })), total, hiddenCount };
}

/** Masque (ou ré-affiche) un joueur : l'action et son journal sont enregistrés ensemble, ou pas du tout. */
export async function setSmashPlayerHidden(id: string, hidden: boolean, adminUserId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const result = await tx.gamePlayer.updateMany({ where: { id }, data: { hidden } });
    if (result.count !== 1) throw notFound();
    await auditEntry({ action: 'SMASH_PLAYER_HIDDEN', adminUserId, details: { playerId: id, hidden } }, tx);
  });
}

/** Supprime le joueur et toutes ses parties (suppression en cascade). Définitif. */
export async function deleteSmashPlayer(id: string, adminUserId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const result = await tx.gamePlayer.deleteMany({ where: { id } });
    if (result.count !== 1) throw notFound();
    await auditEntry({ action: 'SMASH_PLAYER_DELETED', adminUserId, details: { playerId: id } }, tx);
  });
}
