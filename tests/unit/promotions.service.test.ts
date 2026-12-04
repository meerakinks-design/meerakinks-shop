import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '@/server/http';
import { promotionCreateSchema } from '@/lib/validation/promotion.schema';

// Le service tourne contre une base SIMULÉE (aucun PostgreSQL requis) : on vérifie la logique — dates, chevauchement, arrêt, bandeau.
const { tx, db, campaigns } = vi.hoisted(() => {
  const tx = {
    promotion: { create: vi.fn(), update: vi.fn() },
    adminAuditLog: { create: vi.fn() },
  };
  const db = {
    promotion: { findMany: vi.fn(), findUnique: vi.fn() },
    category: { findMany: vi.fn() },
    product: { findMany: vi.fn() },
    orderItem: { findMany: vi.fn() },
    $transaction: vi.fn(async (callback: (client: typeof tx) => Promise<unknown>) => callback(tx)),
  };
  const campaigns = { createCampaignForPromotion: vi.fn(), cancelCampaignForPromotion: vi.fn() };
  return { tx, db, campaigns };
});
vi.mock('@/server/db', () => ({ prisma: db }));
vi.mock('@/server/services/newsletter-campaign.service', () => campaigns);
const service = await import('@/server/services/promotions.service');

const NOW = new Date('2026-12-01T10:00:00Z');
const at = (iso: string) => new Date(iso);
const input = (overrides: Record<string, unknown> = {}) =>
  promotionCreateSchema.parse({ name: 'Black Friday', percent: 20, scope: 'ALL', endsAt: '2026-12-15T23:59:00.000Z', ...overrides });

const failure = async (promise: Promise<unknown>): Promise<HttpError> => {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(HttpError);
    return error as HttpError;
  }
  throw new Error('une erreur était attendue');
};

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env.SKIP_DB_AT_BUILD;
  db.$transaction.mockImplementation(async (callback: (client: typeof tx) => Promise<unknown>) => callback(tx));
  db.promotion.findMany.mockResolvedValue([]);
  db.category.findMany.mockResolvedValue([]);
  tx.promotion.create.mockResolvedValue({ id: 'promo_new' });
  tx.promotion.update.mockResolvedValue({ id: 'promo_1' });
  tx.adminAuditLog.create.mockResolvedValue({ id: 'audit_1' });
  campaigns.createCampaignForPromotion.mockResolvedValue({ id: 'camp_1', totalRecipients: 12, created: true });
  campaigns.cancelCampaignForPromotion.mockResolvedValue(undefined);
});

describe('loadActivePromotions', () => {
  it('ne lit que les promotions non arrêtées, commencées et pas finies (début inclus, fin exclue)', async () => {
    db.promotion.findMany.mockResolvedValue([
      { id: 'p1', percent: 20, scope: 'CATEGORIES', startsAt: at('2026-11-30T00:00:00Z'), endsAt: at('2026-12-15T00:00:00Z'), stoppedAt: null, categories: [{ categoryId: 'soins' }] },
    ]);
    const rules = await service.loadActivePromotions(db as never, NOW);
    expect((db.promotion.findMany.mock.calls[0]![0] as { where: unknown }).where).toEqual({ stoppedAt: null, startsAt: { lte: NOW }, endsAt: { gt: NOW } });
    expect(rules).toEqual([{ id: 'p1', percent: 20, scope: 'CATEGORIES', categoryIds: ['soins'], startsAt: at('2026-11-30T00:00:00Z'), endsAt: at('2026-12-15T00:00:00Z'), stoppedAt: null }]);
  });

  it('pendant un build sans base de données, aucune lecture', async () => {
    process.env.SKIP_DB_AT_BUILD = '1';
    expect(await service.getActivePromotions(NOW)).toEqual([]);
    expect(await service.getBannerPromotion(NOW)).toBeNull();
    expect(db.promotion.findMany).not.toHaveBeenCalled();
  });
});

