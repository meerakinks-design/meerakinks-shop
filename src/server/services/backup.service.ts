import { FEEDBACK_STATUS_LABELS, FEEDBACK_TOPIC_LABELS } from '@/lib/constants/feedback';
import { randomUUID } from 'node:crypto';
import { Prisma, type PrismaClient } from '@prisma/client';
import { BackupKeyError, encryptBackup, parseBackupKey } from '@/lib/backup/crypto';
import { backupAlertDedupeKey, type BackupAlertKind } from '@/lib/backup/alert-key';
import { collectBackup, BackupTimeoutError, type BackupSource } from '@/lib/backup/dump';
import { BackupTooLargeError, type BackupRow } from '@/lib/backup/format';
import { modelFromDmmf, orderModels, type ModelMeta } from '@/lib/backup/model-meta';
import { buildWorkbookSheets, type WorkbookData } from '@/lib/backup/workbook';
import { toWorkbookXlsx } from '@/lib/backup/workbook-xlsx';
import {
  BACKUP_EMAIL_MAX_ATTACHMENTS_BYTES,
  BACKUP_EXCLUDED_MODELS,
  BACKUP_FILE_EXTENSION,
  BACKUP_MAX_RAW_BYTES,
  BACKUP_PAGE_SIZE,
  BACKUP_RUN_RETENTION_DAYS,
  BACKUP_STALE_AFTER_DAYS,
  BACKUP_TIME_BUDGET_MS,
  type BackupRunStatus,
  type BackupTrigger,
} from '@/lib/constants/backup';
import { ORDERS_EXPORT_MAX_ROWS } from '@/lib/constants/orders-export';
import { STORE_SETTINGS_ID } from '@/lib/constants/store';
import { getServerEnv } from '@/lib/env';
import { abidjanDateStamp, formatAbidjanDateTime } from '@/lib/orders-export';
import { prisma } from '@/server/db';
import { createResendTransport, EmailSendError, getEmailConfig, type EmailTransport } from '@/server/integrations/resend';
import { logError, logInfo } from '@/server/logger';
import { buildBackupEmail } from '@/server/services/email-templates';
import { EXPORT_SELECT } from '@/server/services/orders-export.service';

// Sauvegarde automatique (lot A). Une copie CHIFFRÉE et restaurable de toutes les tables + un Excel lisible, envoyés par Resend à la vendeuse
// (et, si BACKUP_EMAIL_COPY_TO est défini, au développeur). Déclenchée par /api/cron/backup (dimanche) ou par le bouton de la page Infrastructure.
//
// Garanties : jamais de faux succès (statut OK seulement si au moins un e-mail est réellement parti) ; jamais de fichier tronqué envoyé sans le dire
// (temps ou taille dépassés → statut INCOMPLETE, rien de joint, alerte) ; la clé et les données ne sont jamais écrites dans les journaux.
// Restauration : scripts/restore-backup.ts (docs/SAUVEGARDES-NEON.md §5).

const DAY_MS = 86_400_000;
/** Envoi d'un e-mail avec ses pièces jointes (jusqu'à 25 Mo) : plus long qu'un e-mail ordinaire. Deux destinataires au plus : 2 × 10 s. */
const SEND_TIMEOUT_MS = 10_000;

/** Tables sauvegardées, dans l'ordre de réinsertion, d'après le schéma Prisma (jamais une liste écrite à la main). */
export function getBackupModels(): ModelMeta[] {
  return orderModels(Prisma.dmmf.datamodel.models.map(modelFromDmmf), new Set(Object.keys(BACKUP_EXCLUDED_MODELS)));
}

export const allSchemaModels = (): ModelMeta[] => Prisma.dmmf.datamodel.models.map(modelFromDmmf);

const lowerFirst = (name: string): string => name.charAt(0).toLowerCase() + name.slice(1);

type Delegate = { findMany(args: { orderBy: object[]; skip: number; take: number }): Promise<BackupRow[]> };

