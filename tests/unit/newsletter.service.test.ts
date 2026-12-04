import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CONFIRMATION_COOLDOWN_HOURS, NEWSLETTER_CONSENT_VERSION, PENDING_PURGE_DAYS } from '@/lib/constants/newsletter';
import { EmailSendError, type EmailTransport } from '@/server/integrations/resend';
import { HttpError } from '@/server/http';

// Base et Resend SIMULÉS : on vérifie la logique — double opt-in, délai d'une confirmation par 24 h, désinscription, droit à l'oubli, export.
const m = vi.hoisted(() => {
  const tx = {
    newsletterSubscriber: { update: vi.fn(), delete: vi.fn() },
    newsletterDelivery: { updateMany: vi.fn() },
    adminAuditLog: { create: vi.fn() },
  };
  const prisma = {
    newsletterSubscriber: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
      count: vi.fn(),
    },
    storeSettings: { findUnique: vi.fn() },
    $transaction: vi.fn(async (callback: (client: typeof tx) => Promise<unknown>) => callback(tx)),
  };
  return { tx, prisma, env: { site: 'https://meerakinks.com' as string | undefined }, config: { current: { apiKey: 're_test', from: 'Meëra Kinks <commandes@meerakinks.com>' } as { apiKey: string; from: string } | null }, auditEntry: vi.fn(async () => undefined) };
});
vi.mock('@/server/db', () => ({ prisma: m.prisma }));
vi.mock('@/lib/env', () => ({ getServerEnv: () => ({ NEXT_PUBLIC_SITE_URL: m.env.site }) }));
vi.mock('@/server/logger', () => ({ logInfo: vi.fn(), logError: vi.fn() }));
vi.mock('@/server/auth/tokens', () => ({ generateSessionToken: () => 'N'.repeat(43) }));
vi.mock('@/server/services/audit.service', () => ({ auditEntry: m.auditEntry }));
vi.mock('@/server/integrations/resend', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/server/integrations/resend')>()), getEmailConfig: () => m.config.current }));

const service = await import('@/server/services/newsletter.service');

const NOW = new Date('2026-12-02T10:00:00Z');
const TOKEN = 'T'.repeat(43);
const send = vi.fn(async () => ({ id: 'email_1' }));
const transport = { send } as unknown as EmailTransport;
const subscriberRow = (overrides: Record<string, unknown> = {}) => ({ id: 'sub_1', email: 'awa@example.com', status: 'PENDING', token: TOKEN, lastConfirmationSentAt: null, ...overrides });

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
  m.env.site = 'https://meerakinks.com';
  m.config.current = { apiKey: 're_test', from: 'Meëra Kinks <commandes@meerakinks.com>' };
  m.prisma.newsletterSubscriber.findUnique.mockResolvedValue(null);
  m.prisma.newsletterSubscriber.create.mockResolvedValue(subscriberRow({ token: 'N'.repeat(43) }));
  m.prisma.newsletterSubscriber.update.mockResolvedValue(subscriberRow({ token: 'N'.repeat(43) }));
  m.prisma.newsletterSubscriber.updateMany.mockResolvedValue({ count: 1 });
  m.prisma.newsletterSubscriber.deleteMany.mockResolvedValue({ count: 0 });
  m.prisma.storeSettings.findUnique.mockResolvedValue({ storeName: 'Meëra Kinks' });
  m.prisma.$transaction.mockImplementation(async (callback: (client: typeof m.tx) => Promise<unknown>) => callback(m.tx));
  send.mockResolvedValue({ id: 'email_1' });
});