describe('createPromotion', () => {
  it('lance tout de suite une promotion « tout le site » et la journalise dans la même transaction', async () => {
    const result = await service.createPromotion(input(), 'admin_1', NOW);
    expect(result).toEqual({ id: 'promo_new', campaignId: null }); // « Ne pas prévenir » par défaut : aucune campagne
    expect(campaigns.createCampaignForPromotion).not.toHaveBeenCalled();
    const { data } = tx.promotion.create.mock.calls[0]![0] as { data: Record<string, unknown> };
    expect(data).toMatchObject({ name: 'Black Friday', percent: 20, scope: 'ALL', startsAt: NOW, endsAt: at('2026-12-15T23:59:00Z'), bannerText: null, createdById: 'admin_1' });
    expect(data).not.toHaveProperty('categories');
    expect(db.$transaction).toHaveBeenCalledTimes(1);
    const audit = (tx.adminAuditLog.create.mock.calls[0]![0] as { data: { action: string; adminUserId: string; details: Record<string, unknown> } }).data;
    expect(audit).toMatchObject({ action: 'PROMOTION_CREATED', adminUserId: 'admin_1' });
    expect(audit.details).toMatchObject({ promotionId: 'promo_new', percent: 20, scope: 'ALL' });
  });

  it('une promotion programmée garde son début ; un début déjà passé veut dire « maintenant »', async () => {
    await service.createPromotion(input({ startsAt: '2026-12-05T00:00:00.000Z' }), null, NOW);
    expect((tx.promotion.create.mock.calls[0]![0] as { data: { startsAt: Date } }).data.startsAt).toEqual(at('2026-12-05T00:00:00Z'));
    await service.createPromotion(input({ startsAt: '2026-11-01T00:00:00.000Z' }), null, NOW);
    expect((tx.promotion.create.mock.calls[1]![0] as { data: { startsAt: Date } }).data.startsAt).toEqual(NOW);
  });

  it('par catégories : les relie, et refuse une catégorie archivée ou disparue', async () => {
    db.category.findMany.mockResolvedValue([{ id: 'soins' }, { id: 'duos' }]);
    await service.createPromotion(input({ scope: 'CATEGORIES', categoryIds: ['soins', 'duos'] }), null, NOW);
    expect((db.category.findMany.mock.calls[0]![0] as { where: unknown }).where).toEqual({ id: { in: ['soins', 'duos'] }, isArchived: false });
    expect((tx.promotion.create.mock.calls[0]![0] as { data: { categories: unknown } }).data.categories).toEqual({ create: [{ categoryId: 'soins' }, { categoryId: 'duos' }] });

    db.category.findMany.mockResolvedValue([{ id: 'soins' }]);
    const error = await failure(service.createPromotion(input({ scope: 'CATEGORIES', categoryIds: ['soins', 'duos'] }), null, NOW));
    expect(error.status).toBe(422);
    expect(error.fields?.categoryIds?.[0]).toContain('catégories');
    expect(tx.promotion.create).toHaveBeenCalledTimes(1);
  });

  it('refuse une fin passée, avant le début, ou au-delà de 90 jours', async () => {
    expect((await failure(service.createPromotion(input({ endsAt: '2026-11-30T00:00:00.000Z' }), null, NOW))).fields?.endsAt?.[0]).toContain('futur');
    expect((await failure(service.createPromotion(input({ startsAt: '2026-12-20T00:00:00.000Z' }), null, NOW))).fields?.endsAt?.[0]).toContain('après le début');
    expect((await failure(service.createPromotion(input({ endsAt: '2027-04-01T00:00:00.000Z' }), null, NOW))).fields?.endsAt?.[0]).toContain('90 jours');
    expect(tx.promotion.create).not.toHaveBeenCalled();
  });

  it('refuse un chevauchement avec une autre promotion prévue, avec un message clair', async () => {
    db.promotion.findMany.mockResolvedValue([{ id: 'autre', startsAt: at('2026-12-10T00:00:00Z'), endsAt: at('2026-12-31T00:00:00Z') }]);
    const error = await failure(service.createPromotion(input(), null, NOW));
    expect(error.status).toBe(409);
    expect(error.message).toBe('Une promotion est déjà prévue du 10 décembre 2026 au 31 décembre 2026 : arrête-la ou choisis d’autres dates.');
    expect(tx.promotion.create).not.toHaveBeenCalled();
    // les arrêtées et les finies sont exclues par la requête
    expect((db.promotion.findMany.mock.calls[0]![0] as { where: unknown }).where).toEqual({ stoppedAt: null, endsAt: { gt: NOW } });
  });

  it('deux périodes qui se touchent (fin = début suivant) sont acceptées', async () => {
    db.promotion.findMany.mockResolvedValue([{ id: 'autre', startsAt: at('2026-12-15T23:59:00Z'), endsAt: at('2026-12-31T00:00:00Z') }]);
    await expect(service.createPromotion(input(), null, NOW)).resolves.toEqual({ id: 'promo_new', campaignId: null });
  });
});

