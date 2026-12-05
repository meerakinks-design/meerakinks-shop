import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NEWSLETTER_DAILY_CAP } from '@/lib/constants/service-limits';
import { NEWSLETTER_MAX_ATTEMPTS, PROMO_EMAIL_MAX_PRODUCTS } from '@/lib/constants/newsletter';
import { formatFcfa } from '@/lib/money';
import { EmailSendError, type EmailTransport } from '@/server/integrations/resend';
import { HttpError } from '@/server/http';

// Base et Resend SIMULÉS : on vérifie la logique — une seule annonce par promotion, réservation des envois, plafond du jour, reprises,
// désinscrites ignorées, promotion terminée, bascule un à un quand un lot est refusé.
const m = vi.hoisted(() => {
  const models = () => ({
    promotion: { findUnique: vi.fn(), findMany: vi.fn(), updateMany: vi.fn() },
    newsletterCampaign: { findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn(), updateMany: vi.fn() },
    newsletterSubscriber: { findMany: vi.fn() },
    newsletterDelivery: { createMany: vi.fn(), findMany: vi.fn(), updateMany: vi.fn(), count: vi.fn() },
    storeSettings: { findUnique: vi.fn() },
    product: { findMany: vi.fn() },
  });
  const tx = models();
  const prisma = { ...models(), $transaction: vi.fn(async (callback: (client: typeof tx) => Promise<unknown>) => callback(tx)) };
  return {
    tx,
    prisma,
    state: { sentToday: 0, pending: 0 },
    site: { current: 'https://meerakinks.com' as string | null },
    config: { current: { apiKey: 're_test', from: 'Meëra Kinks <commandes@meerakinks.com>' } as { apiKey: string; from: string } | null },
    auditEntry: vi.fn(async () => undefined),
    purgePendingSubscribers: vi.fn(async () => 2),
  };
});
vi.mock('@/server/db', () => ({ prisma: m.prisma }));
vi.mock('@/server/logger', () => ({ logInfo: vi.fn(), logError: vi.fn() }));
vi.mock('@/server/services/audit.service', () => ({ auditEntry: m.auditEntry }));
vi.mock('@/server/services/newsletter.service', () => ({ getSiteUrl: () => m.site.current, purgePendingSubscribers: m.purgePendingSubscribers }));
vi.mock('@/server/integrations/resend', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/server/integrations/resend')>()), getEmailConfig: () => m.config.current }));

const service = await import('@/server/services/newsletter-campaign.service');

const NOW = new Date('2026-12-05T12:00:00Z');
const at = (iso: string) => new Date(iso);
const promotion = (overrides: Record<string, unknown> = {}) => ({
  id: 'promo_1', name: 'Black Friday', percent: 20, scope: 'ALL', startsAt: at('2026-12-01T00:00:00Z'), endsAt: at('2026-12-15T23:59:00Z'), stoppedAt: null, notifiedAt: null,
  campaign: null, categories: [], ...overrides,
});
const due = (index: number, overrides: Record<string, unknown> = {}) => ({
  id: `del_${index}`, attempts: 0, nextAttemptAt: at('2026-12-05T11:00:00Z'),
  subscriber: { id: `sub_${index}`, email: `abonnee${index}@example.com`, token: String(index).repeat(43).slice(0, 43), status: 'ACTIVE' },
  ...overrides,
});
const failure = async (promise: Promise<unknown>): Promise<HttpError> => {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(HttpError);
    return error as HttpError;
  }
  throw new Error('une erreur était attendue');
};

const sendBatch = vi.fn();
const send = vi.fn();
const transport = { send, sendBatch } as unknown as EmailTransport;
const options = { now: () => NOW, transport };

const updatesWhere = (predicate: (call: { where: Record<string, any>; data: Record<string, any> }) => boolean) =>
  m.prisma.newsletterDelivery.updateMany.mock.calls.map((call) => call[0] as { where: Record<string, any>; data: Record<string, any> }).filter(predicate);

