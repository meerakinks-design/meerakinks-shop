import { Prisma } from '@prisma/client';
import {
  FEEDBACK_ALERT_DEDUPE_KEY,
  FEEDBACK_MIN_RATINGS_TO_SHOW,
  FEEDBACK_PUBLIC_COMMENT_MIN_RATING,
  FEEDBACK_PUBLIC_COMMENTS_MAX,
  FEEDBACK_RETENTION,
  type FeedbackStatus,
} from '@/lib/constants/feedback';
import { STORE_SETTINGS_ID } from '@/lib/constants/store';
import { DEFAULT_DIAL_CODE, normalizePhone } from '@/lib/shop/phone';
import type { FeedbackInput } from '@/lib/validation/feedback.schema';
import { prisma } from '@/server/db';
import { HttpError } from '@/server/http';
import { logError, logInfo } from '@/server/logger';
import { revalidateTestimonials } from '@/server/services/catalog-cache';

type Db = Pick<typeof prisma, 'feedback' | 'order' | 'storeSettings' | 'emailNotification'>;

const DAY_MS = 86_400_000;
const notFound = () => new HttpError(404, 'NOT_FOUND', 'Retour introuvable.');

// ---------------------------------------------------------------------------
// Enregistrement (route publique)
// ---------------------------------------------------------------------------

export interface SubmitResult {
  /** Identifiant du retour créé ; null si la même clé avait déjà été enregistrée (double envoi). */
  id: string | null;
  duplicate: boolean;
}

/**
 * Enregistre un retour client. Ne lève que pour une panne de base. La référence de commande ne sert qu'à marquer « cliente vérifiée » :
 * si elle n'existe pas, le retour est enregistré tel quel, sans le dire (on ne confirme jamais l'existence d'une commande à un inconnu).
 * Le même `idempotencyKey` rejoué ne crée rien et ne renvoie pas d'alerte. L'alerte à la vendeuse est mise dans la boîte d'envoi : son
 * échec n'annule jamais le retour.
 */
export async function submitFeedback(input: FeedbackInput, deps: { db?: Db } = {}): Promise<SubmitResult> {
  const db = deps.db ?? prisma;

  let contactPhone: string | null = null;
  if (input.wantsReply && input.phone) {
    const phone = normalizePhone(input.dialCode ?? DEFAULT_DIAL_CODE, input.phone);
    contactPhone = phone.ok ? phone.e164 : null;
  }
  const order = input.orderReference ? await db.order.findUnique({ where: { reference: input.orderReference }, select: { id: true, customerId: true } }) : null;

  // Les coordonnées et le prénom ne sont gardés que si la cliente les a donnés POUR cet usage.
  const data: Prisma.FeedbackUncheckedCreateInput = {
    idempotencyKey: input.idempotencyKey,
    siteRating: input.siteRating,
    serviceRating: input.serviceRating ?? null,
    topics: input.topics,
    message: input.message ?? null,
    wantsReply: input.wantsReply,
    contactEmail: input.wantsReply ? (input.email ?? null) : null,
    contactPhone,
    publishConsent: input.publishConsent,
    firstName: input.publishConsent ? (input.firstName ?? null) : null,
    orderId: order?.id ?? null,
    customerId: order?.customerId ?? null,
  };

  let id: string;
  try {
    id = (await db.feedback.create({ data, select: { id: true } })).id;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return { id: null, duplicate: true };
    throw error;
  }

  logInfo('feedback.received', { site: input.siteRating, service: input.serviceRating ?? null, verified: order !== null, wantsReply: input.wantsReply });
  await enqueueFeedbackAlert(id, db);
  return { id, duplicate: false };
}

/** Met l'alerte à la vendeuse dans la boîte d'envoi. Ne lève jamais. */
export async function enqueueFeedbackAlert(feedbackId: string, db: Pick<Db, 'storeSettings' | 'emailNotification'> = prisma): Promise<boolean> {
  try {
    const settings = await db.storeSettings.findUnique({ where: { id: STORE_SETTINGS_ID }, select: { notificationEmail: true } });
    if (!settings?.notificationEmail) return false;
    const created = await db.emailNotification.createMany({
      data: [{ dedupeKey: FEEDBACK_ALERT_DEDUPE_KEY(feedbackId), type: 'FEEDBACK_ALERT_SELLER', toEmail: settings.notificationEmail }],
      skipDuplicates: true,
    });
    return created.count > 0;
  } catch (error) {
    logError('feedback.alert_enqueue_failed', {}, error);
    return false;
  }
}

// ---------------------------------------------------------------------------
// Affichage public (landing)
// ---------------------------------------------------------------------------