describe('requestSubscription — double opt-in', () => {
  it('nouvelle adresse : « en attente », avec la version du consentement, puis UN e-mail de confirmation avec le lien à jeton', async () => {
    const outcome = await service.requestSubscription('awa@example.com', { source: 'FOOTER', sendConfirmation: true, now: NOW, transport });
    expect(outcome).toBe('created');
    expect(m.prisma.newsletterSubscriber.create).toHaveBeenCalledWith({
      data: { email: 'awa@example.com', status: 'PENDING', source: 'FOOTER', consentTextVersion: NEWSLETTER_CONSENT_VERSION, consentAt: NOW, confirmedAt: null, unsubscribedAt: null, token: 'N'.repeat(43) },
      select: { id: true, email: true, token: true, lastConfirmationSentAt: true },
    });
    expect(send).toHaveBeenCalledTimes(1);
    const email = send.mock.calls[0]![0] as { to: string; from: string; html: string; text: string; subject: string };
    expect(email.to).toBe('awa@example.com');
    expect(email.from).toBe('Meëra Kinks <commandes@meerakinks.com>');
    expect(email.subject).toContain('Confirmez');
    expect(email.html).toContain(`https://meerakinks.com/newsletter/confirmation?token=${'N'.repeat(43)}`);
    expect(email.text).toContain('/newsletter/confirmation?token=');
  });

  it('adresse déjà ACTIVE : aucun e-mail, aucune écriture (la réponse publique reste identique)', async () => {
    m.prisma.newsletterSubscriber.findUnique.mockResolvedValue(subscriberRow({ status: 'ACTIVE' }));
    expect(await service.requestSubscription('awa@example.com', { source: 'FOOTER', sendConfirmation: true, now: NOW, transport })).toBe('already_active');
    expect(send).not.toHaveBeenCalled();
    expect(m.prisma.newsletterSubscriber.create).not.toHaveBeenCalled();
    expect(m.prisma.newsletterSubscriber.update).not.toHaveBeenCalled();
  });

  it('adresse « en attente » : au plus UN e-mail par 24 h (la réservation est conditionnelle)', async () => {
    m.prisma.newsletterSubscriber.findUnique.mockResolvedValue(subscriberRow());
    m.prisma.newsletterSubscriber.updateMany.mockResolvedValueOnce({ count: 0 }); // déjà envoyé il y a moins de 24 h
    expect(await service.requestSubscription('awa@example.com', { source: 'FOOTER', sendConfirmation: true, now: NOW, transport })).toBe('throttled');
    expect(send).not.toHaveBeenCalled();

    expect(await service.requestSubscription('awa@example.com', { source: 'FOOTER', sendConfirmation: true, now: NOW, transport })).toBe('confirmation_sent');
    expect(send).toHaveBeenCalledTimes(1);
    const claim = m.prisma.newsletterSubscriber.updateMany.mock.calls[1]![0] as { where: { OR: Array<Record<string, unknown>> }; data: unknown };
    expect(claim.where.OR).toEqual([{ lastConfirmationSentAt: null }, { lastConfirmationSentAt: { lt: new Date(NOW.getTime() - CONFIRMATION_COOLDOWN_HOURS * 3_600_000) } }]);
    expect(claim.data).toEqual({ lastConfirmationSentAt: NOW });
  });

  it('adresse désinscrite qui se ré-inscrit : nouveau consentement, NOUVEAU jeton, retour à « en attente »', async () => {
    m.prisma.newsletterSubscriber.findUnique.mockResolvedValue(subscriberRow({ status: 'UNSUBSCRIBED', token: 'ancien' }));
    await service.requestSubscription('awa@example.com', { source: 'CONTACT', sendConfirmation: true, now: NOW, transport });
    expect(m.prisma.newsletterSubscriber.update).toHaveBeenCalledWith({
      where: { id: 'sub_1' },
      data: { status: 'PENDING', source: 'CONTACT', consentTextVersion: NEWSLETTER_CONSENT_VERSION, consentAt: NOW, confirmedAt: null, unsubscribedAt: null, token: 'N'.repeat(43) },
      select: { id: true, email: true, token: true, lastConfirmationSentAt: true },
    });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('depuis une commande (sendConfirmation: false) : adresse notée « en attente », AUCUN e-mail en plus, même sans Resend configuré', async () => {
    m.config.current = null;
    expect(await service.requestSubscription('awa@example.com', { source: 'ORDER', sendConfirmation: false, now: NOW, transport })).toBe('created');
    expect(send).not.toHaveBeenCalled();
    expect(m.prisma.newsletterSubscriber.create).toHaveBeenCalledTimes(1);
  });

  it('Resend ou adresse du site non configurés : 503 clair, rien d’envoyé', async () => {
    m.config.current = null;
    expect((await failure(service.requestSubscription('awa@example.com', { source: 'FOOTER', sendConfirmation: true, now: NOW, transport }))).status).toBe(503);
    m.config.current = { apiKey: 're_test', from: 'a@b.c' };
    m.env.site = undefined;
    expect((await failure(service.requestSubscription('awa@example.com', { source: 'FOOTER', sendConfirmation: true, now: NOW, transport }))).status).toBe(503);
    expect(send).not.toHaveBeenCalled();
  });

  it('échec d’envoi : la réservation de 24 h est rendue (la personne peut réessayer) et la réponse est un 503', async () => {
    send.mockRejectedValueOnce(new EmailSendError('Resend est injoignable.', true, null, 'network'));
    const error = await failure(service.requestSubscription('awa@example.com', { source: 'FOOTER', sendConfirmation: true, now: NOW, transport }));
    expect(error.status).toBe(503);
    expect(m.prisma.newsletterSubscriber.updateMany).toHaveBeenLastCalledWith({ where: { id: 'sub_1', lastConfirmationSentAt: NOW }, data: { lastConfirmationSentAt: null } });
  });

  it('deux demandes simultanées pour la même adresse : la seconde (unicité) ne fait rien et ne plante pas', async () => {
    m.prisma.newsletterSubscriber.create.mockRejectedValueOnce(Object.assign(new Error('unique'), { code: 'P2002' }));
    expect(await service.requestSubscription('awa@example.com', { source: 'FOOTER', sendConfirmation: true, now: NOW, transport })).toBe('pending');
    expect(send).not.toHaveBeenCalled();
  });

  it('normalise l’adresse en minuscules', async () => {
    await service.requestSubscription('  Awa@Example.COM ', { source: 'FOOTER', sendConfirmation: false, now: NOW });
    expect(m.prisma.newsletterSubscriber.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { email: 'awa@example.com' } }));
  });

  it('requestSubscriptionQuietly ne lève JAMAIS (le message de contact ou la commande ne doivent rien perdre)', async () => {
    m.prisma.newsletterSubscriber.findUnique.mockRejectedValue(new Error('base indisponible'));
    await expect(service.requestSubscriptionQuietly('awa@example.com', { source: 'CONTACT', sendConfirmation: true, now: NOW, transport })).resolves.toBeNull();
  });
});