beforeEach(() => {
  vi.clearAllMocks();
  m.state.sentToday = 0;
  m.state.pending = 3;
  m.site.current = 'https://meerakinks.com';
  m.config.current = { apiKey: 're_test', from: 'Meëra Kinks <commandes@meerakinks.com>' };
  m.prisma.$transaction.mockImplementation(async (callback: (client: typeof m.tx) => Promise<unknown>) => callback(m.tx));
  m.prisma.storeSettings.findUnique.mockResolvedValue({ storeName: 'Meëra Kinks' });
  m.prisma.product.findMany.mockResolvedValue([]);
  m.prisma.newsletterCampaign.findUnique.mockResolvedValue({ id: 'camp_1', status: 'SENDING', promotion: promotion() });
  m.prisma.newsletterCampaign.updateMany.mockResolvedValue({ count: 1 });
  m.prisma.newsletterDelivery.updateMany.mockResolvedValue({ count: 1 });
  m.prisma.newsletterDelivery.count.mockImplementation(async (args: { where: { status: string } }) => (args.where.status === 'SENT' ? m.state.sentToday : args.where.status === 'PENDING' ? m.state.pending : 0));
  m.prisma.newsletterDelivery.findMany.mockResolvedValue([]);
  sendBatch.mockImplementation(async (emails: unknown[]) => ({ ids: emails.map((_, index) => `msg_${index}`) }));
  send.mockImplementation(async () => ({ id: 'msg_single' }));
});

