import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AUDIT_ACTIONS } from '@/lib/constants/audit';
import { HttpError } from '@/server/http';

const { prisma, tx, auditEntry, requireAdminApi } = vi.hoisted(() => {
  const tx = { gamePlayer: { updateMany: vi.fn(), deleteMany: vi.fn() } };
  const prisma = {
    gamePlayer: { findMany: vi.fn(), count: vi.fn() },
    gameSession: { groupBy: vi.fn() },
    $transaction: vi.fn(),
  };
  return { prisma, tx, auditEntry: vi.fn(), requireAdminApi: vi.fn() };
});
vi.mock('@/server/db', () => ({ prisma }));
vi.mock('@/server/services/audit.service', () => ({ auditEntry }));
vi.mock('@/server/auth/guards', () => ({ requireAdminApi }));
vi.mock('@/server/logger', () => ({ logInfo: vi.fn(), logError: vi.fn() }));

const service = await import('@/server/services/smash-admin.service');
const route = await import('@/app/api/v1/admin/smash/players/[id]/route');

const read = (file: string) => readFileSync(path.resolve(__dirname, '../..', file), 'utf8');

beforeEach(() => {
  vi.clearAllMocks();
  prisma.$transaction.mockImplementation(async (run: (client: typeof tx) => unknown) => run(tx));
  tx.gamePlayer.updateMany.mockResolvedValue({ count: 1 });
  tx.gamePlayer.deleteMany.mockResolvedValue({ count: 1 });
  requireAdminApi.mockResolvedValue({ id: 'admin_1', name: 'Awa', email: 'a@b.ci', role: 'OWNER' });
});

describe('modération : liste des joueurs', () => {
  const row = (id: string, pseudo: string) => ({ id, pseudo, hidden: false, gamesCount: 3, bestSeconds: 40, bestScore: 300, bestAt: new Date(), createdAt: new Date(), lastSeenAt: new Date() });

  it('liste dans l’ordre du classement, masqués compris, avec le nombre de parties refusées de chacun', async () => {
    prisma.gamePlayer.findMany.mockResolvedValue([row('a', 'Awa'), row('b', 'Koffi')]);
    prisma.gamePlayer.count.mockResolvedValueOnce(2).mockResolvedValueOnce(1);
    prisma.gameSession.groupBy.mockResolvedValue([{ playerId: 'b', _count: { _all: 7 } }]);
    const view = await service.listSmashPlayers();
    expect(prisma.gamePlayer.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: {}, orderBy: [{ bestSeconds: 'desc' }, { bestScore: 'desc' }, { bestAt: 'asc' }, { id: 'asc' }], take: service.ADMIN_PLAYERS_LIMIT }),
    );
    expect(view.rows.map((entry) => [entry.pseudo, entry.rejectedCount])).toEqual([['Awa', 0], ['Koffi', 7]]);
    expect(view).toMatchObject({ total: 2, hiddenCount: 1 });
    expect(prisma.gameSession.groupBy).toHaveBeenCalledWith(expect.objectContaining({ where: { status: 'REJECTED', playerId: { in: ['a', 'b'] } } }));
  });

  it('cherche un pseudo sans tenir compte des majuscules, et limite la longueur de la recherche', async () => {
    prisma.gamePlayer.findMany.mockResolvedValue([]);
    prisma.gamePlayer.count.mockResolvedValue(0);
    await service.listSmashPlayers(`  ${'x'.repeat(100)}  `);
    expect(prisma.gamePlayer.findMany.mock.calls[0]![0].where).toEqual({ pseudo: { contains: 'x'.repeat(40), mode: 'insensitive' } });
    expect(prisma.gameSession.groupBy).not.toHaveBeenCalled(); // aucun joueur : pas de requête inutile
  });

  it('ne sélectionne jamais le hash du secret', async () => {
    prisma.gamePlayer.findMany.mockResolvedValue([]);
    prisma.gamePlayer.count.mockResolvedValue(0);
    await service.listSmashPlayers();
    expect(JSON.stringify(prisma.gamePlayer.findMany.mock.calls[0]![0].select)).not.toContain('tokenHash');
  });
});