describe('confirmation', () => {
  it('« en attente » devient ACTIVE ; déjà active : rien à faire', async () => {
    m.prisma.newsletterSubscriber.findUnique.mockResolvedValue({ id: 'sub_1', status: 'PENDING' });
    expect(await service.confirmSubscription(TOKEN, NOW)).toBe('confirmed');
    expect(m.prisma.newsletterSubscriber.updateMany).toHaveBeenCalledWith({ where: { id: 'sub_1', status: 'PENDING' }, data: { status: 'ACTIVE', confirmedAt: NOW } });
    m.prisma.newsletterSubscriber.findUnique.mockResolvedValue({ id: 'sub_1', status: 'ACTIVE' });
    expect(await service.confirmSubscription(TOKEN, NOW)).toBe('already');
  });

  it('jeton inconnu : invalide. Une adresse désinscrite n’est JAMAIS réactivée par un ancien lien', async () => {
    m.prisma.newsletterSubscriber.findUnique.mockResolvedValue(null);
    expect(await service.confirmSubscription(TOKEN, NOW)).toBe('invalid');
    m.prisma.newsletterSubscriber.findUnique.mockResolvedValue({ id: 'sub_1', status: 'UNSUBSCRIBED' });
    m.prisma.newsletterSubscriber.updateMany.mockClear();
    expect(await service.confirmSubscription(TOKEN, NOW)).toBe('invalid');
    expect(m.prisma.newsletterSubscriber.updateMany).not.toHaveBeenCalled();
  });

  it('inspectToken lit l’état sans rien modifier', async () => {
    m.prisma.newsletterSubscriber.findUnique.mockResolvedValue({ status: 'PENDING' });
    expect(await service.inspectToken(TOKEN)).toBe('PENDING');
    m.prisma.newsletterSubscriber.findUnique.mockResolvedValue(null);
    expect(await service.inspectToken(TOKEN)).toBe('INVALID');
    expect(m.prisma.newsletterSubscriber.updateMany).not.toHaveBeenCalled();
  });
});

