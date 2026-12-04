import type { Prisma } from '@prisma/client';
import { NEWSLETTER_TEXT } from '@/content/newsletter';
import { STORE_SETTINGS_ID } from '@/lib/constants/store';
import {
  CONFIRMATION_COOLDOWN_HOURS,
  NEWSLETTER_CONSENT_VERSION,
  PENDING_PURGE_DAYS,
  type NewsletterSourceValue,
  type NewsletterStatusValue,
} from '@/lib/constants/newsletter';
import { getServerEnv } from '@/lib/env';
import { neutralizeFormula, CSV_BOM, CSV_LINE_BREAK, CSV_SEPARATOR } from '@/lib/orders-export';
import { confirmationUrl } from '@/lib/shop/newsletter-links';
import type { SubscribersQuery } from '@/lib/validation/newsletter.schema';
import { generateSessionToken } from '@/server/auth/tokens';
import { prisma } from '@/server/db';
import { HttpError } from '@/server/http';
import { createResendTransport, EmailSendError, getEmailConfig, type EmailTransport } from '@/server/integrations/resend';
import { logError, logInfo } from '@/server/logger';
import { auditEntry } from '@/server/services/audit.service';
import { buildNewsletterConfirmEmail } from '@/server/services/email-templates';

// Abonnées à la newsletter. Principe : DOUBLE OPT-IN partout. Une adresse n'est « active » qu'après le clic de confirmation ; aucune adresse
// n'est jamais inscrite automatiquement (ni depuis le contact, ni depuis une commande : seulement si la personne a coché la case).
// Journaux : jamais d'adresse ni de jeton (même règle que contact.service.ts).

export const UNAVAILABLE_MESSAGE = NEWSLETTER_TEXT.footer.unavailable;

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
export const SUBSCRIBERS_PAGE_SIZE = 50;

/** Base des liens d'e-mail, sans barre finale ; null tant que NEXT_PUBLIC_SITE_URL n'est pas renseignée. */
export function getSiteUrl(): string | null {
  const site = getServerEnv().NEXT_PUBLIC_SITE_URL;
  return site ? site.replace(/\/+$/, '') : null;
}

export interface SubscribeOptions {
  source: NewsletterSourceValue;
  /**
   * true : un e-mail de confirmation part (pied de page, contact). false : aucun e-mail ici ; la commande ajoute le bouton de confirmation
   * à l'accusé de réception déjà prévu (aucun e-mail en plus).
   */
  sendConfirmation: boolean;
  now?: Date;
  transport?: EmailTransport;
}

export type SubscribeOutcome = 'created' | 'confirmation_sent' | 'throttled' | 'already_active' | 'pending';

async function storeNameOf(): Promise<string> {
  const settings = await prisma.storeSettings.findUnique({ where: { id: STORE_SETTINGS_ID }, select: { storeName: true } });
  return settings?.storeName ?? 'Meëra Kinks';
}

/**
 * Envoie l'e-mail de confirmation, au plus UN par adresse et par 24 h : la réservation est une mise à jour conditionnelle, donc deux demandes
 * simultanées n'envoient qu'un e-mail. En cas d'échec d'envoi, la réservation est rendue pour permettre une nouvelle tentative.
 */
async function sendConfirmation(subscriber: { id: string; email: string; token: string; lastConfirmationSentAt: Date | null }, now: Date, transport?: EmailTransport): Promise<boolean> {
  const config = getEmailConfig();
  const site = getSiteUrl();
  if (!config || !site) {
    logError('newsletter.not_configured', { emailConfigured: Boolean(config), siteUrlConfigured: Boolean(site) });
    throw new HttpError(503, 'SERVICE_UNAVAILABLE', UNAVAILABLE_MESSAGE);
  }
  const cutoff = new Date(now.getTime() - CONFIRMATION_COOLDOWN_HOURS * HOUR_MS);
  const claim = await prisma.newsletterSubscriber.updateMany({
    where: { id: subscriber.id, OR: [{ lastConfirmationSentAt: null }, { lastConfirmationSentAt: { lt: cutoff } }] },
    data: { lastConfirmationSentAt: now },
  });
  if (claim.count !== 1) return false; // déjà envoyé il y a moins de 24 h : on ne renvoie rien

  const storeName = await storeNameOf();
  const email = buildNewsletterConfirmEmail({ storeName, confirmUrl: confirmationUrl(site, subscriber.token) });
  try {
    await (transport ?? createResendTransport(config.apiKey)).send({
      ...email,
      from: config.from,
      to: subscriber.email,
      idempotencyKey: `newsletter-confirm:${subscriber.id}:${now.getTime()}`,
    });
    logInfo('newsletter.confirmation_sent');
    return true;
  } catch (error) {
    await prisma.newsletterSubscriber.updateMany({ where: { id: subscriber.id, lastConfirmationSentAt: now }, data: { lastConfirmationSentAt: subscriber.lastConfirmationSentAt } });
    logError('newsletter.confirmation_failed', { status: error instanceof EmailSendError ? error.status : null });
    throw new HttpError(503, 'SERVICE_UNAVAILABLE', UNAVAILABLE_MESSAGE, { retryable: true });
  }
}