describe('createCampaignForPromotion — une seule annonce par promotion', () => {
  beforeEach(() => {
    m.prisma.promotion.findUnique.mockResolvedValue(promotion());
    m.prisma.newsletterSubscriber.findMany.mockResolvedValue([{ id: 'sub_1' }, { id: 'sub_2' }, { id: 'sub_3' }]);
    m.tx.promotion.updateMany.mockResolvedValue({ count: 1 });
    m.tx.newsletterCampaign.create.mockResolvedValue({ id: 'camp_1' });
  });

  it('une ligne d’envoi par abonnée ACTIVE (les « en attente » n’en reçoivent aucune), l’objet est écrit pour la promotion', async () => {
    const result = await service.createCampaignForPromotion('promo_1', NOW);
    expect(result).toEqual({ id: 'camp_1', totalRecipients: 3, created: true });
    expect(m.prisma.newsletterSubscriber.findMany).toHaveBeenCalledWith({ where: { status: 'ACTIVE' }, select: { id: true } });
    expect(m.tx.newsletterCampaign.create).toHaveBeenCalledWith({ data: { promotionId: 'promo_1', subject: '−20 % sur tout le site jusqu’au 15 déc.', totalRecipients: 3, status: 'QUEUED' }, select: { id: true } });
    expect(m.tx.newsletterDelivery.createMany).toHaveBeenCalledWith({ data: [{ campaignId: 'camp_1', subscriberId: 'sub_1' }, { campaignId: 'camp_1', subscriberId: 'sub_2' }, { campaignId: 'camp_1', subscriberId: 'sub_3' }], skipDuplicates: true });
  });

  it('la réservation « notifiedAt » est posée UNE fois, dans la transaction', async () => {
    await service.createCampaignForPromotion('promo_1', NOW);
    expect(m.tx.promotion.updateMany).toHaveBeenCalledWith({ where: { id: 'promo_1', notifiedAt: null }, data: { notifiedAt: NOW } });
  });

  it('aucune abonnée active : campagne terminée tout de suite, aucune ligne d’envoi', async () => {
    m.prisma.newsletterSubscriber.findMany.mockResolvedValue([]);
    const result = await service.createCampaignForPromotion('promo_1', NOW);
    expect(result).toMatchObject({ totalRecipients: 0, created: true });
    expect((m.tx.newsletterCampaign.create.mock.calls[0]![0] as { data: { status: string } }).data.status).toBe('DONE');
    expect(m.tx.newsletterDelivery.createMany).not.toHaveBeenCalled();
  });

  it('une promotion qui a déjà sa campagne : on renvoie la campagne existante, rien de nouveau (prolonger ne renvoie pas d’annonce)', async () => {
    m.prisma.promotion.findUnique.mockResolvedValue(promotion({ campaign: { id: 'camp_old' }, notifiedAt: at('2026-12-01T10:00:00Z') }));
    m.prisma.newsletterCampaign.findUnique.mockResolvedValue({ id: 'camp_old', totalRecipients: 9 });
    expect(await service.createCampaignForPromotion('promo_1', NOW)).toEqual({ id: 'camp_old', totalRecipients: 9, created: false });
    expect(m.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('deux créations simultanées : la seconde perd la réservation et renvoie la campagne de la première', async () => {
    m.tx.promotion.updateMany.mockResolvedValue({ count: 0 });
    m.prisma.newsletterCampaign.findUnique.mockResolvedValue({ id: 'camp_first', totalRecipients: 3 });
    expect(await service.createCampaignForPromotion('promo_1', NOW)).toEqual({ id: 'camp_first', totalRecipients: 3, created: false });
    expect(m.tx.newsletterCampaign.create).not.toHaveBeenCalled();
  });

  it('promotion introuvable : 404 ; terminée ou arrêtée : 409 (on ne prévient pas d’une offre périmée)', async () => {
    m.prisma.promotion.findUnique.mockResolvedValue(null);
    expect((await failure(service.createCampaignForPromotion('x', NOW))).status).toBe(404);
    m.prisma.promotion.findUnique.mockResolvedValue(promotion({ endsAt: at('2026-12-05T11:59:00Z') }));
    expect((await failure(service.createCampaignForPromotion('promo_1', NOW))).status).toBe(409);
    m.prisma.promotion.findUnique.mockResolvedValue(promotion({ stoppedAt: at('2026-12-03T00:00:00Z') }));
    expect((await failure(service.createCampaignForPromotion('promo_1', NOW))).status).toBe(409);
    expect(m.prisma.$transaction).not.toHaveBeenCalled();
  });
});

describe('sendCampaignBatch — envoi par lots', () => {
  it('envoie un lot : un e-mail par abonnée avec SON lien de désinscription et l’en-tête List-Unsubscribe ; chaque envoi est marqué envoyé ; campagne terminée', async () => {
    m.prisma.newsletterDelivery.findMany.mockResolvedValueOnce([due(1), due(2), due(3)]).mockResolvedValue([]);
    sendBatch.mockImplementation(async () => {
      m.state.pending = 0;
      return { ids: ['msg_a', 'msg_b', 'msg_c'] };
    });
    const result = await service.sendCampaignBatch('camp_1', options);

    expect(sendBatch).toHaveBeenCalledTimes(1);
    const emails = sendBatch.mock.calls[0]![0] as Array<{ to: string; from: string; subject: string; html: string; text: string; headers: Record<string, string> }>;
    expect(emails.map((email) => email.to)).toEqual(['abonnee1@example.com', 'abonnee2@example.com', 'abonnee3@example.com']);
    for (const [index, email] of emails.entries()) {
      const token = due(index + 1).subscriber.token;
      expect(email.from).toBe('Meëra Kinks <commandes@meerakinks.com>');
      expect(email.subject).toBe('−20 % sur tout le site jusqu’au 15 déc.');
      expect(email.headers).toEqual({ 'List-Unsubscribe': `<https://meerakinks.com/api/v1/newsletter/unsubscribe?token=${token}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' });
      expect(email.html).toContain(`https://meerakinks.com/newsletter/desabonnement?token=${token}`);
      expect(email.text).toContain(`/newsletter/desabonnement?token=${token}`);
      expect(email.html).toContain('https://meerakinks.com/?filtre=offres#boutique');
    }
    expect(updatesWhere((call) => call.data.status === 'SENT').map((call) => [call.where.id, call.data.providerMessageId])).toEqual([['del_1', 'msg_a'], ['del_2', 'msg_b'], ['del_3', 'msg_c']]);
    expect(result).toMatchObject({ sent: 3, failed: 0, skipped: 0, remaining: 0, status: 'DONE', reason: 'done', configured: true });
    expect(m.prisma.newsletterCampaign.updateMany).toHaveBeenCalledWith({ where: { id: 'camp_1', status: { in: ['QUEUED', 'SENDING'] } }, data: { status: 'DONE', finishedAt: NOW } });
  });

  describe('produits en promotion joints à l’annonce', () => {
    const row = (overrides: Record<string, unknown> = {}) => ({
      name: 'Sérum éclat', slug: 'serum-eclat', price: 10000, salePrice: null, stock: null, categoryId: 'cat_1',
      images: [{ url: 'https://res.cloudinary.com/demo/image/upload/v1/meera/serum.jpg', alt: 'Flacon de sérum' }], ...overrides,
    });
    const sentEmails = () => sendBatch.mock.calls[0]![0] as Array<{ html: string; text: string }>;
    const run = async () => {
      m.prisma.newsletterDelivery.findMany.mockResolvedValueOnce([due(1), due(2)]).mockResolvedValue([]);
      await service.sendCampaignBatch('camp_1', options);
    };

    it('lit les produits UNE fois pour tout le lot ; chaque e-mail montre le prix barré, le prix promotionnel (−20 %) et la photo recadrée en JPG', async () => {
      m.prisma.product.findMany.mockResolvedValue([row()]);
      await run();
      expect(m.prisma.product.findMany).toHaveBeenCalledTimes(1);
      expect(m.prisma.product.findMany.mock.calls[0]![0]).toMatchObject({ where: { status: 'PUBLISHED' } });
      for (const email of sentEmails()) {
        expect(email.html).toContain('Sérum éclat');
        expect(email.html).toContain(`>${formatFcfa(10000)}</s>`);
        expect(email.html).toContain(formatFcfa(8000));
        expect(email.html).toContain('href="https://meerakinks.com/produit/serum-eclat"');
        expect(email.html).toContain('/image/upload/c_fill,g_auto,w_520,h_520,f_jpg,q_auto/v1/meera/serum.jpg');
        expect(email.text).toContain(`${formatFcfa(8000)} au lieu de ${formatFcfa(10000)}`);
      }
    });

    it('promotion par catégories : seuls les produits de ces catégories sont demandés', async () => {
      m.prisma.newsletterCampaign.findUnique.mockResolvedValue({
        id: 'camp_1', status: 'SENDING',
        promotion: promotion({ scope: 'CATEGORIES', categories: [{ categoryId: 'cat_soins', category: { name: 'Nos soins', position: 1 } }] }),
      });
      m.prisma.product.findMany.mockResolvedValue([row({ categoryId: 'cat_soins' })]);
      await run();
      expect(m.prisma.product.findMany.mock.calls[0]![0]).toMatchObject({ where: { status: 'PUBLISHED', categoryId: { in: ['cat_soins'] } } });
    });

    it('un produit épuisé, ou déjà moins cher que la promotion (prix permanent), n’est pas présenté comme « en promotion »', async () => {
      m.prisma.product.findMany.mockResolvedValue([
        row({ name: 'Épuisé', slug: 'epuise', stock: 0 }),
        row({ name: 'Déjà bradé', slug: 'deja-brade', salePrice: 7000 }),
        row({ name: 'Disponible', slug: 'disponible', stock: 5 }),
      ]);
      await run();
      const { html } = sentEmails()[0]!;
      expect(html).toContain('Disponible');
      expect(html).not.toContain('Épuisé');
      expect(html).not.toContain('Déjà bradé');
    });

    it('plafonné : jamais plus de cartes que le maximum prévu (la liste complète reste sur le site)', async () => {
      m.prisma.product.findMany.mockResolvedValue(Array.from({ length: PROMO_EMAIL_MAX_PRODUCTS + 5 }, (_, index) => row({ name: `Produit ${index}`, slug: `produit-${index}` })));
      await run();
      expect(sentEmails()[0]!.html.match(/class="pcard"/g)).toHaveLength(PROMO_EMAIL_MAX_PRODUCTS);
    });

    it('lecture des produits en panne : l’annonce part quand même, sans cartes (une panne ne bloque jamais une campagne)', async () => {
      m.prisma.product.findMany.mockRejectedValue(new Error('base indisponible'));
      await run();
      expect(sendBatch).toHaveBeenCalledTimes(1);
      expect(sentEmails()[0]!.html).not.toContain('pcard"');
      expect(sentEmails()[0]!.html).toContain('>Voir les offres<');
    });
  });

  it('chaque envoi est RÉSERVÉ avant de partir : celui dont la réservation échoue (pris par une autre exécution) n’est pas envoyé', async () => {
    m.prisma.newsletterDelivery.findMany.mockResolvedValueOnce([due(1), due(2)]).mockResolvedValue([]);
    m.prisma.newsletterDelivery.updateMany.mockImplementation(async (args: { where: { id?: string; nextAttemptAt?: Date }; data: Record<string, any> }) => ({ count: args.where.nextAttemptAt && args.where.id === 'del_2' ? 0 : 1 }));
    await service.sendCampaignBatch('camp_1', options);
    const emails = sendBatch.mock.calls[0]![0] as Array<{ to: string }>;
    expect(emails.map((email) => email.to)).toEqual(['abonnee1@example.com']);
    const claim = updatesWhere((call) => call.where.nextAttemptAt !== undefined)[0]!;
    expect(claim.where).toEqual({ id: 'del_1', status: 'PENDING', nextAttemptAt: at('2026-12-05T11:00:00Z') });
    expect(claim.data).toMatchObject({ attempts: { increment: 1 } });
  });

  it('une abonnée désinscrite depuis la création de la campagne est IGNORÉE (jamais envoyée)', async () => {
    m.prisma.newsletterDelivery.findMany.mockResolvedValueOnce([due(1), due(2, { subscriber: { id: 'sub_2', email: 'partie@example.com', token: 'x'.repeat(43), status: 'UNSUBSCRIBED' } })]).mockResolvedValue([]);
    const result = await service.sendCampaignBatch('camp_1', options);
    expect((sendBatch.mock.calls[0]![0] as Array<{ to: string }>).map((email) => email.to)).toEqual(['abonnee1@example.com']);
    expect(updatesWhere((call) => call.data.status === 'SKIPPED')[0]!.where).toEqual({ id: { in: ['del_2'] } });
    expect(result.skipped).toBe(1);
  });

  it('la clé d’idempotence du lot ne dépend que des identifiants des envois : rejouer le même lot ne l’envoie pas deux fois', async () => {
    m.prisma.newsletterDelivery.findMany.mockResolvedValue([]);
    for (let run = 0; run < 2; run += 1) {
      m.prisma.newsletterDelivery.findMany.mockResolvedValueOnce([due(1, { attempts: run }), due(2, { attempts: run })]);
      await service.sendCampaignBatch('camp_1', options);
    }
    const keys = sendBatch.mock.calls.map((call) => (call[1] as { idempotencyKey: string }).idempotencyKey);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[0]).toMatch(/^nl:camp_1:[0-9a-f]{32}$/);
  });

  it('panne passagère de Resend : tout le lot est reprogrammé avec une attente croissante, rien n’est marqué envoyé, la boucle s’arrête', async () => {
    m.prisma.newsletterDelivery.findMany.mockResolvedValueOnce([due(1), due(2, { attempts: 1 })]).mockResolvedValue([]);
    sendBatch.mockRejectedValue(new EmailSendError('Resend 503 : indisponible', true, 503, 'service'));
    const result = await service.sendCampaignBatch('camp_1', options);
    expect(result).toMatchObject({ sent: 0, retrying: 2, failed: 0, reason: 'error' });
    const retries = updatesWhere((call) => call.data.status === 'PENDING' && call.data.lastError !== undefined);
    expect(retries.map((call) => [call.where.id, call.data.nextAttemptAt])).toEqual([
      ['del_1', new Date(NOW.getTime() + 5 * 60_000)], // 1re tentative échouée : +5 min
      ['del_2', new Date(NOW.getTime() + 30 * 60_000)], // 2e tentative échouée : +30 min
    ]);
    expect(updatesWhere((call) => call.data.status === 'SENT')).toHaveLength(0);
  });

  it(`après ${NEWSLETTER_MAX_ATTEMPTS} tentatives, l’envoi est abandonné (échec définitif)`, async () => {
    m.prisma.newsletterDelivery.findMany.mockResolvedValueOnce([due(1, { attempts: NEWSLETTER_MAX_ATTEMPTS - 1 })]).mockResolvedValue([]);
    sendBatch.mockRejectedValue(new EmailSendError('Resend est injoignable.', true, null, 'network'));
    const result = await service.sendCampaignBatch('camp_1', options);
    expect(result).toMatchObject({ failed: 1, retrying: 0 });
    expect(updatesWhere((call) => call.data.status === 'FAILED')).toHaveLength(1);
  });

  it('lot refusé pour une raison DÉFINITIVE (adresse invalide, 422) : bascule sur des envois un à un ; la mauvaise adresse échoue seule', async () => {
    m.prisma.newsletterDelivery.findMany.mockResolvedValueOnce([due(1), due(2), due(3)]).mockResolvedValue([]);
    sendBatch.mockRejectedValue(new EmailSendError('Resend 422 (validation_error) : invalid to', false, 422, 'validation_error'));
    send.mockImplementation(async (email: { to: string }) => {
      if (email.to === 'abonnee2@example.com') throw new EmailSendError('Resend 422 : adresse invalide', false, 422, 'validation_error');
      return { id: `msg_${email.to}` };
    });
    const result = await service.sendCampaignBatch('camp_1', options);
    expect(send).toHaveBeenCalledTimes(3);
    expect(result).toMatchObject({ sent: 2, failed: 1 });
    expect(updatesWhere((call) => call.data.status === 'FAILED').map((call) => call.where.id)).toEqual(['del_2']);
    expect(updatesWhere((call) => call.data.status === 'SENT').map((call) => call.where.id)).toEqual(['del_1', 'del_3']);
    expect((send.mock.calls[0]![0] as { idempotencyKey: string }).idempotencyKey).toBe('nl:del_1');
  });

  it('plafond du jour (limite − réserve des commandes) : plus rien ne part, la suite attend demain', async () => {
    m.state.sentToday = NEWSLETTER_DAILY_CAP;
    const result = await service.sendCampaignBatch('camp_1', options);
    expect(result).toMatchObject({ sent: 0, quotaLeft: 0, reason: 'quota' });
    expect(sendBatch).not.toHaveBeenCalled();
    expect(m.prisma.newsletterDelivery.findMany).not.toHaveBeenCalled();
  });

  it('il reste un peu de plafond : le lot est limité à ce qui reste', async () => {
    m.state.sentToday = NEWSLETTER_DAILY_CAP - 2;
    await service.sendCampaignBatch('camp_1', options);
    expect((m.prisma.newsletterDelivery.findMany.mock.calls[0]![0] as { take: number }).take).toBe(2);
  });

  it('les e-mails de commande gardent leur réserve : le plafond de la newsletter est strictement inférieur à la limite du jour', () => {
    expect(NEWSLETTER_DAILY_CAP).toBeLessThan(100);
    expect(NEWSLETTER_DAILY_CAP).toBeGreaterThan(0);
  });

  it('envoi non configuré : rien n’est touché, l’écran l’explique', async () => {
    m.config.current = null;
    const result = await service.sendCampaignBatch('camp_1', options);
    expect(result).toMatchObject({ configured: false, reason: 'not_configured', sent: 0 });
    expect(m.prisma.newsletterDelivery.findMany).not.toHaveBeenCalled();
    m.config.current = { apiKey: 're_test', from: 'a@b.c' };
    m.site.current = null;
    expect((await service.sendCampaignBatch('camp_1', options)).configured).toBe(false);
  });

  it('promotion terminée, arrêtée ou supprimée : la campagne est ANNULÉE, rien ne part (on n’annonce pas une offre périmée)', async () => {
    for (const ended of [promotion({ endsAt: at('2026-12-05T11:00:00Z') }), promotion({ stoppedAt: at('2026-12-04T00:00:00Z') }), null]) {
      vi.clearAllMocks();
      m.prisma.newsletterCampaign.findUnique.mockResolvedValue({ id: 'camp_1', status: 'SENDING', promotion: ended });
      m.prisma.newsletterDelivery.count.mockResolvedValue(0);
      m.prisma.$transaction.mockImplementation(async (callback: (client: typeof m.tx) => Promise<unknown>) => callback(m.tx));
      const result = await service.sendCampaignBatch('camp_1', options);
      expect(result).toMatchObject({ status: 'CANCELLED', reason: 'cancelled', sent: 0 });
      expect(m.tx.newsletterDelivery.updateMany).toHaveBeenCalledWith({ where: { campaignId: 'camp_1', status: 'PENDING' }, data: { status: 'SKIPPED' } });
      expect(sendBatch).not.toHaveBeenCalled();
    }
  });

  it('campagne terminée ou annulée : rien à envoyer', async () => {
    m.prisma.newsletterCampaign.findUnique.mockResolvedValue({ id: 'camp_1', status: 'DONE', promotion: promotion() });
    expect((await service.sendCampaignBatch('camp_1', options)).reason).toBe('done');
    m.prisma.newsletterCampaign.findUnique.mockResolvedValue({ id: 'camp_1', status: 'CANCELLED', promotion: promotion() });
    expect((await service.sendCampaignBatch('camp_1', options)).reason).toBe('cancelled');
    expect(sendBatch).not.toHaveBeenCalled();
  });

  it('première exécution : la campagne passe de « en attente » à « en cours »', async () => {
    m.prisma.newsletterCampaign.findUnique.mockResolvedValue({ id: 'camp_1', status: 'QUEUED', promotion: promotion() });
    await service.sendCampaignBatch('camp_1', options);
    expect(m.prisma.newsletterCampaign.updateMany).toHaveBeenCalledWith({ where: { id: 'camp_1', status: 'QUEUED' }, data: { status: 'SENDING', startedAt: NOW } });
  });

  it('campagne introuvable : 404', async () => {
    m.prisma.newsletterCampaign.findUnique.mockResolvedValue(null);
    expect((await failure(service.sendCampaignBatch('x', options))).status).toBe(404);
  });

  it('sans sendBatch (transport simple), les envois partent un à un', async () => {
    m.prisma.newsletterDelivery.findMany.mockResolvedValueOnce([due(1), due(2)]).mockResolvedValue([]);
    const simple = { send } as unknown as EmailTransport;
    const result = await service.sendCampaignBatch('camp_1', { now: () => NOW, transport: simple });
    expect(send).toHaveBeenCalledTimes(2);
    expect(result.sent).toBe(2);
  });
});

describe('annulation', () => {
  it('annule une campagne en cours : les envois restants sont ignorés, l’annulation est journalisée', async () => {
    m.prisma.newsletterCampaign.findUnique.mockResolvedValue({ id: 'camp_1', status: 'SENDING' });
    expect(await service.cancelCampaign('camp_1', 'admin_1', NOW)).toEqual({ id: 'camp_1' });
    expect(m.tx.newsletterDelivery.updateMany).toHaveBeenCalledWith({ where: { campaignId: 'camp_1', status: 'PENDING' }, data: { status: 'SKIPPED' } });
    expect(m.tx.newsletterCampaign.updateMany).toHaveBeenCalledWith({ where: { id: 'camp_1', status: { in: ['QUEUED', 'SENDING'] } }, data: { status: 'CANCELLED', finishedAt: NOW } });
    expect(m.auditEntry).toHaveBeenCalledWith({ action: 'CAMPAIGN_CANCELLED', adminUserId: 'admin_1', details: { campaignId: 'camp_1' } });
  });

  it('introuvable : 404 ; déjà terminée : 409', async () => {
    m.prisma.newsletterCampaign.findUnique.mockResolvedValue(null);
    expect((await failure(service.cancelCampaign('x', null, NOW))).status).toBe(404);
    m.prisma.newsletterCampaign.findUnique.mockResolvedValue({ id: 'camp_1', status: 'DONE' });
    expect((await failure(service.cancelCampaign('camp_1', null, NOW))).status).toBe(409);
  });

  it('promotion arrêtée : seule une annonce pas finie est annulée', async () => {
    m.prisma.newsletterCampaign.findUnique.mockResolvedValue({ id: 'camp_1', status: 'DONE' });
    await service.cancelCampaignForPromotion('promo_1', NOW);
    expect(m.prisma.$transaction).not.toHaveBeenCalled();
    m.prisma.newsletterCampaign.findUnique.mockResolvedValue({ id: 'camp_1', status: 'QUEUED' });
    await service.cancelCampaignForPromotion('promo_1', NOW);
    expect(m.prisma.$transaction).toHaveBeenCalledTimes(1);
  });
});

describe('processNewsletterCron — tâche quotidienne', () => {
  beforeEach(() => {
    m.prisma.promotion.findMany.mockResolvedValue([]);
    m.prisma.newsletterCampaign.findMany.mockResolvedValue([]);
  });

  it('cherche les annonces « au début de la promotion » dont l’heure est venue, reprend les campagnes en cours et nettoie les inscriptions non confirmées', async () => {
    m.prisma.newsletterCampaign.findMany.mockResolvedValue([{ id: 'camp_1' }]);
    m.prisma.newsletterCampaign.findUnique.mockResolvedValue({ id: 'camp_1', status: 'DONE', promotion: promotion() });
    const summary = await service.processNewsletterCron(options);
    expect((m.prisma.promotion.findMany.mock.calls[0]![0] as { where: unknown }).where).toEqual({ notify: 'AT_START', notifiedAt: null, stoppedAt: null, startsAt: { lte: NOW }, endsAt: { gt: NOW } });
    expect((m.prisma.newsletterCampaign.findMany.mock.calls[0]![0] as { where: unknown }).where).toEqual({ status: { in: ['QUEUED', 'SENDING'] } });
    expect(m.purgePendingSubscribers).toHaveBeenCalledWith(NOW);
    expect(summary).toEqual({ started: 0, campaigns: 1, sent: 0, pendingPurged: 2 });
  });

  it('une annonce « au début » due crée sa campagne ; une campagne qui existe déjà n’est pas recréée', async () => {
    m.prisma.promotion.findMany.mockResolvedValue([{ id: 'promo_1' }]);
    m.prisma.promotion.findUnique.mockResolvedValue(promotion());
    m.prisma.newsletterSubscriber.findMany.mockResolvedValue([{ id: 'sub_1' }]);
    m.tx.promotion.updateMany.mockResolvedValue({ count: 1 });
    m.tx.newsletterCampaign.create.mockResolvedValue({ id: 'camp_new' });
    expect((await service.processNewsletterCron(options)).started).toBe(1);

    m.prisma.promotion.findUnique.mockResolvedValue(promotion({ campaign: { id: 'camp_new' } }));
    m.prisma.newsletterCampaign.findUnique.mockResolvedValue({ id: 'camp_new', totalRecipients: 1 });
    expect((await service.processNewsletterCron(options)).started).toBe(0);
  });

  it('une panne de la newsletter ne fait jamais lever la tâche (les e-mails de commande ne doivent pas en dépendre)', async () => {
    m.prisma.newsletterCampaign.findMany.mockResolvedValue([{ id: 'camp_1' }]);
    m.prisma.newsletterCampaign.findUnique.mockRejectedValue(new Error('base indisponible'));
    m.purgePendingSubscribers.mockRejectedValueOnce(new Error('purge impossible'));
    await expect(service.processNewsletterCron(options)).resolves.toMatchObject({ campaigns: 0, pendingPurged: 0 });
  });

  it('plafond atteint : les campagnes suivantes ne sont pas essayées', async () => {
    m.state.sentToday = NEWSLETTER_DAILY_CAP;
    m.prisma.newsletterCampaign.findMany.mockResolvedValue([{ id: 'camp_1' }, { id: 'camp_2' }]);
    await service.processNewsletterCron(options);
    expect(m.prisma.newsletterCampaign.findUnique).toHaveBeenCalledTimes(1);
  });
});