describe('désinscription', () => {
  it('immédiate ; les envois pas encore partis de cette personne sont ignorés, dans la même transaction', async () => {
    m.prisma.newsletterSubscriber.findUnique.mockResolvedValue({ id: 'sub_1', status: 'ACTIVE' });
    expect(await service.unsubscribe(TOKEN, NOW)).toBe('unsubscribed');
    expect(m.tx.newsletterSubscriber.update).toHaveBeenCalledWith({ where: { id: 'sub_1' }, data: { status: 'UNSUBSCRIBED', unsubscribedAt: NOW }, select: { id: true } });
    expect(m.tx.newsletterDelivery.updateMany).toHaveBeenCalledWith({ where: { subscriberId: 'sub_1', status: 'PENDING' }, data: { status: 'SKIPPED' } });
  });

  it('idempotente (déjà désinscrite) ; jeton inconnu : invalide', async () => {
    m.prisma.newsletterSubscriber.findUnique.mockResolvedValue({ id: 'sub_1', status: 'UNSUBSCRIBED' });
    expect(await service.unsubscribe(TOKEN, NOW)).toBe('already');
    expect(m.prisma.$transaction).not.toHaveBeenCalled();
    m.prisma.newsletterSubscriber.findUnique.mockResolvedValue(null);
    expect(await service.unsubscribe(TOKEN, NOW)).toBe('invalid');
  });

  it('une inscription « en attente » peut aussi être annulée par le lien', async () => {
    m.prisma.newsletterSubscriber.findUnique.mockResolvedValue({ id: 'sub_1', status: 'PENDING' });
    expect(await service.unsubscribe(TOKEN, NOW)).toBe('unsubscribed');
  });
});

describe('accusé de réception de commande, droit à l’oubli et rétention', () => {
  it('le bouton de confirmation n’apparaît que pour une inscription demandée À LA COMMANDE et encore en attente', async () => {
    m.prisma.newsletterSubscriber.findUnique.mockResolvedValue({ status: 'PENDING', source: 'ORDER', token: TOKEN });
    expect(await service.findOrderConfirmationToken('Awa@Example.com')).toBe(TOKEN);
    for (const row of [{ status: 'PENDING', source: 'FOOTER', token: TOKEN }, { status: 'ACTIVE', source: 'ORDER', token: TOKEN }, null]) {
      m.prisma.newsletterSubscriber.findUnique.mockResolvedValue(row);
      expect(await service.findOrderConfirmationToken('awa@example.com')).toBeNull();
    }
    expect(await service.findOrderConfirmationToken(null)).toBeNull();
  });

  it('effacement d’une adresse (client anonymisé) : dans la transaction de l’appelant ; sans adresse, rien', async () => {
    const tx = { newsletterSubscriber: { deleteMany: vi.fn(async () => ({ count: 1 })) } };
    expect(await service.deleteSubscriptionByEmail(tx as never, ' Awa@Example.com ')).toBe(1);
    expect(tx.newsletterSubscriber.deleteMany).toHaveBeenCalledWith({ where: { email: 'awa@example.com' } });
    expect(await service.deleteSubscriptionByEmail(tx as never, null)).toBe(0);
    expect(tx.newsletterSubscriber.deleteMany).toHaveBeenCalledTimes(1);
  });

  it(`une inscription jamais confirmée est supprimée après ${PENDING_PURGE_DAYS} jours, et elles seules`, async () => {
    m.prisma.newsletterSubscriber.deleteMany.mockResolvedValue({ count: 4 });
    expect(await service.purgePendingSubscribers(NOW)).toBe(4);
    expect(m.prisma.newsletterSubscriber.deleteMany).toHaveBeenCalledWith({ where: { status: 'PENDING', createdAt: { lt: new Date(NOW.getTime() - PENDING_PURGE_DAYS * 86_400_000) } } });
  });
});