export function prismaBackupSource(db: PrismaClient = prisma): BackupSource {
  return {
    async readPage(model, offset, take) {
      const delegate = (db as unknown as Record<string, Delegate | undefined>)[lowerFirst(model.name)];
      if (!delegate) throw new Error(`Aucun accès Prisma pour la table ${model.name}.`);
      return delegate.findMany({ orderBy: model.primaryKey.map((field) => ({ [field]: 'asc' })), skip: offset, take });
    },
  };
}

async function countMigrations(db: PrismaClient): Promise<number | null> {
  try {
    const rows = await db.$queryRaw<{ count: number }[]>`SELECT COUNT(*)::int AS count FROM "_prisma_migrations" WHERE finished_at IS NOT NULL`;
    return rows[0]?.count ?? 0;
  } catch {
    return null;
  }
}

/** Feuille « Retours clients » de l'Excel : notes, sujets, message, et coordonnées si la cliente a demandé une réponse (le fichier contient déjà celles des clientes). */
async function loadFeedbackForWorkbook(db: PrismaClient): Promise<WorkbookData['feedback']> {
  const rows = await db.feedback.findMany({
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true, siteRating: true, serviceRating: true, topics: true, message: true, orderId: true, status: true, isPublished: true, firstName: true, contactEmail: true, contactPhone: true },
  });
  return rows.map((row) => ({
    createdAt: row.createdAt,
    siteRating: row.siteRating,
    serviceRating: row.serviceRating,
    topics: row.topics.map((topic) => FEEDBACK_TOPIC_LABELS[topic]),
    message: row.message,
    verified: row.orderId !== null,
    status: FEEDBACK_STATUS_LABELS[row.status],
    published: row.isPublished,
    displayName: row.firstName,
    contact: [row.contactEmail, row.contactPhone].filter(Boolean).join(' · ') || null,
  }));
}

async function loadWorkbookData(db: PrismaClient, generatedAt: Date, feedbackLoader?: (db: PrismaClient) => Promise<WorkbookData['feedback']>): Promise<WorkbookData> {
  const [orders, customers, products, feedback] = await Promise.all([
    db.order.findMany({ orderBy: { createdAt: 'desc' }, take: ORDERS_EXPORT_MAX_ROWS + 1, select: EXPORT_SELECT }),
    db.customer.findMany({ orderBy: { createdAt: 'desc' }, select: { fullName: true, phone: true, email: true, anonymizedAt: true, createdAt: true, _count: { select: { orders: true } } } }),
    db.product.findMany({
      orderBy: [{ status: 'asc' }, { name: 'asc' }],
      select: { name: true, sku: true, status: true, price: true, salePrice: true, stock: true, category: { select: { name: true } }, variants: { orderBy: { position: 'asc' }, select: { label: true, stock: true, isActive: true } } },
    }),
    (feedbackLoader ?? loadFeedbackForWorkbook)(db),
  ]);
  const truncated = orders.length > ORDERS_EXPORT_MAX_ROWS;
  return {
    generatedAt,
    orders: truncated ? orders.slice(0, ORDERS_EXPORT_MAX_ROWS) : orders,
    ordersTruncated: truncated,
    customers: customers.map((customer) => ({ fullName: customer.fullName, phone: customer.phone, email: customer.email, anonymizedAt: customer.anonymizedAt, createdAt: customer.createdAt, orderCount: customer._count.orders })),
    products: products.map((product) => ({ name: product.name, sku: product.sku, status: product.status, categoryName: product.category?.name ?? null, price: product.price, salePrice: product.salePrice, stock: product.stock, variants: product.variants })),
    ...(feedback ? { feedback } : {}),
  };
}

