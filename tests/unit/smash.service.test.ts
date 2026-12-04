import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SMASH_RETENTION } from '@/lib/constants/smash-board';
import { hashToken } from '@/server/auth/tokens';

// Le service est testé avec une base simulée : on vérifie ce qu'il DEMANDE à la base (conditions, ordre, atomicité). Le SQL lui-même est
// vérifié séparément sur un vrai Postgres (smash-board.sql.test.ts).
const { prisma, tx, logInfo } = vi.hoisted(() => {
  const tx = { gameSession: { updateMany: vi.fn() }, gamePlayer: { updateMany: vi.fn(), update: vi.fn() } };
  const prisma = {
    gamePlayer: { findMany: vi.fn(), findUnique: vi.fn(), count: vi.fn(), create: vi.fn(), update: vi.fn(), deleteMany: vi.fn() },
    gameSession: { create: vi.fn(), findFirst: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn() },
    $transaction: vi.fn(),
  };
  return { prisma, tx, logInfo: vi.fn() };
});
vi.mock('@/server/db', () => ({ prisma }));
vi.mock('@/server/logger', () => ({ logInfo, logError: vi.fn() }));

const service = await import('@/server/services/smash.service');

const NOW = new Date('2026-12-03T12:00:00Z');
const PLAYER = { id: 'pl_1', pseudo: 'Koffi', pseudoKey: 'koffi', hidden: false, gamesCount: 2, bestSeconds: 30, bestScore: 200, bestAt: new Date('2026-12-01T10:00:00Z'), lastSeenAt: NOW };
const RESULT = { sessionId: 'abcdefghij1234', durationMs: 47_300, score: 360, smashed: 22, trapsHit: 1, bestStreak: 9 };
const STARTED_AT = new Date(NOW.getTime() - 60_000);

beforeEach(() => {
  vi.clearAllMocks();
  prisma.$transaction.mockImplementation(async (run: (client: typeof tx) => unknown) => run(tx));
  prisma.gamePlayer.findUnique.mockResolvedValue({ ...PLAYER, bestSeconds: 47, bestScore: 360, gamesCount: 3 });
  prisma.gamePlayer.count.mockResolvedValue(1); // un joueur devant
  prisma.gamePlayer.findMany.mockResolvedValue([]);
  tx.gameSession.updateMany.mockResolvedValue({ count: 1 });
  tx.gamePlayer.updateMany.mockResolvedValue({ count: 1 });
  tx.gamePlayer.update.mockResolvedValue({});
});

describe('classement lu en base', () => {
  it('trie par durée, puis score, puis date (la plus ancienne devant), puis identifiant ; ne lit que les joueurs visibles qui ont joué', async () => {
    prisma.gamePlayer.findMany.mockResolvedValue([
      { pseudo: 'Awa', bestSeconds: 91, bestScore: 800 },
      { pseudo: 'Koffi', bestSeconds: 47, bestScore: 360 },
    ]);
    prisma.gamePlayer.count.mockResolvedValue(57);
    const board = await service.getLeaderboard();
    expect(prisma.gamePlayer.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { hidden: false, bestAt: { not: null } },
        orderBy: [{ bestSeconds: 'desc' }, { bestScore: 'desc' }, { bestAt: 'asc' }, { id: 'asc' }],
        take: 20,
        select: { pseudo: true, bestSeconds: true, bestScore: true },
      }),
    );
    expect(board).toEqual({ total: 57, entries: [{ rank: 1, pseudo: 'Awa', seconds: 91, score: 800 }, { rank: 2, pseudo: 'Koffi', seconds: 47, score: 360 }] });
  });

  it('ne sélectionne jamais le secret, la date de dernière visite ni l’identifiant d’un joueur pour le public', async () => {
    await service.getLeaderboard();
    const select = prisma.gamePlayer.findMany.mock.calls[0]![0].select as Record<string, boolean>;
    expect(Object.keys(select).sort()).toEqual(['bestScore', 'bestSeconds', 'pseudo']);
  });

  it('le rang d’un joueur = nombre de joueurs devant lui + 1 ; un joueur masqué ou sans partie n’a pas de rang', async () => {
    prisma.gamePlayer.count.mockResolvedValue(4);
    expect((await service.summarizePlayer(PLAYER)).rank).toBe(5);
    expect((await service.summarizePlayer({ ...PLAYER, hidden: true })).rank).toBeNull();
    expect((await service.summarizePlayer({ ...PLAYER, bestAt: null })).rank).toBeNull();
  });
});