describe('back-office : liste, export CSV, suppression', () => {
  const row = (overrides: Record<string, unknown> = {}) => ({
    id: 'sub_1', email: 'awa@example.com', status: 'ACTIVE', source: 'FOOTER', consentAt: new Date('2026-12-01T09:00:00Z'), consentTextVersion: '2026-12-01',
    confirmedAt: new Date('2026-12-01T09:05:00Z'), unsubscribedAt: null, ...overrides,
  });

  it('liste filtrée, paginée par 50, avec les compteurs par statut', async () => {
    m.prisma.newsletterSubscriber.findMany.mockResolvedValue([row()]);
    m.prisma.newsletterSubscriber.count.mockImplementation(async (args?: { where?: { status?: string } }) => ({ PENDING: 2, ACTIVE: 9, UNSUBSCRIBED: 1 }[args?.where?.status ?? ''] ?? 12));
    const page = await service.listSubscribers({ status: 'ACTIVE', search: 'AWA', page: 2 });
    const query = m.prisma.newsletterSubscriber.findMany.mock.calls[0]![0] as { where: unknown; skip: number; take: number };
    expect(query.where).toEqual({ status: 'ACTIVE', email: { contains: 'awa' } });
    expect([query.skip, query.take]).toEqual([50, 50]);
    expect(page.counts).toEqual({ PENDING: 2, ACTIVE: 9, UNSUBSCRIBED: 1 });
    expect(page.items[0]).toMatchObject({ email: 'awa@example.com', status: 'ACTIVE', consentAt: '2026-12-01T09:00:00.000Z', unsubscribedAt: null });
  });

  it('export CSV : BOM, « ; », une adresse qui ressemble à une formule est neutralisée, et l’export est journalisé', async () => {
    m.prisma.newsletterSubscriber.findMany.mockResolvedValue([row(), row({ id: 'sub_2', email: '=cmd|calc@example.com', status: 'UNSUBSCRIBED', unsubscribedAt: new Date('2026-12-02T00:00:00Z') })]);
    const { csv, count } = await service.exportSubscribersCsv('admin_1');
    expect(count).toBe(2);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const lines = csv.slice(1).split('\r\n');
    expect(lines[0]).toBe('E-mail;Statut;Source;Consentement;Version du texte;Confirmation;Désinscription');
    expect(lines[1]).toBe('awa@example.com;Active;Pied de page;2026-12-01;2026-12-01;2026-12-01;');
    expect(lines[2]!.startsWith("'=cmd|calc@example.com;Désinscrite;")).toBe(true);
    expect(m.auditEntry).toHaveBeenCalledWith({ action: 'SUBSCRIBERS_EXPORTED', adminUserId: 'admin_1', details: { count: 2 } });
  });

  it('suppression définitive : l’identifiant est journalisé, jamais l’adresse ; introuvable : 404', async () => {
    m.prisma.newsletterSubscriber.findUnique.mockResolvedValue({ id: 'sub_1' });
    expect(await service.deleteSubscriber('sub_1', 'admin_1')).toEqual({ id: 'sub_1' });
    expect(m.tx.newsletterSubscriber.delete).toHaveBeenCalledWith({ where: { id: 'sub_1' }, select: { id: true } });
    expect(m.auditEntry).toHaveBeenCalledWith({ action: 'SUBSCRIBER_DELETED', adminUserId: 'admin_1', details: { subscriberId: 'sub_1' } }, m.tx);
    expect(JSON.stringify(m.auditEntry.mock.calls)).not.toContain('example.com');
    m.prisma.newsletterSubscriber.findUnique.mockResolvedValue(null);
    expect((await failure(service.deleteSubscriber('absente', 'admin_1'))).status).toBe(404);
  });
});
