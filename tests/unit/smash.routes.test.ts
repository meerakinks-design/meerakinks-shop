import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SMASH_COOKIE, SMASH_LEADERBOARD_CACHE, SMASH_RATE_LIMITS } from '@/lib/constants/smash-board';
import { HttpError } from '@/server/http';

const TOKEN = 'T'.repeat(43);
const PLAYER_RECORD = { id: 'pl_1', pseudo: 'Koffi', pseudoKey: 'koffi', hidden: false, gamesCount: 0, bestSeconds: 0, bestScore: 0, bestAt: null, lastSeenAt: new Date() };
const SUMMARY = { pseudo: 'Koffi', bestSeconds: 0, bestScore: 0, gamesCount: 0, rank: null };
const BOARD = { entries: [{ rank: 1, pseudo: 'Awa', seconds: 91, score: 800 }], total: 1 };

const service = vi.hoisted(() => ({
  findPlayerByToken: vi.fn(),
  registerPlayer: vi.fn(),
  renamePlayer: vi.fn(),
  deletePlayer: vi.fn(),
  startSession: vi.fn(),
  submitScore: vi.fn(),
  summarizePlayer: vi.fn(),
  getLeaderboard: vi.fn(),
}));
const consumeRateLimit = vi.hoisted(() => vi.fn());
vi.mock('@/server/services/smash.service', () => service);
vi.mock('@/server/services/rate-limit', () => ({ consumeRateLimit }));
vi.mock('@/server/logger', () => ({ logInfo: vi.fn(), logError: vi.fn() }));

const player = await import('@/app/api/v1/smash/player/route');
const session = await import('@/app/api/v1/smash/session/route');
const score = await import('@/app/api/v1/smash/score/route');
const leaderboard = await import('@/app/api/v1/smash/leaderboard/route');

const URL_BASE = 'http://localhost/api/v1/smash';
const make = (path: string, method: string, options: { body?: unknown; cookie?: boolean; headers?: Record<string, string> } = {}) =>
  new Request(`${URL_BASE}/${path}`, {
    method,
    headers: { 'content-type': 'application/json', host: 'localhost', ...(options.cookie ? { cookie: `${SMASH_COOKIE.name}=${TOKEN}` } : {}), ...options.headers },
    ...(options.body === undefined ? {} : { body: typeof options.body === 'string' ? options.body : JSON.stringify(options.body) }),
  });
const json = async (response: Response) => (await response.json()) as { ok: boolean; data?: any; error?: { code: string; message: string; fields?: Record<string, string[]> } };

const GOOD_RESULT = { sessionId: 'abcdefghij1234', durationMs: 20_000, score: 240, smashed: 12, trapsHit: 1, bestStreak: 6 };

beforeEach(() => {
  vi.clearAllMocks();
  consumeRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
  service.findPlayerByToken.mockResolvedValue(PLAYER_RECORD);
  service.summarizePlayer.mockResolvedValue(SUMMARY);
  service.registerPlayer.mockResolvedValue({ player: SUMMARY, token: TOKEN });
  service.renamePlayer.mockResolvedValue({ ...SUMMARY, pseudo: 'Koffi Jr' });
  service.deletePlayer.mockResolvedValue(undefined);
  service.startSession.mockResolvedValue({ sessionId: 'abcdefghij1234' });
  service.submitScore.mockResolvedValue({ ...BOARD, isRecord: true, player: { ...SUMMARY, bestSeconds: 20, bestScore: 240, rank: 2 } });
  service.getLeaderboard.mockResolvedValue(BOARD);
});

describe('GET /api/v1/smash/player', () => {
  it('renvoie le joueur de l’appareil, sans cache', async () => {
    const response = await player.GET(make('player', 'GET', { cookie: true }), undefined);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect((await json(response)).data).toEqual({ player: SUMMARY });
  });

  it('sans cookie : « pas de joueur » est une réponse normale (jamais d’erreur), sans appeler la base', async () => {
    const response = await player.GET(make('player', 'GET'), undefined);
    expect(response.status).toBe(200);
    expect((await json(response)).data).toEqual({ player: null });
    expect(service.findPlayerByToken).not.toHaveBeenCalled();
    expect(response.headers.get('set-cookie')).toBeNull();
  });

  it('un cookie qui ne correspond plus à personne (joueur supprimé, purge) est effacé du navigateur', async () => {
    service.findPlayerByToken.mockResolvedValue(null);
    const response = await player.GET(make('player', 'GET', { cookie: true }), undefined);
    expect((await json(response)).data).toEqual({ player: null });
    expect(response.headers.get('set-cookie')).toContain('Max-Age=0');
  });

  it('limite la fréquence par adresse brouillée (jamais l’adresse en clair)', async () => {
    await player.GET(make('player', 'GET', { headers: { 'x-forwarded-for': '41.202.1.9' } }), undefined);
    const [key, limit, windowSeconds] = consumeRateLimit.mock.calls[0]!;
    expect(key).toMatch(/^smash:player-read:ip:[0-9a-f]{16,}$/);
    expect(key).not.toContain('41.202');
    expect([limit, windowSeconds]).toEqual([SMASH_RATE_LIMITS.read.limit, SMASH_RATE_LIMITS.read.windowSeconds]);
  });
});

