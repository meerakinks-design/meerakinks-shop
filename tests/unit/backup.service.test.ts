import { beforeEach, describe, expect, it, vi } from 'vitest';
import { decryptBackup, generateBackupKey, parseBackupKey } from '@/lib/backup/crypto';
import { BackupTimeoutError, type BackupSource } from '@/lib/backup/dump';
import { parseBackup } from '@/lib/backup/format';
import { modelFromDmmf } from '@/lib/backup/model-meta';
import { EmailSendError, type EmailTransport } from '@/server/integrations/resend';

const { prismaMock, env, getEmailConfig, logInfo, logError, toWorkbookXlsx } = vi.hoisted(() => ({
  prismaMock: {
    $queryRaw: vi.fn(),
    storeSettings: { findUnique: vi.fn() },
    order: { findMany: vi.fn() },
    customer: { findMany: vi.fn() },
    product: { findMany: vi.fn() },
    backupRun: { create: vi.fn(), findFirst: vi.fn(), deleteMany: vi.fn() },
    emailNotification: { createMany: vi.fn() },
    adminUser: { findFirst: vi.fn() },
    feedback: { findMany: vi.fn() },
  },
  env: { BACKUP_ENCRYPTION_KEY: undefined as string | undefined, BACKUP_EMAIL_COPY_TO: undefined as string | undefined },
  getEmailConfig: vi.fn(),
  logInfo: vi.fn(),
  logError: vi.fn(),
  toWorkbookXlsx: vi.fn(),
}));
vi.mock('@/server/db', () => ({ prisma: prismaMock }));
vi.mock('@/server/logger', () => ({ logInfo, logError }));
vi.mock('@/lib/env', () => ({ getServerEnv: () => env }));
vi.mock('@/lib/backup/workbook-xlsx', () => ({ toWorkbookXlsx }));
vi.mock('@/server/services/orders-export.service', () => ({ EXPORT_SELECT: {} }));
vi.mock('@/server/integrations/resend', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/server/integrations/resend')>()), getEmailConfig }));

const { runBackup, checkBackupFreshness, purgeOldBackupRuns, recipientsFor, enqueueBackupAlert, formatBytes } = await import('@/server/services/backup.service');

const NOW = new Date('2026-12-06T03:30:00Z');
const KEY = generateBackupKey();
const field = (name: string, kind = 'scalar', type = 'String') => ({ name, kind, type, isList: false, isId: name === 'id', relationFromFields: [] as string[] });
const models = [modelFromDmmf({ name: 'Customer', primaryKey: null, fields: [field('id'), field('fullName'), field('createdAt', 'scalar', 'DateTime')] })];
const source: BackupSource = { readPage: async () => [{ id: 'c1', fullName: 'Aïcha Koné', createdAt: new Date('2026-11-01T10:00:00Z') }] };
const okTransport = (): EmailTransport => ({ send: vi.fn().mockResolvedValue({ id: 'em_1' }) });
const run = (trigger: 'CRON' | 'MANUAL' = 'CRON', extra: Record<string, unknown> = {}) => runBackup({ trigger, adminUserId: trigger === 'MANUAL' ? 'admin_1' : null }, { db: prismaMock as never, now: () => NOW, models, source, ...extra });

beforeEach(() => {
  vi.clearAllMocks();
  env.BACKUP_ENCRYPTION_KEY = KEY;
  env.BACKUP_EMAIL_COPY_TO = 'dev@exemple.ci';
  getEmailConfig.mockReturnValue({ apiKey: 're_test', from: 'Meëra Kinks <commandes@meerakinks.example>' });
  toWorkbookXlsx.mockResolvedValue(Buffer.from('PK-faux-excel'));
  prismaMock.$queryRaw.mockResolvedValue([{ count: 14 }]);
  prismaMock.storeSettings.findUnique.mockResolvedValue({ storeName: 'Meëra Kinks', notificationEmail: 'vendeuse@exemple.ci' });
  prismaMock.order.findMany.mockResolvedValue([]);
  prismaMock.customer.findMany.mockResolvedValue([]);
  prismaMock.product.findMany.mockResolvedValue([]);
  prismaMock.feedback.findMany.mockResolvedValue([]);
  prismaMock.backupRun.create.mockResolvedValue({ id: 'run_1' });
  prismaMock.backupRun.findFirst.mockResolvedValue(null);
  prismaMock.backupRun.deleteMany.mockResolvedValue({ count: 0 });
  prismaMock.emailNotification.createMany.mockResolvedValue({ count: 1 });
  prismaMock.adminUser.findFirst.mockResolvedValue({ createdAt: new Date('2026-11-01T00:00:00Z') });
});

describe('runBackup — passage réussi', () => {
  it('envoie la sauvegarde chiffrée ET l’Excel à la vendeuse et au développeur, et note le passage', async () => {
    const transport = okTransport();
    const outcome = await run('CRON', { transport });
    expect(outcome).toMatchObject({ status: 'OK', errorCode: null, emailsSent: 2, recipients: 2, counts: { Customer: 1 } });
    expect(transport.send).toHaveBeenCalledTimes(2);

    const calls = (transport.send as ReturnType<typeof vi.fn>).mock.calls as [any, any][];
    expect(calls.map(([email]) => email.to)).toEqual(['vendeuse@exemple.ci', 'dev@exemple.ci']);
    const [email] = calls[0]!;
    expect(email.attachments.map((file: { filename: string }) => file.filename)).toEqual(['meera-kinks-sauvegarde-2026-12-06.mkbk', 'meera-kinks-donnees-2026-12-06.xlsx']);
    expect(new Set(calls.map(([mail]) => mail.idempotencyKey)).size).toBe(2); // une clé par destinataire : un envoi n'en masque pas un autre

    // Le fichier joint se relit avec la clé, et contient bien la table.
    const encrypted = Buffer.from(email.attachments[0].content, 'base64');
    expect(encrypted.includes(Buffer.from('Aïcha'))).toBe(false);
    const parsed = parseBackup(decryptBackup(encrypted, parseBackupKey(KEY)));
    expect(parsed.tables.Customer?.[0]).toMatchObject({ id: 'c1', fullName: 'Aïcha Koné' });
    expect(parsed.header.migrations).toBe(14);

    // Le corps de l'e-mail ne contient aucune donnée de cliente.
    expect(email.html + email.text).not.toContain('Aïcha');
    expect(prismaMock.backupRun.create).toHaveBeenCalledTimes(1);
    expect(prismaMock.backupRun.create.mock.calls[0]![0].data).toMatchObject({ trigger: 'CRON', status: 'OK', emailsSent: 2, counts: { Customer: 1 } });
    expect(prismaMock.emailNotification.createMany).not.toHaveBeenCalled(); // pas d'alerte quand tout va bien
  });

  it('un seul destinataire en échec : la sauvegarde reste « réussie » tant qu’au moins un e-mail est parti', async () => {
    const send = vi.fn().mockRejectedValueOnce(new EmailSendError('boum', true, 500, null, 'other')).mockResolvedValue({ id: 'em_2' });
    const outcome = await run('CRON', { transport: { send } });
    expect(outcome).toMatchObject({ status: 'OK', emailsSent: 1, recipients: 2 });
  });

  it('copie du développeur invalide ou identique à la vendeuse : ignorée ou dédoublonnée', () => {
    expect(recipientsFor('vendeuse@exemple.ci', 'pas-une-adresse')).toEqual(['vendeuse@exemple.ci']);
    expect(recipientsFor('Vendeuse@Exemple.ci', 'vendeuse@exemple.ci')).toEqual(['Vendeuse@Exemple.ci']);
    expect(recipientsFor(null, 'dev@exemple.ci')).toEqual(['dev@exemple.ci']);
  });
});

describe('runBackup — jamais de faux succès', () => {
  it('tous les envois échouent : EMAIL_FAILED (pas OK), et le passage est tout de même noté', async () => {
    const outcome = await run('MANUAL', { transport: { send: vi.fn().mockRejectedValue(new EmailSendError('refusé', false, 403, 'validation_error', 'domain_not_verified')) } });
    expect(outcome).toMatchObject({ status: 'EMAIL_FAILED', errorCode: 'EMAIL_ERROR', emailsSent: 0 });
    expect(prismaMock.backupRun.create.mock.calls[0]![0].data).toMatchObject({ status: 'EMAIL_FAILED', adminUserId: 'admin_1' });
  });

  it('Resend non configuré : EMAIL_FAILED / EMAIL_NOT_CONFIGURED, rien n’est envoyé', async () => {
    getEmailConfig.mockReturnValue(null);
    const transport = okTransport();
    expect(await run('MANUAL', { transport })).toMatchObject({ status: 'EMAIL_FAILED', errorCode: 'EMAIL_NOT_CONFIGURED' });
    expect(transport.send).not.toHaveBeenCalled();
  });

  it('clé de chiffrement absente : FAILED / NO_KEY, aucune lecture de la base ni envoi, la clé n’est jamais journalisée', async () => {
    env.BACKUP_ENCRYPTION_KEY = undefined;
    const transport = okTransport();
    const readPage = vi.fn();
    const outcome = await run('CRON', { transport, source: { readPage } });
    expect(outcome).toMatchObject({ status: 'FAILED', errorCode: 'NO_KEY' });
    expect(readPage).not.toHaveBeenCalled();
    expect(transport.send).not.toHaveBeenCalled();
    expect(JSON.stringify([logInfo.mock.calls, logError.mock.calls])).not.toContain(KEY);
  });

  it('temps dépassé : INCOMPLETE / TIMEOUT, RIEN n’est joint ni envoyé', async () => {
    const transport = okTransport();
    const outcome = await run('CRON', { transport, source: { readPage: async () => { throw new BackupTimeoutError('lent'); } } });
    expect(outcome).toMatchObject({ status: 'INCOMPLETE', errorCode: 'TIMEOUT', emailsSent: 0 });
    expect(transport.send).not.toHaveBeenCalled();
  });

  it('fichiers trop lourds pour un e-mail : INCOMPLETE / TOO_LARGE, rien n’est envoyé', async () => {
    toWorkbookXlsx.mockResolvedValue(Buffer.alloc(26 * 1024 * 1024));
    const transport = okTransport();
    expect(await run('CRON', { transport })).toMatchObject({ status: 'INCOMPLETE', errorCode: 'TOO_LARGE' });
    expect(transport.send).not.toHaveBeenCalled();
  });

  it('une panne imprévue ne fait pas lever le service et n’expose pas le message de l’erreur', async () => {
    const outcome = await run('CRON', { transport: okTransport(), source: { readPage: async () => { throw new Error('mot-de-passe-base-secret'); } } });
    expect(outcome).toMatchObject({ status: 'FAILED', errorCode: 'ERROR' });
    expect(JSON.stringify(prismaMock.backupRun.create.mock.calls)).not.toContain('mot-de-passe-base-secret');
  });
});

describe('alerte à la vendeuse après un passage automatique raté', () => {
  it('passage automatique en échec : une alerte est mise dans la boîte d’envoi, avec le motif dans la clé', async () => {
    env.BACKUP_ENCRYPTION_KEY = undefined;
    await run('CRON');
    const data = prismaMock.emailNotification.createMany.mock.calls[0]![0];
    expect(data.skipDuplicates).toBe(true);
    expect(data.data[0]).toMatchObject({ type: 'BACKUP_ALERT_SELLER', toEmail: 'vendeuse@exemple.ci' });
    expect(data.data[0].dedupeKey).toMatch(/^backup-alert:FAILED:/);
  });

  it('trop lourd → motif TOO_LARGE ; incomplet → INCOMPLETE ; lancé à la main → pas d’alerte (le résultat s’affiche à l’écran)', async () => {
    toWorkbookXlsx.mockResolvedValue(Buffer.alloc(26 * 1024 * 1024));
    await run('CRON');
    expect(prismaMock.emailNotification.createMany.mock.calls[0]![0].data[0].dedupeKey).toMatch(/^backup-alert:TOO_LARGE:/);
    prismaMock.emailNotification.createMany.mockClear();
    await run('CRON', { source: { readPage: async () => { throw new BackupTimeoutError('lent'); } } });
    expect(prismaMock.emailNotification.createMany.mock.calls[0]![0].data[0].dedupeKey).toMatch(/^backup-alert:INCOMPLETE:/);
    prismaMock.emailNotification.createMany.mockClear();
    env.BACKUP_ENCRYPTION_KEY = undefined;
    await run('MANUAL');
    expect(prismaMock.emailNotification.createMany).not.toHaveBeenCalled();
  });

  it('sans adresse de notification, aucune alerte n’est créée', async () => {
    prismaMock.storeSettings.findUnique.mockResolvedValue({ storeName: 'X', notificationEmail: null });
    expect(await enqueueBackupAlert('FAILED', 'run_1', { db: prismaMock as never })).toBe(false);
  });
});

describe('veille : aucune sauvegarde réussie depuis trop longtemps', () => {
  it('récente (moins de 9 jours) : rien à faire', async () => {
    prismaMock.backupRun.findFirst.mockResolvedValue({ finishedAt: new Date('2026-12-01T03:30:00Z') });
    expect(await checkBackupFreshness(NOW, { db: prismaMock as never })).toMatchObject({ state: 'fresh', alertCreated: false });
    expect(prismaMock.emailNotification.createMany).not.toHaveBeenCalled();
  });

  it('en retard : une alerte par semaine (clé identique dans la même semaine, donc pas de doublon)', async () => {
    prismaMock.backupRun.findFirst.mockResolvedValue({ finishedAt: new Date('2026-11-20T03:30:00Z') });
    const first = await checkBackupFreshness(NOW, { db: prismaMock as never });
    expect(first).toMatchObject({ state: 'stale', alertCreated: true });
    const key1 = prismaMock.emailNotification.createMany.mock.calls[0]![0].data[0].dedupeKey as string;
    await checkBackupFreshness(new Date(NOW.getTime() + 86_400_000), { db: prismaMock as never });
    const key2 = prismaMock.emailNotification.createMany.mock.calls[1]![0].data[0].dedupeKey as string;
    expect(key1).toMatch(/^backup-alert:STALE:\d+$/);
    expect(key2).toBe(key1);
  });

  it('jamais de sauvegarde : on compte depuis la création du premier compte admin ; sans référence, on ne dit rien', async () => {
    prismaMock.adminUser.findFirst.mockResolvedValue({ createdAt: new Date('2026-12-04T00:00:00Z') });
    expect(await checkBackupFreshness(NOW, { db: prismaMock as never })).toMatchObject({ state: 'fresh' });
    prismaMock.adminUser.findFirst.mockResolvedValue({ createdAt: new Date('2026-11-01T00:00:00Z') });
    expect(await checkBackupFreshness(NOW, { db: prismaMock as never })).toMatchObject({ state: 'stale' });
    prismaMock.adminUser.findFirst.mockResolvedValue(null);
    expect(await checkBackupFreshness(NOW, { db: prismaMock as never })).toMatchObject({ state: 'no-reference' });
  });

  it('l’historique est purgé après 400 jours', async () => {
    prismaMock.backupRun.deleteMany.mockResolvedValue({ count: 3 });
    expect(await purgeOldBackupRuns(NOW, { db: prismaMock as never })).toBe(3);
    const cutoff = prismaMock.backupRun.deleteMany.mock.calls[0]![0].where.finishedAt.lt as Date;
    expect(Math.round((NOW.getTime() - cutoff.getTime()) / 86_400_000)).toBe(400);
  });
});

describe('formatBytes', () => {
  it('écrit les tailles en français', () => {
    expect(formatBytes(512)).toBe('512 o');
    expect(formatBytes(412 * 1024)).toBe('412 Ko');
    expect(formatBytes(3.2 * 1024 * 1024)).toBe('3,2 Mo');
  });
});