/**
 * Demande d'inscription (pied de page, case du formulaire de contact, case de la commande). L'adresse reste « en attente » jusqu'au clic de
 * confirmation. Le RÉSULTAT ne dépend pas de l'existence de l'adresse côté réponse publique : l'appelant renvoie toujours le même message.
 */
export async function requestSubscription(email: string, options: SubscribeOptions): Promise<SubscribeOutcome> {
  const now = options.now ?? new Date();
  const address = email.trim().toLowerCase();
  const existing = await prisma.newsletterSubscriber.findUnique({
    where: { email: address },
    select: { id: true, email: true, status: true, token: true, lastConfirmationSentAt: true },
  });

  if (existing?.status === 'ACTIVE') return 'already_active';

  if (existing?.status === 'PENDING') {
    if (!options.sendConfirmation) return 'pending';
    return (await sendConfirmation(existing, now, options.transport)) ? 'confirmation_sent' : 'throttled';
  }

  // Nouvelle adresse, ou ré-inscription d'une adresse désinscrite : nouveau consentement, NOUVEAU jeton (l'ancien lien ne marche plus).
  const token = generateSessionToken();
  const fresh = { status: 'PENDING' as const, source: options.source, consentTextVersion: NEWSLETTER_CONSENT_VERSION, consentAt: now, confirmedAt: null, unsubscribedAt: null, token };
  let subscriber: { id: string; email: string; token: string; lastConfirmationSentAt: Date | null };
  if (existing) {
    subscriber = await prisma.newsletterSubscriber.update({ where: { id: existing.id }, data: fresh, select: { id: true, email: true, token: true, lastConfirmationSentAt: true } });
  } else {
    try {
      subscriber = await prisma.newsletterSubscriber.create({ data: { email: address, ...fresh }, select: { id: true, email: true, token: true, lastConfirmationSentAt: true } });
    } catch (error) {
      // Deux demandes simultanées pour la même adresse : la seconde tombe sur l'unicité. Rien à faire, la première s'en occupe.
      if ((error as { code?: string }).code === 'P2002') return 'pending';
      throw error;
    }
  }

  if (!options.sendConfirmation) return 'created';
  return (await sendConfirmation(subscriber, now, options.transport)) ? 'created' : 'throttled';
}

/**
 * Inscription demandée par un AUTRE formulaire (contact, commande) : ne lève JAMAIS. Le message de contact ou la commande est déjà
 * enregistré ; un souci d'inscription (e-mail non configuré, adresse refusée) ne doit rien casser. Résultat journalisé sans adresse.
 */
export async function requestSubscriptionQuietly(email: string, options: SubscribeOptions): Promise<SubscribeOutcome | null> {
  try {
    return await requestSubscription(email, options);
  } catch (error) {
    logError('newsletter.optin_failed', { source: options.source }, error);
    return null;
  }
}

export type ConfirmOutcome = 'confirmed' | 'already' | 'invalid';

/** Clic sur « Confirmer mon inscription ». Une adresse désinscrite n'est JAMAIS réactivée par un ancien lien. */
export async function confirmSubscription(token: string, now: Date = new Date()): Promise<ConfirmOutcome> {
  const subscriber = await prisma.newsletterSubscriber.findUnique({ where: { token }, select: { id: true, status: true } });
  if (!subscriber || subscriber.status === 'UNSUBSCRIBED') return 'invalid';
  if (subscriber.status === 'ACTIVE') return 'already';
  const result = await prisma.newsletterSubscriber.updateMany({ where: { id: subscriber.id, status: 'PENDING' }, data: { status: 'ACTIVE', confirmedAt: now } });
  if (result.count === 1) logInfo('newsletter.confirmed', { source: 'link' });
  return 'confirmed';
}