describe('createPromotion — annonce aux abonnées', () => {
  it('« Tout de suite » : prépare la campagne APRÈS l’enregistrement et renvoie son identifiant (l’écran ouvre la jauge d’envoi)', async () => {
    const result = await service.createPromotion(input({ notify: 'NOW' }), 'admin_1', NOW);
    expect(result).toEqual({ id: 'promo_new', campaignId: 'camp_1' });
    expect(campaigns.createCampaignForPromotion).toHaveBeenCalledWith('promo_new', NOW);
    expect((tx.promotion.create.mock.calls[0]![0] as { data: { notify: string } }).data.notify).toBe('NOW');
  });

  it('un échec de préparation de la campagne ne fait JAMAIS échouer la promotion, déjà enregistrée', async () => {
    campaigns.createCampaignForPromotion.mockRejectedValue(new Error('boom'));
    await expect(service.createPromotion(input({ notify: 'NOW' }), null, NOW)).resolves.toEqual({ id: 'promo_new', campaignId: null });
  });

  it('« Au début de la promotion » : rien tout de suite (la tâche quotidienne s’en charge) ; exige un début programmé', async () => {
    const result = await service.createPromotion(input({ notify: 'AT_START', startsAt: '2026-12-05T00:00:00.000Z' }), null, NOW);
    expect(result.campaignId).toBeNull();
    expect(campaigns.createCampaignForPromotion).not.toHaveBeenCalled();
    expect((tx.promotion.create.mock.calls[0]![0] as { data: { notify: string } }).data.notify).toBe('AT_START');

    const error = await failure(service.createPromotion(input({ notify: 'AT_START' }), null, NOW));
    expect(error.status).toBe(422);
    expect(error.fields?.notify?.[0]).toContain('programme');
    expect(tx.promotion.create).toHaveBeenCalledTimes(1);
  });

  it('announcePromotion : une seule annonce par promotion (un second appel renvoie la campagne existante)', async () => {
    expect(await service.announcePromotion('promo_1', NOW)).toEqual({ campaignId: 'camp_1', created: true });
    campaigns.createCampaignForPromotion.mockResolvedValue({ id: 'camp_1', totalRecipients: 12, created: false });
    expect(await service.announcePromotion('promo_1', NOW)).toEqual({ campaignId: 'camp_1', created: false });
  });
});

describe('stopPromotion', () => {
  it('arrête tout de suite : stoppedAt = maintenant, et journalise', async () => {
    db.promotion.findUnique.mockResolvedValue({ id: 'promo_1', name: 'Black Friday', startsAt: at('2026-12-01T00:00:00Z'), endsAt: at('2026-12-15T00:00:00Z'), stoppedAt: null });
    expect(await service.stopPromotion('promo_1', 'admin_1', NOW)).toEqual({ id: 'promo_1' });
    expect(tx.promotion.update).toHaveBeenCalledWith({ where: { id: 'promo_1' }, data: { stoppedAt: NOW }, select: { id: true } });
    expect((tx.adminAuditLog.create.mock.calls[0]![0] as { data: { action: string } }).data.action).toBe('PROMOTION_STOPPED');
    // On ne prévient pas d'une offre qui n'existe plus : l'annonce en cours est annulée.
    expect(campaigns.cancelCampaignForPromotion).toHaveBeenCalledWith('promo_1', NOW);
  });

  it('une promotion programmée peut aussi être annulée', async () => {
    db.promotion.findUnique.mockResolvedValue({ id: 'promo_1', name: 'Noël', startsAt: at('2026-12-20T00:00:00Z'), endsAt: at('2026-12-30T00:00:00Z'), stoppedAt: null });
    await expect(service.stopPromotion('promo_1', null, NOW)).resolves.toEqual({ id: 'promo_1' });
  });

  it('introuvable : 404 ; déjà finie ou déjà arrêtée : 409', async () => {
    db.promotion.findUnique.mockResolvedValue(null);
    expect((await failure(service.stopPromotion('x', null, NOW))).status).toBe(404);
    db.promotion.findUnique.mockResolvedValue({ id: 'p', name: 'A', startsAt: at('2026-11-01T00:00:00Z'), endsAt: at('2026-11-20T00:00:00Z'), stoppedAt: null });
    expect((await failure(service.stopPromotion('p', null, NOW))).status).toBe(409);
    db.promotion.findUnique.mockResolvedValue({ id: 'p', name: 'A', startsAt: at('2026-11-30T00:00:00Z'), endsAt: at('2026-12-20T00:00:00Z'), stoppedAt: at('2026-12-01T09:00:00Z') });
    expect((await failure(service.stopPromotion('p', null, NOW))).status).toBe(409);
    expect(tx.promotion.update).not.toHaveBeenCalled();
  });
});