export interface PublicFeedbackComment {
  id: string;
  firstName: string;
  message: string;
  rating: number;
  verified: boolean;
  /** Date de réception, AAAA-MM-JJ (fuseau d'Abidjan = UTC). */
  date: string;
}

export interface PublicFeedbackSummary {
  count: number;
  /** Moyenne des notes du site, arrondie au dixième (ex. 4.6) ; null sous le seuil d'affichage. */
  average: number | null;
  /** Les étoiles et la moyenne ne sont montrées qu'à partir du seuil (FEEDBACK_MIN_RATINGS_TO_SHOW). */
  showStars: boolean;
  comments: PublicFeedbackComment[];
}

export const EMPTY_FEEDBACK_SUMMARY: PublicFeedbackSummary = { count: 0, average: null, showStars: false, comments: [] };

/**
 * Résumé montré sur la landing. La moyenne porte sur TOUTES les notes valides du site (pas seulement les bonnes) : choisir quelles notes
 * compter ferait une fausse moyenne. Les citations viennent uniquement des retours publiés par la vendeuse ET dont l'autrice a donné son accord.
 * Ne lève jamais : sans base, la landing s'affiche sans étoiles.
 */
export async function getPublicFeedbackSummary(deps: { db?: Pick<Db, 'feedback'> } = {}): Promise<PublicFeedbackSummary> {
  const db = deps.db ?? prisma;
  try {
    const [aggregate, quotes] = await Promise.all([
      db.feedback.aggregate({ _avg: { siteRating: true }, _count: { siteRating: true } }),
      db.feedback.findMany({
        where: { isPublished: true, publishConsent: true, siteRating: { gte: FEEDBACK_PUBLIC_COMMENT_MIN_RATING }, message: { not: null }, firstName: { not: null } },
        orderBy: { createdAt: 'desc' },
        take: FEEDBACK_PUBLIC_COMMENTS_MAX,
        select: { id: true, firstName: true, message: true, siteRating: true, orderId: true, createdAt: true },
      }),
    ]);
    const count = aggregate._count.siteRating;
    const showStars = count >= FEEDBACK_MIN_RATINGS_TO_SHOW;
    const average = aggregate._avg.siteRating;
    return {
      count,
      average: showStars && average !== null ? Math.round(average * 10) / 10 : null,
      showStars,
      comments: quotes.flatMap((quote) => (quote.firstName && quote.message ? [{ id: quote.id, firstName: quote.firstName, message: quote.message, rating: quote.siteRating, verified: quote.orderId !== null, date: quote.createdAt.toISOString().slice(0, 10) }] : [])),
    };
  } catch (error) {
    logError('feedback.summary_failed', {}, error);
    return EMPTY_FEEDBACK_SUMMARY;
  }
}

// ---------------------------------------------------------------------------
// Back-office
// ---------------------------------------------------------------------------

export const ADMIN_FEEDBACK_SELECT = {
  id: true,
  siteRating: true,
  serviceRating: true,
  topics: true,
  message: true,
  wantsReply: true,
  contactEmail: true,
  contactPhone: true,
  contactPurgedAt: true,
  publishConsent: true,
  firstName: true,
  isPublished: true,
  orderId: true,
  status: true,
  treatedAt: true,
  createdAt: true,
} satisfies Prisma.FeedbackSelect;

export type AdminFeedback = Prisma.FeedbackGetPayload<{ select: typeof ADMIN_FEEDBACK_SELECT }>;

export interface AdminFeedbackFilter {
  status?: FeedbackStatus | 'ALL';
  /** Seulement les notes basses (≤ 2 sur le site ou le service). */
  lowOnly?: boolean;
  page?: number;
}
export const ADMIN_FEEDBACK_PAGE_SIZE = 25;

export async function listFeedback(filter: AdminFeedbackFilter = {}) {
  const where: Prisma.FeedbackWhereInput = {
    ...(filter.status && filter.status !== 'ALL' ? { status: filter.status } : {}),
    ...(filter.lowOnly ? { OR: [{ siteRating: { lte: 2 } }, { serviceRating: { lte: 2 } }] } : {}),
  };
  const page = Math.max(1, filter.page ?? 1);
  const [items, total] = await Promise.all([
    prisma.feedback.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * ADMIN_FEEDBACK_PAGE_SIZE, take: ADMIN_FEEDBACK_PAGE_SIZE, select: ADMIN_FEEDBACK_SELECT }),
    prisma.feedback.count({ where }),
  ]);
  return { items, total, page, pageSize: ADMIN_FEEDBACK_PAGE_SIZE };
}

/** Nombre de retours encore « Nouveau » : la pastille du menu. Ne lève jamais (le menu ne doit pas casser une page). */
export async function countNewFeedback(): Promise<number> {
  try {
    return await prisma.feedback.count({ where: { status: 'NEW' } });
  } catch {
    return 0;
  }
}