export type UnsubscribeOutcome = 'unsubscribed' | 'already' | 'invalid';

/** Désinscription immédiate (page ou clic dans Gmail). Les envois pas encore partis de cette personne sont ignorés. */
export async function unsubscribe(token: string, now: Date = new Date()): Promise<UnsubscribeOutcome> {
  const subscriber = await prisma.newsletterSubscriber.findUnique({ where: { token }, select: { id: true, status: true } });
  if (!subscriber) return 'invalid';
  if (subscriber.status === 'UNSUBSCRIBED') return 'already';
  await prisma.$transaction(async (tx) => {
    await tx.newsletterSubscriber.update({ where: { id: subscriber.id }, data: { status: 'UNSUBSCRIBED', unsubscribedAt: now }, select: { id: true } });
    await tx.newsletterDelivery.updateMany({ where: { subscriberId: subscriber.id, status: 'PENDING' }, data: { status: 'SKIPPED' } });
  });
  logInfo('newsletter.unsubscribed');
  return 'unsubscribed';
}

export type TokenState = 'PENDING' | 'ACTIVE' | 'UNSUBSCRIBED' | 'INVALID';

/** État d'un jeton, SANS rien modifier : les pages de confirmation et de désinscription s'en servent pour afficher le bon message. */
export async function inspectToken(token: string): Promise<TokenState> {
  const subscriber = await prisma.newsletterSubscriber.findUnique({ where: { token }, select: { status: true } });
  return subscriber ? subscriber.status : 'INVALID';
}

/** Jeton à glisser dans l'accusé de réception d'une commande : seulement pour une inscription demandée À LA COMMANDE et encore en attente. */
export async function findOrderConfirmationToken(email: string | null | undefined): Promise<string | null> {
  if (!email) return null;
  const subscriber = await prisma.newsletterSubscriber.findUnique({ where: { email: email.trim().toLowerCase() }, select: { status: true, source: true, token: true } });
  return subscriber && subscriber.status === 'PENDING' && subscriber.source === 'ORDER' ? subscriber.token : null;
}

/**
 * Effacement d'une adresse (client anonymisé, droit à l'oubli) dans la transaction de l'appelant. Les envois partent avec elle (cascade).
 * Sans adresse : rien à faire.
 */
export async function deleteSubscriptionByEmail(tx: Pick<Prisma.TransactionClient, 'newsletterSubscriber'>, email: string | null | undefined): Promise<number> {
  if (!email) return 0;
  const result = await tx.newsletterSubscriber.deleteMany({ where: { email: email.trim().toLowerCase() } });
  return result.count;
}

/** Tâche de rétention : une inscription jamais confirmée est supprimée au bout de PENDING_PURGE_DAYS. */
export async function purgePendingSubscribers(now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - PENDING_PURGE_DAYS * DAY_MS);
  const result = await prisma.newsletterSubscriber.deleteMany({ where: { status: 'PENDING', createdAt: { lt: cutoff } } });
  if (result.count > 0) logInfo('newsletter.pending_purged', { count: result.count });
  return result.count;
}

// ---------------------------------------------------------------------------
// Back-office
// ---------------------------------------------------------------------------

export interface SubscriberRow {
  id: string;
  email: string;
  status: NewsletterStatusValue;
  source: NewsletterSourceValue;
  consentAt: string;
  consentTextVersion: string;
  confirmedAt: string | null;
  unsubscribedAt: string | null;
}

export interface SubscribersPage {
  items: SubscriberRow[];
  total: number;
  page: number;
  pageSize: number;
  counts: Record<NewsletterStatusValue, number>;
}

const SUBSCRIBER_SELECT = { id: true, email: true, status: true, source: true, consentAt: true, consentTextVersion: true, confirmedAt: true, unsubscribedAt: true } satisfies Prisma.NewsletterSubscriberSelect;
type SubscriberRecord = Prisma.NewsletterSubscriberGetPayload<{ select: typeof SUBSCRIBER_SELECT }>;