describe('updatePromotion', () => {
  const running = { id: 'promo_1', startsAt: at('2026-12-01T00:00:00Z'), endsAt: at('2026-12-15T00:00:00Z'), stoppedAt: null };

  it('prolonge la date de fin (et seulement elle), puis journalise les champs changés', async () => {
    db.promotion.findUnique.mockResolvedValue(running);
    await service.updatePromotion('promo_1', { endsAt: at('2026-12-24T23:59:00Z') }, 'admin_1', NOW);
    expect(tx.promotion.update).toHaveBeenCalledWith({ where: { id: 'promo_1' }, data: { endsAt: at('2026-12-24T23:59:00Z') }, select: { id: true } });
    expect((tx.adminAuditLog.create.mock.calls[0]![0] as { data: { details: Record<string, unknown> } }).data.details).toEqual({ promotionId: 'promo_1', fields: 'endsAt' });
    // la période vérifiée exclut la promotion elle-même
    expect((db.promotion.findMany.mock.calls[0]![0] as { where: unknown }).where).toEqual({ stoppedAt: null, endsAt: { gt: NOW }, NOT: { id: 'promo_1' } });
  });

  it('le nom et le texte du bandeau changent même après la fin ; la date de fin, non', async () => {
    const ended = { ...running, endsAt: at('2026-11-20T00:00:00Z') };
    db.promotion.findUnique.mockResolvedValue(ended);
    await expect(service.updatePromotion('promo_1', { name: 'Renommée', bannerText: null }, null, NOW)).resolves.toEqual({ id: 'promo_1' });
    expect(tx.promotion.update).toHaveBeenCalledWith({ where: { id: 'promo_1' }, data: { name: 'Renommée', bannerText: null }, select: { id: true } });
    const error = await failure(service.updatePromotion('promo_1', { endsAt: at('2026-12-24T00:00:00Z') }, null, NOW));
    expect(error.status).toBe(409);
    expect(error.message).toContain('terminée');
  });

  it('refuse une fin passée, au-delà de 90 jours depuis le début, ou qui chevauche la suivante', async () => {
    db.promotion.findUnique.mockResolvedValue(running);
    expect((await failure(service.updatePromotion('promo_1', { endsAt: at('2026-11-30T00:00:00Z') }, null, NOW))).fields?.endsAt?.[0]).toContain('futur');
    expect((await failure(service.updatePromotion('promo_1', { endsAt: at('2027-03-15T00:00:00Z') }, null, NOW))).fields?.endsAt?.[0]).toContain('90 jours');
    db.promotion.findMany.mockResolvedValue([{ id: 'suivante', startsAt: at('2026-12-20T00:00:00Z'), endsAt: at('2026-12-31T00:00:00Z') }]);
    expect((await failure(service.updatePromotion('promo_1', { endsAt: at('2026-12-24T00:00:00Z') }, null, NOW))).status).toBe(409);
    expect(tx.promotion.update).not.toHaveBeenCalled();
  });

  it('introuvable : 404', async () => {
    db.promotion.findUnique.mockResolvedValue(null);
    expect((await failure(service.updatePromotion('x', { name: 'A' }, null, NOW))).status).toBe(404);
  });
});