describe('POST /api/v1/smash/player (choisir un pseudo)', () => {
  it('crée le joueur et pose le cookie d’identité (HttpOnly) — le secret n’est PAS dans le corps de la réponse', async () => {
    service.findPlayerByToken.mockResolvedValue(null);
    const response = await player.POST(make('player', 'POST', { body: { pseudo: 'Koffi' } }), undefined);
    expect(response.status).toBe(201);
    const body = JSON.stringify(await json(response));
    expect(body).not.toContain(TOKEN);
    const cookie = response.headers.get('set-cookie')!;
    expect(cookie).toContain(`${SMASH_COOKIE.name}=${TOKEN}`);
    expect(cookie).toContain('HttpOnly');
    expect(service.registerPlayer).toHaveBeenCalledWith({ pseudo: 'Koffi', key: 'koffi' });
  });

  it('refuse un pseudo interdit avec le message du motif, sur le champ pseudo, sans rien créer', async () => {
    service.findPlayerByToken.mockResolvedValue(null);
    const response = await player.POST(make('player', 'POST', { body: { pseudo: 'Connard' } }), undefined);
    expect(response.status).toBe(422);
    expect((await json(response)).error?.fields?.pseudo?.[0]).toContain('pas accepté');
    expect(service.registerPlayer).not.toHaveBeenCalled();
  });

  it('un appareil qui a déjà un pseudo doit le renommer, pas en créer un second (409)', async () => {
    const response = await player.POST(make('player', 'POST', { body: { pseudo: 'Autre' }, cookie: true }), undefined);
    expect(response.status).toBe(409);
    expect(service.registerPlayer).not.toHaveBeenCalled();
  });

  it('429 quand la limite est atteinte, avec le délai à attendre', async () => {
    service.findPlayerByToken.mockResolvedValue(null);
    consumeRateLimit.mockResolvedValue({ allowed: false, retryAfterSeconds: 120 });
    const response = await player.POST(make('player', 'POST', { body: { pseudo: 'Koffi' } }), undefined);
    expect(response.status).toBe(429);
    expect(service.registerPlayer).not.toHaveBeenCalled();
  });

  it('refuse une requête venue d’un autre site (403) avant toute lecture', async () => {
    const response = await player.POST(make('player', 'POST', { body: { pseudo: 'Koffi' }, headers: { origin: 'https://evil.example' } }), undefined);
    expect(response.status).toBe(403);
    expect(service.registerPlayer).not.toHaveBeenCalled();
    expect(consumeRateLimit).not.toHaveBeenCalled();
  });

  it('un pseudo déjà pris renvoie 409 avec un message sur le champ', async () => {
    service.findPlayerByToken.mockResolvedValue(null);
    service.registerPlayer.mockRejectedValue(new HttpError(409, 'CONFLICT', 'Ce pseudo est déjà pris. Essayez-en un autre.', { fields: { pseudo: ['Ce pseudo est déjà pris. Essayez-en un autre.'] } }));
    const response = await player.POST(make('player', 'POST', { body: { pseudo: 'Koffi' } }), undefined);
    expect(response.status).toBe(409);
    expect((await json(response)).error?.fields?.pseudo?.[0]).toContain('déjà pris');
    expect(response.headers.get('set-cookie')).toBeNull();
  });
});

describe('PATCH et DELETE /api/v1/smash/player', () => {
  it('PATCH renomme le joueur reconnu par son cookie', async () => {
    const response = await player.PATCH(make('player', 'PATCH', { body: { pseudo: 'Koffi Jr' }, cookie: true }), undefined);
    expect(response.status).toBe(200);
    expect(service.renamePlayer).toHaveBeenCalledWith(PLAYER_RECORD, { pseudo: 'Koffi Jr', key: 'koffijr' });
  });

  it('PATCH sans cookie : 401', async () => {
    service.findPlayerByToken.mockResolvedValue(null);
    expect((await player.PATCH(make('player', 'PATCH', { body: { pseudo: 'Koffi Jr' } }), undefined)).status).toBe(401);
  });

  it('DELETE efface le joueur et ses parties, puis le cookie (droit à l’effacement)', async () => {
    const response = await player.DELETE(make('player', 'DELETE', { cookie: true }), undefined);
    expect(response.status).toBe(200);
    expect(service.deletePlayer).toHaveBeenCalledWith(PLAYER_RECORD);
    expect(response.headers.get('set-cookie')).toContain('Max-Age=0');
    expect((await json(response)).data).toEqual({ player: null });
  });

  it('DELETE sans cookie : 401, rien n’est effacé', async () => {
    service.findPlayerByToken.mockResolvedValue(null);
    expect((await player.DELETE(make('player', 'DELETE'), undefined)).status).toBe(401);
    expect(service.deletePlayer).not.toHaveBeenCalled();
  });
});