/** Moyennes et répartition pour l'en-tête de l'écran. */
export async function feedbackStats() {
  const [aggregate, service, byRating] = await Promise.all([
    prisma.feedback.aggregate({ _avg: { siteRating: true }, _count: { siteRating: true } }),
    prisma.feedback.aggregate({ _avg: { serviceRating: true }, _count: { serviceRating: true } }),
    prisma.feedback.groupBy({ by: ['siteRating'], _count: { _all: true } }),
  ]);
  const distribution: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const row of byRating) distribution[row.siteRating] = row._count._all;
  const round = (value: number | null) => (value === null ? null : Math.round(value * 10) / 10);
  return {
    total: aggregate._count.siteRating,
    siteAverage: round(aggregate._avg.siteRating),
    serviceCount: service._count.serviceRating,
    serviceAverage: round(service._avg.serviceRating),
    distribution,
  };
}

export interface FeedbackUpdate {
  status?: FeedbackStatus;
  isPublished?: boolean;
}

/**
 * Change l'état d'un retour (lu / traité) ou son affichage public. Un retour ne peut être publié que si la cliente a donné son accord, qu'il
 * a un texte et un prénom : sans cela, 409. « Traité » date la fin des 90 jours après lesquels les coordonnées sont effacées.
 */
export async function updateFeedback(id: string, update: FeedbackUpdate, now: Date = new Date()): Promise<{ isPublished: boolean }> {
  const current = await prisma.feedback.findUnique({ where: { id }, select: { publishConsent: true, message: true, firstName: true, isPublished: true, status: true, treatedAt: true } });
  if (!current) throw notFound();

  const data: Prisma.FeedbackUpdateInput = {};
  if (update.isPublished !== undefined) {
    if (update.isPublished && !(current.publishConsent && current.message && current.firstName)) {
      throw new HttpError(409, 'CONFLICT', 'Ce retour ne peut pas être affiché : la cliente n’a pas donné son accord, ou il manque le texte ou le prénom.');
    }
    data.isPublished = update.isPublished;
  }
  if (update.status !== undefined) {
    data.status = update.status;
    data.treatedAt = update.status === 'TREATED' ? (current.treatedAt ?? now) : null;
  }
  if (Object.keys(data).length === 0) return { isPublished: current.isPublished };

  const saved = await prisma.feedback.update({ where: { id }, data, select: { isPublished: true } });
  if (update.isPublished !== undefined) revalidateTestimonials();
  return saved;
}

export async function deleteFeedback(id: string): Promise<void> {
  try {
    await prisma.feedback.delete({ where: { id } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') throw notFound();
    throw error;
  }
  revalidateTestimonials();
}

// ---------------------------------------------------------------------------
// Conservation et effacement
// ---------------------------------------------------------------------------

/**
 * Efface les coordonnées : 90 jours après « traité », 24 mois après réception pour ce qui n'a jamais été traité. Les notes et le texte restent
 * (sans coordonnées). Idempotent : une ligne déjà purgée n'est pas retouchée. Retourne le nombre de retours dont les coordonnées ont été effacées.
 */
export async function purgeFeedbackContacts(now: Date, deps: { db?: Pick<Db, 'feedback'> } = {}): Promise<number> {
  const db = deps.db ?? prisma;
  const afterTreated = new Date(now.getTime() - FEEDBACK_RETENTION.afterTreatedDays * DAY_MS);
  const maxAge = new Date(now);
  maxAge.setMonth(maxAge.getMonth() - FEEDBACK_RETENTION.maxMonths);
  const result = await db.feedback.updateMany({
    where: {
      contactPurgedAt: null,
      OR: [{ contactEmail: { not: null } }, { contactPhone: { not: null } }],
      AND: [{ OR: [{ treatedAt: { lt: afterTreated } }, { createdAt: { lt: maxAge } }] }],
    },
    data: { contactEmail: null, contactPhone: null, wantsReply: false, contactPurgedAt: now },
  });
  return result.count;
}

/**
 * Effacement d'une cliente (appelé dans la transaction d'`anonymizeCustomer`) : les retours rattachés à sa fiche perdent coordonnées, prénom
 * et texte, et ne sont plus affichés ; les notes restent dans les moyennes. Retourne le nombre de retours concernés.
 */
export async function anonymizeFeedbackOfCustomer(tx: Pick<Db, 'feedback'>, customerId: string, now: Date): Promise<number> {
  const result = await tx.feedback.updateMany({
    where: { customerId },
    data: { contactEmail: null, contactPhone: null, wantsReply: false, contactPurgedAt: now, firstName: null, message: null, publishConsent: false, isPublished: false, customerId: null, orderId: null },
  });
  return result.count;
}
