import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ContactInput } from '@/lib/validation/contact.schema';
import { EmailSendError, type EmailTransport } from '@/server/integrations/resend';

const { prismaMock, getEmailConfig, logInfo, logError } = vi.hoisted(() => ({
  prismaMock: { storeSettings: { findUnique: vi.fn() } },
  getEmailConfig: vi.fn(),
  logInfo: vi.fn(),
  logError: vi.fn(),
}));
vi.mock('@/server/db', () => ({ prisma: prismaMock }));
vi.mock('@/server/logger', () => ({ logInfo, logError }));
vi.mock('@/server/integrations/resend', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/server/integrations/resend')>()), getEmailConfig }));

const { sendContactMessage } = await import('@/server/services/contact.service');

const input: ContactInput = {
  topic: 'PRODUCT',
  name: 'Awa Koné',
  replyChannel: 'EMAIL',
  phoneE164: undefined,
  email: 'awa@example.com',
  orderReference: undefined,
  message: 'Bonjour, ce soin convient-il aux cheveux très secs ?',
  idempotencyKey: '0b9d6f1e-6a43-4d6a-9d0e-3f6a5c2b7e11',
};

const failing = (error: unknown): EmailTransport => ({ send: vi.fn().mockRejectedValue(error) });

beforeEach(() => {
  vi.clearAllMocks();
  getEmailConfig.mockReturnValue({ apiKey: 're_test', from: 'Meëra Kinks <commandes@meerakinks.example>' });
  prismaMock.storeSettings.findUnique.mockResolvedValue({ storeName: 'Meëra Kinks', notificationEmail: 'vendeuse@example.com' });
});

describe('sendContactMessage — échec d’envoi', () => {
  it('répond 503 (réessayable) et journalise le code HTTP ET la cause, sans adresse ni message', async () => {
    const refused = new EmailSendError('Resend 403 (validation_error) : The gmail.com domain is not verified.', true, 403, 'validation_error', 'domain_not_verified');
    await expect(sendContactMessage(input, failing(refused))).rejects.toMatchObject({ status: 503, retryable: true });

    expect(logError).toHaveBeenCalledTimes(1);
    const [event, context] = logError.mock.calls[0] as [string, Record<string, unknown>];
    expect(event).toBe('contact.failed');
    expect(context).toEqual({ topic: 'PRODUCT', status: 403, code: 'validation_error', reason: 'domain_not_verified' });
    const logged = JSON.stringify(logError.mock.calls);
    for (const secret of ['awa@example.com', 'vendeuse@example.com', 'Awa', 'cheveux', 'gmail.com']) expect(logged).not.toContain(secret);
  });

  it('une erreur qui n’est pas un échec de Resend est journalisée avec la cause « other »', async () => {
    await expect(sendContactMessage(input, failing(new Error('boum')))).rejects.toMatchObject({ status: 503 });
    expect(logError.mock.calls[0]![1]).toEqual({ topic: 'PRODUCT', status: null, code: null, reason: 'other' });
  });

  it('succès : un seul envoi, adressé à la vendeuse, réponse directe au client par courriel', async () => {
    const send = vi.fn().mockResolvedValue({ id: 'msg_1' });
    await sendContactMessage(input, { send });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]![0]).toMatchObject({ to: 'vendeuse@example.com', replyTo: 'awa@example.com', idempotencyKey: `contact:${input.idempotencyKey}` });
    expect(logError).not.toHaveBeenCalled();
    expect(logInfo).toHaveBeenCalledWith('contact.sent', { topic: 'PRODUCT', channel: 'EMAIL' });
  });

  it('sans configuration Resend : 503 sans appeler le transport', async () => {
    getEmailConfig.mockReturnValue(null);
    const send = vi.fn();
    await expect(sendContactMessage(input, { send })).rejects.toMatchObject({ status: 503 });
    expect(send).not.toHaveBeenCalled();
    expect(logError).toHaveBeenCalledWith('contact.not_configured');
  });
});
