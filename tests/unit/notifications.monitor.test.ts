import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EmailTransport, OutgoingEmail } from '@/server/integrations/resend';

// Alerte de seuil de consommation (type MONITOR_ALERT) dans la boîte d'envoi : le service, la mesure et le niveau viennent de la clé
// de déduplication, les chiffres du dernier relevé. Base, Resend et journaux sont simulés.
const { prismaMock, getEmailConfig, logInfo, logError } = vi.hoisted(() => ({
  prismaMock: { emailNotification: { findMany: vi.fn(), updateMany: vi.fn() }, storeSettings: { findUnique: vi.fn() }, serviceUsageSnapshot: { findFirst: vi.fn() } },
  getEmailConfig: vi.fn(),
  logInfo: vi.fn(),
  logError: vi.fn(),
}));
vi.mock('@/server/db', () => ({ prisma: prismaMock }));
vi.mock('@/server/logger', () => ({ logInfo, logError }));
vi.mock('@/server/services/receipt-pdf.service', () => ({ loadOrderDocument: vi.fn() }));
vi.mock('@/server/integrations/resend', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/server/integrations/resend')>()), getEmailConfig }));

const { processOutbox, sendMonitorAlertNow } = await import('@/server/services/notifications.service');

const NOW = new Date('2026-12-01T10:00:00.000Z');
const clock = () => NOW;
const CONFIG = { apiKey: 're_test', from: 'Meëra Kinks <commandes@meera.example>' };
const KEY = 'monitor:RESEND:emails_day:WARNING:2026-12';

const row = (overrides: Record<string, unknown> = {}) => ({
  id: 'mail_1',
  type: 'MONITOR_ALERT',
  toEmail: 'vendeuse@example.com',
  dedupeKey: KEY,
  status: 'PENDING',
  attempts: 0,
  nextAttemptAt: new Date('2026-12-01T09:00:00.000Z'),
  orderId: null,
  ...overrides,
});
const transportReturning = (id = 'msg_1') => {
  const send = vi.fn(async (_email: OutgoingEmail) => ({ id }));
  return { send } satisfies EmailTransport & { send: typeof send };
};
const settleOf = () => prismaMock.emailNotification.updateMany.mock.calls[1]![0] as { where: Record<string, unknown>; data: Record<string, any> };

beforeEach(() => {
  vi.clearAllMocks();
  getEmailConfig.mockReturnValue(CONFIG);
  prismaMock.emailNotification.findMany.mockResolvedValue([row()]);
  prismaMock.emailNotification.updateMany.mockResolvedValue({ count: 1 });
  prismaMock.storeSettings.findUnique.mockResolvedValue({ storeName: 'Meëra Kinks' });
  prismaMock.serviceUsageSnapshot.findFirst.mockResolvedValue({ used: 88, limit: 100, unit: 'count', takenAt: NOW });
});

describe('processOutbox — alerte de surveillance', () => {
  it('envoie l’alerte avec le service, la mesure, le niveau et les chiffres du dernier relevé, sans pièce jointe', async () => {
    const transport = transportReturning('msg_9');
    const summary = await processOutbox({ now: clock, transport });
    expect(summary).toMatchObject({ configured: true, claimed: 1, sent: 1, failed: 0 });

    const sent = transport.send.mock.calls[0]![0];
    expect(sent.from).toBe(CONFIG.from);
    expect(sent.to).toBe('vendeuse@example.com');
    expect(sent.subject).toBe('Avertissement : Resend à 88 % de la limite — E-mails envoyés aujourd’hui');
    expect(sent.html).toContain('88 sur 100 (88 %)');
    expect(sent.text).toContain('Prépare une optimisation');
    expect(sent.idempotencyKey).toBe(`${KEY}:a1`);
    expect(sent.attachments).toBeUndefined();
    expect(settleOf().data).toMatchObject({ status: 'SENT', providerMessageId: 'msg_9' });
  });

  it('retrouve le dernier relevé de CE service et de CETTE mesure', async () => {
    await processOutbox({ now: clock, transport: transportReturning() });
    expect(prismaMock.serviceUsageSnapshot.findFirst).toHaveBeenCalledWith({
      where: { service: 'RESEND', metric: 'emails_day' },
      orderBy: { takenAt: 'desc' },
      select: { used: true, limit: true, unit: true, takenAt: true },
    });
  });

  it('un relevé sans limite enregistrée reprend la limite du catalogue', async () => {
    prismaMock.serviceUsageSnapshot.findFirst.mockResolvedValue({ used: 90, limit: null, unit: 'count', takenAt: NOW });
    const transport = transportReturning();
    await processOutbox({ now: clock, transport });
    expect(transport.send.mock.calls[0]![0].html).toContain('90 sur 100 (90 %)');
  });

  it('relevé déjà purgé : abandon immédiat (réessayer ne servirait à rien), rien n’est envoyé', async () => {
    prismaMock.serviceUsageSnapshot.findFirst.mockResolvedValue(null);
    const transport = transportReturning();
    const summary = await processOutbox({ now: clock, transport });
    expect(summary).toMatchObject({ claimed: 1, sent: 0, failed: 1 });
    expect(transport.send).not.toHaveBeenCalled();
    expect(settleOf().data).toMatchObject({ status: 'FAILED', lastError: 'Relevé de consommation introuvable (purgé).' });
  });

  it('clé de déduplication illisible : abandon immédiat', async () => {
    prismaMock.emailNotification.findMany.mockResolvedValue([row({ dedupeKey: 'monitor:INCONNU:x:ATTENTION:2026-12' })]);
    const transport = transportReturning();
    await processOutbox({ now: clock, transport });
    expect(transport.send).not.toHaveBeenCalled();
    expect(settleOf().data).toMatchObject({ status: 'FAILED', lastError: 'Alerte de surveillance illisible.' });
  });
});

describe('sendMonitorAlertNow', () => {
  it('ne traite que l’alerte demandée, une à la fois', async () => {
    prismaMock.emailNotification.findMany.mockResolvedValue([]); // rien à envoyer : aucun appel réseau
    const summary = await sendMonitorAlertNow(KEY);
    expect(summary).toMatchObject({ configured: true, claimed: 0 });
    const call = prismaMock.emailNotification.findMany.mock.calls[0]![0];
    expect(call.where.dedupeKey).toBe(KEY);
    expect(call.take).toBe(1);
  });

  it('ne lève JAMAIS : un échec laisse la ligne attendre la tâche quotidienne', async () => {
    prismaMock.emailNotification.findMany.mockRejectedValue(new Error('base indisponible'));
    await expect(sendMonitorAlertNow(KEY)).resolves.toBeNull();
    expect(logError).toHaveBeenCalledWith('email.monitor_alert_failed', {}, expect.any(Error));
  });
});