/** Taille lisible : « 412 Ko », « 3,2 Mo ». */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} Mo`;
}

export interface BackupDeps {
  db?: PrismaClient;
  now?: () => Date;
  transport?: EmailTransport;
  /** Charge les retours clients pour la feuille Excel (par défaut : la table Feedback). */
  feedbackLoader?: (db: PrismaClient) => Promise<WorkbookData['feedback']>;
  source?: BackupSource;
  models?: ModelMeta[];
}

export interface BackupOutcome {
  id: string;
  status: BackupRunStatus;
  errorCode: string | null;
  bytes: number;
  emailsSent: number;
  recipients: number;
  counts: Record<string, number> | null;
}

const EMAIL_PATTERN = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

/** Destinataires : l'adresse de notification de la boutique, puis la copie du développeur si elle est bien formée (sinon ignorée, jamais bloquante). */
export function recipientsFor(notificationEmail: string | null | undefined, copyTo: string | undefined = getServerEnv().BACKUP_EMAIL_COPY_TO): string[] {
  const list = [notificationEmail, copyTo].map((value) => value?.trim()).filter((value): value is string => Boolean(value) && EMAIL_PATTERN.test(value as string));
  const seen = new Set<string>();
  return list.filter((value) => (seen.has(value.toLowerCase()) ? false : (seen.add(value.toLowerCase()), true)));
}

function summaryRows(counts: Record<string, number>): [string, string][] {
  const pick = (model: string, label: string): [string, string] | null => (model in counts ? [label, String(counts[model] ?? 0)] : null);
  return [pick('Order', 'Commandes'), pick('Customer', 'Clientes'), pick('Product', 'Soins'), pick('Payment', 'Paiements'), pick('Feedback', 'Retours clients')].filter((row): row is [string, string] => row !== null);
}

/**
 * Un passage complet. Ne lève JAMAIS : le résultat dit ce qui s'est passé, et une ligne BackupRun est toujours écrite à la fin.
 * Alerte (e-mail de la boîte d'envoi) en cas d'échec d'un passage automatique : voir enqueueBackupAlert.
 */
export async function runBackup(options: { trigger: BackupTrigger; adminUserId?: string | null }, deps: BackupDeps = {}): Promise<BackupOutcome> {
  const db = deps.db ?? prisma;
  const now = deps.now ?? (() => new Date());
  const startedAt = now();
  const id = randomUUID();
  let status: BackupRunStatus = 'FAILED';
  let errorCode: string | null = 'ERROR';
  let bytes = 0;
  let emailsSent = 0;
  let recipientCount = 0;
  let counts: Record<string, number> | null = null;

  try {
    const key = parseBackupKey(getServerEnv().BACKUP_ENCRYPTION_KEY);
    const models = deps.models ?? getBackupModels();
    const collected = await collectBackup(models, deps.source ?? prismaBackupSource(db), {
      pageSize: BACKUP_PAGE_SIZE,
      timeBudgetMs: BACKUP_TIME_BUDGET_MS,
      maxRawBytes: BACKUP_MAX_RAW_BYTES,
      header: { createdAt: startedAt.toISOString(), migrations: await countMigrations(db), excluded: Object.keys(BACKUP_EXCLUDED_MODELS) },
    });
    counts = collected.counts;
    const encrypted = encryptBackup(collected.gzipped, key);

    const workbook = await toWorkbookXlsx(buildWorkbookSheets(await loadWorkbookData(db, startedAt, deps.feedbackLoader)));
    const stamp = abidjanDateStamp(startedAt);
    const files = [
      { filename: `meera-kinks-sauvegarde-${stamp}.${BACKUP_FILE_EXTENSION}`, buffer: encrypted, description: 'Sauvegarde complète et chiffrée : sert à tout restaurer (avec la clé de chiffrement).' },
      { filename: `meera-kinks-donnees-${stamp}.xlsx`, buffer: workbook, description: 'Excel lisible : commandes, clientes, soins et stock, retours. Contient les coordonnées des clientes.' },
    ];
    bytes = encrypted.length;

    if (files.reduce((sum, file) => sum + file.buffer.length, 0) > BACKUP_EMAIL_MAX_ATTACHMENTS_BYTES) {
      status = 'INCOMPLETE';
      errorCode = 'TOO_LARGE';
    } else {
      const settings = await db.storeSettings.findUnique({ where: { id: STORE_SETTINGS_ID }, select: { storeName: true, notificationEmail: true } });
      const recipients = recipientsFor(settings?.notificationEmail);
      recipientCount = recipients.length;
      const config = getEmailConfig();
      if (!config || recipients.length === 0) {
        status = 'EMAIL_FAILED';
        errorCode = 'EMAIL_NOT_CONFIGURED';
      } else {
        const transport = deps.transport ?? createResendTransport(config.apiKey);
        const content = buildBackupEmail({
          storeName: settings?.storeName ?? 'Meëra Kinks',
          takenAt: formatAbidjanDateTime(startedAt),
          triggerLabel: options.trigger === 'CRON' ? 'automatique (chaque dimanche)' : 'lancée à la main',
          summary: summaryRows(counts),
          files: files.map((file) => ({ name: file.filename, sizeLabel: formatBytes(file.buffer.length), description: file.description })),
        });
        for (const [index, to] of recipients.entries()) {
          try {
            await transport.send(
              { ...content, from: config.from, to, idempotencyKey: `backup:${id}:${index}`, attachments: files.map((file) => ({ filename: file.filename, content: file.buffer.toString('base64') })) },
              { timeoutMs: SEND_TIMEOUT_MS },
            );
            emailsSent += 1;
          } catch (error) {
            logError('backup.email_failed', { recipientIndex: index, reason: error instanceof EmailSendError ? error.reason : 'other' });
          }
        }
        status = emailsSent > 0 ? 'OK' : 'EMAIL_FAILED';
        errorCode = emailsSent > 0 ? null : 'EMAIL_ERROR';
      }
    }
  } catch (error) {
    if (error instanceof BackupKeyError) errorCode = 'NO_KEY';
    else if (error instanceof BackupTimeoutError) {
      status = 'INCOMPLETE';
      errorCode = 'TIMEOUT';
    } else if (error instanceof BackupTooLargeError) {
      status = 'INCOMPLETE';
      errorCode = 'TOO_LARGE';
    } else errorCode = 'ERROR';
    // Jamais le message complet (il pourrait citer une table ou une valeur) : le code court suffit à la page, le journal garde le détail technique.
    logError('backup.failed', { trigger: options.trigger, errorCode }, error);
  }

  const finishedAt = now();
  try {
    await db.backupRun.create({
      data: { id, trigger: options.trigger, status, startedAt, finishedAt, bytes, errorCode, emailsSent, adminUserId: options.adminUserId ?? null, ...(counts ? { counts } : {}) },
      select: { id: true },
    });
  } catch (error) {
    logError('backup.run_record_failed', { id }, error);
  }
  logInfo('backup.done', { trigger: options.trigger, status, errorCode, bytes, emailsSent });

  // Un passage automatique raté prévient la vendeuse (par la boîte d'envoi, avec reprise). Le bouton manuel affiche le résultat à l'écran.
  if (options.trigger === 'CRON' && status !== 'OK') {
    const reason = errorCode === 'TOO_LARGE' ? 'TOO_LARGE' : status === 'INCOMPLETE' ? 'INCOMPLETE' : status === 'EMAIL_FAILED' ? null : 'FAILED';
    if (reason) await enqueueBackupAlert(reason, id, { db, now }).catch((error) => logError('backup.alert_enqueue_failed', {}, error));
  }
  return { id, status, errorCode, bytes, emailsSent, recipients: recipientCount, counts };
}

export async function enqueueBackupAlert(kind: BackupAlertKind, token: string, deps: { db?: PrismaClient; now?: () => Date } = {}): Promise<boolean> {
  const db = deps.db ?? prisma;
  const now = (deps.now ?? (() => new Date()))();
  const settings = await db.storeSettings.findUnique({ where: { id: STORE_SETTINGS_ID }, select: { notificationEmail: true } });
  if (!settings?.notificationEmail) return false;
  const result = await db.emailNotification.createMany({
    data: [{ type: 'BACKUP_ALERT_SELLER', toEmail: settings.notificationEmail, dedupeKey: backupAlertDedupeKey(kind, token), nextAttemptAt: now }],
    skipDuplicates: true,
  });
  return result.count === 1;
}

export interface BackupFreshness {
  state: 'fresh' | 'stale' | 'no-reference';
  ageDays: number | null;
  alertCreated: boolean;
}

/**
 * Veille (tâche quotidienne) : si aucune sauvegarde réussie depuis BACKUP_STALE_AFTER_DAYS jours, une alerte par semaine part à la vendeuse.
 * Sans sauvegarde réussie du tout, on compte depuis la création du premier compte admin (le jour où la boutique a vraiment démarré).
 */
export async function checkBackupFreshness(now: Date, deps: { db?: PrismaClient } = {}): Promise<BackupFreshness> {
  const db = deps.db ?? prisma;
  const lastOk = await db.backupRun.findFirst({ where: { status: 'OK' }, orderBy: { finishedAt: 'desc' }, select: { finishedAt: true } });
  const reference = lastOk?.finishedAt ?? (await db.adminUser.findFirst({ orderBy: { createdAt: 'asc' }, select: { createdAt: true } }))?.createdAt ?? null;
  if (!reference) return { state: 'no-reference', ageDays: null, alertCreated: false };
  const ageDays = (now.getTime() - reference.getTime()) / DAY_MS;
  if (ageDays <= BACKUP_STALE_AFTER_DAYS) return { state: 'fresh', ageDays, alertCreated: false };
  const week = Math.floor(now.getTime() / (7 * DAY_MS));
  const alertCreated = await enqueueBackupAlert('STALE', String(week), { db, now: () => now });
  return { state: 'stale', ageDays, alertCreated };
}

export async function purgeOldBackupRuns(now: Date, deps: { db?: PrismaClient } = {}): Promise<number> {
  const db = deps.db ?? prisma;
  const result = await db.backupRun.deleteMany({ where: { finishedAt: { lt: new Date(now.getTime() - BACKUP_RUN_RETENTION_DAYS * DAY_MS) } } });
  return result.count;
}

export interface BackupStatusView {
  configured: { key: boolean; email: boolean };
  last: { status: BackupRunStatus; trigger: BackupTrigger; finishedAt: Date; bytes: number; errorCode: string | null; emailsSent: number; counts: Record<string, number> | null } | null;
  lastOkAt: Date | null;
  stale: boolean;
}

/** État affiché sur la page Infrastructure. */
export async function getBackupStatus(now: Date = new Date(), deps: { db?: PrismaClient } = {}): Promise<BackupStatusView> {
  const db = deps.db ?? prisma;
  const [last, lastOk] = await Promise.all([
    db.backupRun.findFirst({ orderBy: { finishedAt: 'desc' }, select: { status: true, trigger: true, finishedAt: true, bytes: true, errorCode: true, emailsSent: true, counts: true } }),
    db.backupRun.findFirst({ where: { status: 'OK' }, orderBy: { finishedAt: 'desc' }, select: { finishedAt: true } }),
  ]);
  const env = getServerEnv();
  const reference = lastOk?.finishedAt ?? null;
  return {
    configured: { key: Boolean(env.BACKUP_ENCRYPTION_KEY), email: getEmailConfig() !== null },
    last: last ? { ...last, counts: (last.counts as Record<string, number> | null) ?? null } : null,
    lastOkAt: reference,
    stale: reference === null || now.getTime() - reference.getTime() > BACKUP_STALE_AFTER_DAYS * DAY_MS,
  };
}