describe('getBannerPromotion', () => {
  const row = (overrides: Record<string, unknown> = {}) => ({
    id: 'p1', percent: 20, scope: 'CATEGORIES', startsAt: at('2026-12-01T00:00:00Z'), endsAt: at('2026-12-15T23:59:00Z'), stoppedAt: null, bannerText: null,
    categories: [{ categoryId: 'duos', category: { name: 'Nos duos', position: 2 } }, { categoryId: 'soins', category: { name: 'Nos soins', position: 1 } }],
    ...overrides,
  });

  it('génère le texte « −20 % sur Nos soins et Nos duos, jusqu’au 15 décembre à 23 h 59 »', async () => {
    db.promotion.findMany.mockResolvedValue([row()]);
    expect(await service.getBannerPromotion(NOW)).toEqual({
      id: 'p1',
      text: '−20 % sur Nos soins et Nos duos, jusqu’au 15 décembre à 23 h 59',
      percent: 20,
      endsAt: '2026-12-15T23:59:00.000Z',
      cta: 'Voir les offres',
      href: '/?filtre=offres#boutique',
    });
  });

  it('« tout le site », ou le texte écrit par la vendeuse', async () => {
    db.promotion.findMany.mockResolvedValue([row({ scope: 'ALL', categories: [], percent: 10 })]);
    expect((await service.getBannerPromotion(NOW))?.text).toBe('−10 % sur tout le site, jusqu’au 15 décembre à 23 h 59');
    db.promotion.findMany.mockResolvedValue([row({ bannerText: '  Black Friday : −20 % !  ' })]);
    expect((await service.getBannerPromotion(NOW))?.text).toBe('Black Friday : −20 % !');
  });

  it('aucune promotion active : pas de bandeau', async () => {
    db.promotion.findMany.mockResolvedValue([]);
    expect(await service.getBannerPromotion(NOW)).toBeNull();
    db.promotion.findMany.mockResolvedValue([row({ endsAt: at('2026-12-01T09:00:00Z') })]);
    expect(await service.getBannerPromotion(NOW)).toBeNull();
  });
});

describe('listPromotions et statistiques', () => {
  const summaryRow = (id: string, overrides: Record<string, unknown> = {}) => ({
    id, name: id, percent: 20, scope: 'ALL', startsAt: at('2026-12-01T00:00:00Z'), endsAt: at('2026-12-15T00:00:00Z'), stoppedAt: null, bannerText: null, categories: [], ...overrides,
  });

  it('range les états et additionne commandes, articles et chiffre d’affaires (commandes annulées exclues)', async () => {
    db.promotion.findMany.mockResolvedValue([
      summaryRow('courante'),
      summaryRow('future', { startsAt: at('2026-12-20T00:00:00Z'), endsAt: at('2026-12-30T00:00:00Z') }),
      summaryRow('finie', { startsAt: at('2026-11-01T00:00:00Z'), endsAt: at('2026-11-10T00:00:00Z') }),
      summaryRow('arretee', { stoppedAt: at('2026-12-01T08:00:00Z') }),
    ]);
    db.orderItem.findMany.mockResolvedValue([
      { promotionId: 'courante', orderId: 'o1', quantity: 2, lineTotal: 9600 },
      { promotionId: 'courante', orderId: 'o1', quantity: 1, lineTotal: 3600 },
      { promotionId: 'courante', orderId: 'o2', quantity: 1, lineTotal: 4800 },
      { promotionId: 'finie', orderId: 'o3', quantity: 3, lineTotal: 10000 },
    ]);
    const list = await service.listPromotions(NOW);
    expect(list.map((item) => [item.id, item.state])).toEqual([['courante', 'running'], ['future', 'scheduled'], ['finie', 'ended'], ['arretee', 'stopped']]);
    expect(list[0]!.stats).toEqual({ orders: 2, items: 4, revenue: 18000 });
    expect(list[2]!.stats).toEqual({ orders: 1, items: 3, revenue: 10000 });
    expect(list[1]!.stats).toEqual({ orders: 0, items: 0, revenue: 0 });
    expect((db.orderItem.findMany.mock.calls[0]![0] as { where: unknown }).where).toEqual({
      promotionId: { in: ['courante', 'future', 'finie', 'arretee'] },
      order: { deliveryStatus: { not: 'CANCELLED' } },
    });
  });

  it('sans promotion, aucune requête de statistiques', async () => {
    db.promotion.findMany.mockResolvedValue([]);
    expect(await service.listPromotions(NOW)).toEqual([]);
    expect(db.orderItem.findMany).not.toHaveBeenCalled();
  });
});