describe('inscription, changement et suppression du pseudo', () => {
  it('ne garde que le hash du secret et ne renvoie le secret qu’une fois', async () => {
    prisma.gamePlayer.create.mockResolvedValue({ ...PLAYER, gamesCount: 0, bestSeconds: 0, bestScore: 0, bestAt: null });
    const { player, token } = await service.registerPlayer({ pseudo: 'Koffi', key: 'koffi' });
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const data = prisma.gamePlayer.create.mock.calls[0]![0].data as { tokenHash: string; pseudo: string; pseudoKey: string };
    expect(data.tokenHash).toBe(hashToken(token));
    expect(data.tokenHash).not.toBe(token);
    expect(JSON.stringify(data)).not.toContain(token);
    expect(player).toEqual({ pseudo: 'Koffi', bestSeconds: 0, bestScore: 0, gamesCount: 0, rank: null });
  });

  it('un pseudo déjà pris (violation d’unicité) devient un conflit 409 avec un message sur le champ', async () => {
    prisma.gamePlayer.create.mockRejectedValue(Object.assign(new Error('Unique'), { code: 'P2002' }));
    await expect(service.registerPlayer({ pseudo: 'Koffi', key: 'koffi' })).rejects.toMatchObject({ status: 409, code: 'CONFLICT', fields: { pseudo: [expect.stringContaining('déjà pris')] } });
    prisma.gamePlayer.update.mockRejectedValue(Object.assign(new Error('Unique'), { code: 'P2002' }));
    await expect(service.renamePlayer(PLAYER, { pseudo: 'Koffi', key: 'koffi' })).rejects.toMatchObject({ status: 409 });
  });

  it('une autre panne de la base n’est pas déguisée en « pseudo pris »', async () => {
    prisma.gamePlayer.create.mockRejectedValue(new Error('connexion perdue'));
    await expect(service.registerPlayer({ pseudo: 'Koffi', key: 'koffi' })).rejects.toThrow('connexion perdue');
  });

  it('changer de pseudo garde les records (seul le pseudo et sa clé changent)', async () => {
    prisma.gamePlayer.update.mockResolvedValue({ ...PLAYER, pseudo: 'Koffi Jr', pseudoKey: 'koffijr' });
    await service.renamePlayer(PLAYER, { pseudo: 'Koffi Jr', key: 'koffijr' });
    expect(prisma.gamePlayer.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'pl_1' }, data: { pseudo: 'Koffi Jr', pseudoKey: 'koffijr' } }));
  });

  it('supprimer le joueur supprime sa fiche (les parties suivent par cascade)', async () => {
    await service.deletePlayer(PLAYER);
    expect(prisma.gamePlayer.deleteMany).toHaveBeenCalledWith({ where: { id: 'pl_1' } });
  });

  it('retrouve le joueur par le hash du cookie, jamais par le cookie lui-même ; rafraîchit la dernière visite au plus une fois par jour', async () => {
    prisma.gamePlayer.findUnique.mockResolvedValue({ ...PLAYER, lastSeenAt: new Date(NOW.getTime() - 3_600_000) });
    await service.findPlayerByToken('T'.repeat(43), NOW);
    expect(prisma.gamePlayer.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { tokenHash: hashToken('T'.repeat(43)) } }));
    expect(prisma.gamePlayer.update).not.toHaveBeenCalled();
    prisma.gamePlayer.findUnique.mockResolvedValue({ ...PLAYER, lastSeenAt: new Date(NOW.getTime() - 25 * 3_600_000) });
    await service.findPlayerByToken('T'.repeat(43), NOW);
    expect(prisma.gamePlayer.update).toHaveBeenCalledWith({ where: { id: 'pl_1' }, data: { lastSeenAt: NOW } });
    prisma.gamePlayer.findUnique.mockResolvedValue(null);
    expect(await service.findPlayerByToken('T'.repeat(43), NOW)).toBeNull();
  });
});