describe('POST /api/v1/smash/session et /score', () => {
  it('annonce une partie (201, sans cache) pour un joueur reconnu', async () => {
    const response = await session.POST(make('session', 'POST', { cookie: true }), undefined);
    expect(response.status).toBe(201);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect((await json(response)).data).toEqual({ sessionId: 'abcdefghij1234' });
  });

  it('sans joueur : 401 pour une partie comme pour un score', async () => {
    service.findPlayerByToken.mockResolvedValue(null);
    expect((await session.POST(make('session', 'POST'), undefined)).status).toBe(401);
    expect((await score.POST(make('score', 'POST', { body: GOOD_RESULT }), undefined)).status).toBe(401);
    expect(service.startSession).not.toHaveBeenCalled();
    expect(service.submitScore).not.toHaveBeenCalled();
  });

  it('enregistre un résultat et renvoie le record, le rang et le classement', async () => {
    const response = await score.POST(make('score', 'POST', { body: GOOD_RESULT, cookie: true }), undefined);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const { data } = await json(response);
    expect(data.isRecord).toBe(true);
    expect(data.player.rank).toBe(2);
    expect(data.entries).toHaveLength(1);
    expect(service.submitScore).toHaveBeenCalledWith(PLAYER_RECORD, GOOD_RESULT);
  });

  it.each([
    ['durée négative', { ...GOOD_RESULT, durationMs: -1 }],
    ['score décimal', { ...GOOD_RESULT, score: 1.5 }],
    ['score en texte', { ...GOOD_RESULT, score: '240' }],
    ['partie sans identifiant', { ...GOOD_RESULT, sessionId: '' }],
    ['identifiant avec caractères étrangers', { ...GOOD_RESULT, sessionId: "x'; DROP TABLE" }],
    ['champ manquant', { sessionId: GOOD_RESULT.sessionId, durationMs: 1 }],
  ])('refuse un résultat mal formé (%s) avant tout traitement', async (_name, body) => {
    const response = await score.POST(make('score', 'POST', { body, cookie: true }), undefined);
    expect(response.status).toBe(422);
    expect(service.submitScore).not.toHaveBeenCalled();
  });

  it('refuse un corps trop gros (2 Ko) et un JSON invalide', async () => {
    expect((await score.POST(make('score', 'POST', { body: { ...GOOD_RESULT, junk: 'x'.repeat(3_000) }, cookie: true }), undefined)).status).toBe(413);
    expect((await score.POST(make('score', 'POST', { body: '{pas du json', cookie: true }), undefined)).status).toBeGreaterThanOrEqual(400);
    expect(service.submitScore).not.toHaveBeenCalled();
  });

  it('limite par adresse PUIS par joueur, avant de lire le corps', async () => {
    consumeRateLimit.mockResolvedValueOnce({ allowed: true, retryAfterSeconds: 0 }).mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 30 });
    const response = await score.POST(make('score', 'POST', { body: GOOD_RESULT, cookie: true }), undefined);
    expect(response.status).toBe(429);
    expect(consumeRateLimit.mock.calls.map((call) => call[0] as string)).toEqual([expect.stringMatching(/^smash:score:ip:/), 'smash:score:player:pl_1']);
    expect(service.submitScore).not.toHaveBeenCalled();
  });

  it('un résultat refusé par le contrôle de plausibilité renvoie 422 sans détailler la règle (rien à contourner)', async () => {
    service.submitScore.mockRejectedValue(new HttpError(422, 'VALIDATION_ERROR', 'Ce résultat n’a pas pu être validé.'));
    const response = await score.POST(make('score', 'POST', { body: GOOD_RESULT, cookie: true }), undefined);
    expect(response.status).toBe(422);
    expect((await json(response)).error?.message).toBe('Ce résultat n’a pas pu être validé.');
  });
});

describe('GET /api/v1/smash/leaderboard', () => {
  it('est public, mis en cache 30 s par le réseau de diffusion, et ne contient que pseudo, durée et score', async () => {
    const response = await leaderboard.GET(make('leaderboard', 'GET'), undefined);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe(SMASH_LEADERBOARD_CACHE);
    const { data } = await json(response);
    expect(Object.keys(data.entries[0]).sort()).toEqual(['pseudo', 'rank', 'score', 'seconds']);
    expect(response.headers.get('set-cookie')).toBeNull();
  });

  it('429 quand la limite de lecture est atteinte', async () => {
    consumeRateLimit.mockResolvedValue({ allowed: false, retryAfterSeconds: 10 });
    expect((await leaderboard.GET(make('leaderboard', 'GET'), undefined)).status).toBe(429);
    expect(service.getLeaderboard).not.toHaveBeenCalled();
  });
});