const toRow = (row: SubscriberRecord): SubscriberRow => ({
  id: row.id,
  email: row.email,
  status: row.status,
  source: row.source,
  consentAt: row.consentAt.toISOString(),
  consentTextVersion: row.consentTextVersion,
  confirmedAt: row.confirmedAt ? row.confirmedAt.toISOString() : null,
  unsubscribedAt: row.unsubscribedAt ? row.unsubscribedAt.toISOString() : null,
});

export async function countSubscribers(): Promise<Record<NewsletterStatusValue, number>> {
  const [pending, active, unsubscribed] = await Promise.all([
    prisma.newsletterSubscriber.count({ where: { status: 'PENDING' } }),
    prisma.newsletterSubscriber.count({ where: { status: 'ACTIVE' } }),
    prisma.newsletterSubscriber.count({ where: { status: 'UNSUBSCRIBED' } }),
  ]);
  return { PENDING: pending, ACTIVE: active, UNSUBSCRIBED: unsubscribed };
}

export async function listSubscribers(query: SubscribersQuery): Promise<SubscribersPage> {
  const where: Prisma.NewsletterSubscriberWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.search ? { email: { contains: query.search.toLowerCase() } } : {}),
  };
  const [rows, total, counts] = await Promise.all([
    prisma.newsletterSubscriber.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (query.page - 1) * SUBSCRIBERS_PAGE_SIZE, take: SUBSCRIBERS_PAGE_SIZE, select: SUBSCRIBER_SELECT }),
    prisma.newsletterSubscriber.count({ where }),
    countSubscribers(),
  ]);
  return { items: rows.map(toRow), total, page: query.page, pageSize: SUBSCRIBERS_PAGE_SIZE, counts };
}

const csvCell = (value: string): string => {
  const safe = neutralizeFormula(value);
  return /[;"\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export const SUBSCRIBERS_CSV_HEADERS = ['E-mail', 'Statut', 'Source', 'Consentement', 'Version du texte', 'Confirmation', 'Désinscription'] as const;

/** Export CSV pour Excel en français (UTF-8 avec BOM, « ; », CRLF) ; une cellule qui ressemble à une formule est neutralisée. Journalisé. */
export async function exportSubscribersCsv(adminId: string | null): Promise<{ csv: string; count: number }> {
  const rows = await prisma.newsletterSubscriber.findMany({ orderBy: { createdAt: 'asc' }, take: 50_000, select: SUBSCRIBER_SELECT });
  const day = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : '');
  const lines = [
    [...SUBSCRIBERS_CSV_HEADERS],
    ...rows.map((row) => [row.email, NEWSLETTER_STATUS_LABEL[row.status], NEWSLETTER_SOURCE_LABEL[row.source], day(row.consentAt), row.consentTextVersion, day(row.confirmedAt), day(row.unsubscribedAt)]),
  ].map((line) => line.map(csvCell).join(CSV_SEPARATOR));
  await auditEntry({ action: 'SUBSCRIBERS_EXPORTED', adminUserId: adminId, details: { count: rows.length } });
  return { csv: `${CSV_BOM}${lines.join(CSV_LINE_BREAK)}${CSV_LINE_BREAK}`, count: rows.length };
}

const NEWSLETTER_STATUS_LABEL: Record<NewsletterStatusValue, string> = { PENDING: 'En attente', ACTIVE: 'Active', UNSUBSCRIBED: 'Désinscrite' };
const NEWSLETTER_SOURCE_LABEL: Record<NewsletterSourceValue, string> = { FOOTER: 'Pied de page', CONTACT: 'Contact', ORDER: 'Commande' };

/** Suppression définitive (droit à l'oubli) : l'adresse et ses envois disparaissent. Le journal garde l'identifiant, jamais l'adresse. */
export async function deleteSubscriber(id: string, adminId: string | null): Promise<{ id: string }> {
  const found = await prisma.newsletterSubscriber.findUnique({ where: { id }, select: { id: true } });
  if (!found) throw new HttpError(404, 'NOT_FOUND', 'Abonnée introuvable.');
  await prisma.$transaction(async (tx) => {
    await tx.newsletterSubscriber.delete({ where: { id }, select: { id: true } });
    await auditEntry({ action: 'SUBSCRIBER_DELETED', adminUserId: adminId, details: { subscriberId: id } }, tx);
  });
  return { id };
}