describe('enregistrement d’un résultat', () => {
  const session = (status: 'STARTED' | 'VALID' | 'REJECTED') => prisma.gameSession.findFirst.mockResolvedValue({ id: 'abcdefghij1234', status, startedAt: STARTED_AT });

  it('une partie qui n’est pas à ce joueur (ou qui n’existe pas) est introuvable', async () => {
    prisma.gameSession.findFirst.mockResolvedValue(null);
    await expect(service.submitScore(PLAYER, RESULT, NOW)).rejects.toMatchObject({ status: 404 });
    expect(prisma.gameSession.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: RESULT.sessionId, playerId: 'pl_1' } }));
  });

  it('un résultat plausible est compté UNE fois (réservation de la partie), puis le record est remplacé par une mise à jour conditionnelle', async () => {
    session('STARTED');
    const response = await service.submitScore(PLAYER, RESULT, NOW);
    expect(tx.gameSession.updateMany).toHaveBeenCalledWith({
      where: { id: RESULT.sessionId, playerId: 'pl_1', status: 'STARTED' },
      data: expect.objectContaining({ status: 'VALID', durationMs: 47_300, durationSeconds: 47, score: 360, smashed: 22, trapsHit: 1, bestStreak: 9, finishedAt: NOW }),
    });
    expect(tx.gamePlayer.updateMany).toHaveBeenCalledWith({
      where: { id: 'pl_1', OR: [{ bestSeconds: { lt: 47 } }, { bestSeconds: 47, bestScore: { lt: 360 } }] },
      data: { bestSeconds: 47, bestScore: 360, bestAt: NOW },
    });
    expect(tx.gamePlayer.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'pl_1' }, data: { gamesCount: { increment: 1 }, lastSeenAt: NOW } }));
    expect(response.isRecord).toBe(true);
    expect(response.player).toMatchObject({ bestSeconds: 47, bestScore: 360, rank: 2 });
  });

  it('la durée est classée en secondes ENTIÈRES (celles que le joueur voit)', async () => {
    session('STARTED');
    await service.submitScore(PLAYER, { ...RESULT, durationMs: 47_999 }, NOW);
    expect(tx.gameSession.updateMany.mock.calls[0]![0].data.durationSeconds).toBe(47);
  });

  it('une partie qui ne bat pas le record est comptée mais n’est pas un record', async () => {
    session('STARTED');
    tx.gamePlayer.updateMany.mockResolvedValue({ count: 0 });
    expect((await service.submitScore(PLAYER, RESULT, NOW)).isRecord).toBe(false);
    expect(tx.gamePlayer.update).toHaveBeenCalled(); // le nombre de parties augmente quand même
  });

  it('un résultat reçu deux fois (réseau qui réessaie) ne compte pas deux fois : la réservation échoue, rien d’autre n’est écrit', async () => {
    session('STARTED');
    tx.gameSession.updateMany.mockResolvedValue({ count: 0 });
    const response = await service.submitScore(PLAYER, RESULT, NOW);
    expect(response.isRecord).toBe(false);
    expect(tx.gamePlayer.updateMany).not.toHaveBeenCalled();
    expect(tx.gamePlayer.update).not.toHaveBeenCalled();
  });

  it('une partie déjà validée renvoie simplement la situation actuelle (idempotent)', async () => {
    session('VALID');
    const response = await service.submitScore(PLAYER, RESULT, NOW);
    expect(response.isRecord).toBe(false);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('une partie déjà refusée reste refusée', async () => {
    session('REJECTED');
    await expect(service.submitScore(PLAYER, RESULT, NOW)).rejects.toMatchObject({ status: 422 });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('un résultat impossible est refusé (422), la partie est marquée refusée avec son motif, et rien ne touche au record', async () => {
    session('STARTED');
    await expect(service.submitScore(PLAYER, { ...RESULT, durationMs: 500_000, smashed: 3 }, NOW)).rejects.toMatchObject({ status: 422, code: 'VALIDATION_ERROR' });
    expect(prisma.gameSession.updateMany).toHaveBeenCalledWith({ where: { id: RESULT.sessionId, status: 'STARTED' }, data: { status: 'REJECTED', finishedAt: NOW, rejectReason: expect.stringMatching(/^[A-Z_]+$/) } });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(tx.gamePlayer.updateMany).not.toHaveBeenCalled();
    expect(logInfo).toHaveBeenCalledWith('smash.score_rejected', { reason: expect.any(String) });
  });

  it('la durée annoncée ne peut pas dépasser le temps réel écoulé depuis le départ noté par le serveur', async () => {
    prisma.gameSession.findFirst.mockResolvedValue({ id: RESULT.sessionId, status: 'STARTED', startedAt: new Date(NOW.getTime() - 5_000) });
    await expect(service.submitScore(PLAYER, RESULT, NOW)).rejects.toMatchObject({ status: 422 });
    expect(prisma.gameSession.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ rejectReason: 'CLOCK' }) }));
  });

  it('annoncer une partie crée une ligne « STARTED » pour ce joueur, avec l’heure du serveur', async () => {
    prisma.gameSession.create.mockResolvedValue({ id: 'sess_1' });
    expect(await service.startSession(PLAYER)).toEqual({ sessionId: 'sess_1' });
    expect(prisma.gameSession.create).toHaveBeenCalledWith({ data: { playerId: 'pl_1' }, select: { id: true } });
  });
});

describe('fin de conservation (tâche quotidienne)', () => {
  it('efface les parties abandonnées, l’historique ancien et les joueurs inactifs, avec les durées annoncées aux visiteurs', async () => {
    prisma.gameSession.deleteMany.mockResolvedValueOnce({ count: 4 }).mockResolvedValueOnce({ count: 9 });
    prisma.gamePlayer.deleteMany.mockResolvedValue({ count: 2 });
    const result = await service.purgeSmashData(NOW);
    expect(result).toEqual({ abandoned: 4, history: 9, players: 2 });

    const [abandoned, history] = prisma.gameSession.deleteMany.mock.calls.map((call) => call[0].where);
    expect(abandoned.status).toBe('STARTED');
    expect(NOW.getTime() - abandoned.startedAt.lt.getTime()).toBe(SMASH_RETENTION.abandonedSessionHours * 3_600_000);
    expect(history.status).toEqual({ in: ['VALID', 'REJECTED'] });
    expect(NOW.getTime() - history.startedAt.lt.getTime()).toBe(SMASH_RETENTION.historyDays * 86_400_000);

    const inactive = prisma.gamePlayer.deleteMany.mock.calls[0]![0].where.lastSeenAt.lt as Date;
    // 24 mois avant le 3 décembre 2026 = 3 décembre 2024
    expect(inactive.toISOString().slice(0, 10)).toBe(`${2026 - SMASH_RETENTION.playerInactiveMonths / 12}-12-03`);
  });
});