describe('modération : masquer, réafficher, supprimer', () => {
  it('masque un joueur et journalise l’action dans la même transaction (identifiant seulement, jamais le pseudo)', async () => {
    await service.setSmashPlayerHidden('pl_1', true, 'admin_1');
    expect(tx.gamePlayer.updateMany).toHaveBeenCalledWith({ where: { id: 'pl_1' }, data: { hidden: true } });
    expect(auditEntry).toHaveBeenCalledWith({ action: 'SMASH_PLAYER_HIDDEN', adminUserId: 'admin_1', details: { playerId: 'pl_1', hidden: true } }, tx);
  });

  it('supprime un joueur (et ses parties par cascade) et journalise', async () => {
    await service.deleteSmashPlayer('pl_1', 'admin_1');
    expect(tx.gamePlayer.deleteMany).toHaveBeenCalledWith({ where: { id: 'pl_1' } });
    expect(auditEntry).toHaveBeenCalledWith({ action: 'SMASH_PLAYER_DELETED', adminUserId: 'admin_1', details: { playerId: 'pl_1' } }, tx);
  });

  it('un joueur déjà supprimé donne 404 et rien n’est journalisé', async () => {
    tx.gamePlayer.updateMany.mockResolvedValue({ count: 0 });
    tx.gamePlayer.deleteMany.mockResolvedValue({ count: 0 });
    await expect(service.setSmashPlayerHidden('x', true, 'admin_1')).rejects.toMatchObject({ status: 404 });
    await expect(service.deleteSmashPlayer('x', 'admin_1')).rejects.toMatchObject({ status: 404 });
    expect(auditEntry).not.toHaveBeenCalled();
  });

  it('les deux actions sont dans la liste fermée du journal d’audit', () => {
    expect(AUDIT_ACTIONS).toContain('SMASH_PLAYER_HIDDEN');
    expect(AUDIT_ACTIONS).toContain('SMASH_PLAYER_DELETED');
  });
});

describe('routes /api/v1/admin/smash/players/[id]', () => {
  const call = (handler: typeof route.PATCH, method: string, body?: unknown, headers: Record<string, string> = {}) =>
    handler(
      new Request('http://localhost/api/v1/admin/smash/players/pl_1', {
        method,
        headers: { 'content-type': 'application/json', host: 'localhost', ...headers },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
      { params: { id: 'pl_1' } },
    );

  it('PATCH masque / réaffiche avec l’identifiant de l’administrateur connecté', async () => {
    const response = await call(route.PATCH, 'PATCH', { hidden: true });
    expect(response.status).toBe(200);
    expect(tx.gamePlayer.updateMany).toHaveBeenCalledWith({ where: { id: 'pl_1' }, data: { hidden: true } });
    expect(auditEntry).toHaveBeenCalledWith(expect.objectContaining({ adminUserId: 'admin_1' }), tx);
  });

  it('PATCH refuse un choix mal formé', async () => {
    for (const body of [{}, { hidden: 'oui' }, { hidden: null }]) expect((await call(route.PATCH, 'PATCH', body)).status).toBe(422);
    expect(tx.gamePlayer.updateMany).not.toHaveBeenCalled();
  });

  it('DELETE supprime', async () => {
    expect((await call(route.DELETE, 'DELETE')).status).toBe(200);
    expect(tx.gamePlayer.deleteMany).toHaveBeenCalledWith({ where: { id: 'pl_1' } });
  });

  it('401 sans session administrateur : rien n’est lu ni modifié', async () => {
    requireAdminApi.mockRejectedValue(new HttpError(401, 'UNAUTHENTICATED', 'Connexion requise.'));
    expect((await call(route.PATCH, 'PATCH', { hidden: true })).status).toBe(401);
    expect((await call(route.DELETE, 'DELETE')).status).toBe(401);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('refuse une requête venue d’un autre site (403)', async () => {
    const response = await call(route.DELETE, 'DELETE', undefined, { origin: 'https://evil.example' });
    expect(response.status).toBe(403);
    expect(requireAdminApi).not.toHaveBeenCalled();
  });
});

describe('écran « Classement du jeu »', () => {
  it('est dans le menu du back-office, ouvert à tous les comptes (pas réservé à la propriétaire)', () => {
    const nav = read('src/components/admin/AdminNav.tsx');
    expect(nav).toMatch(/href: '\/admin\/classement', label: 'Classement du jeu'[^}]*ownerOnly: false/);
  });

  it('la page vérifie la session et ne lit ni le secret ni le téléphone de personne', () => {
    const page = read('src/app/admin/(protege)/classement/page.tsx');
    expect(page).toContain('requireAdminPage()');
    expect(page).not.toMatch(/tokenHash|phone/);
  });
});
