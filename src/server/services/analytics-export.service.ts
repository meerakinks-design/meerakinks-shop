import { periodStart, type PeriodDays } from '@/lib/analytics/aggregate';
import { analyticsExportFilename, buildAnalyticsCsv, buildAnalyticsSheets } from '@/lib/analytics/export';
import { toAnalyticsXlsx } from '@/lib/analytics/export-xlsx';
import { ANALYTICS_EXPORT_MAX_EVENTS, ANALYTICS_EXPORT_MAX_VISITORS, type AnalyticsExportFormat } from '@/lib/constants/analytics-export';
import { abidjanDateStamp } from '@/lib/orders-export';
import { prisma } from '@/server/db';
import { recordAudit } from '@/server/services/audit.service';
import { getAnalyticsOverview } from '@/server/services/analytics-stats.service';

// Export des données de l'onglet Analytics (propriétaire) : généré à la demande, jamais stocké, chaque export est inscrit au journal.
// Le fichier ne contient ni adresse IP ni nom ni e-mail : ces données n'existent pas dans l'analytique maison.

export type ExportDb = typeof prisma;

export interface AnalyticsExportFile {
  format: AnalyticsExportFormat;
  filename: string;
  body: Buffer;
  /** Nombre de visiteurs dans le fichier. */
  rows: number;
}

export async function exportAnalytics(input: { days: PeriodDays; format: AnalyticsExportFormat; adminUserId: string; now?: Date }, db: ExportDb = prisma): Promise<AnalyticsExportFile> {
  const now = input.now ?? new Date();
  const since = periodStart(now, input.days);

  // +1 : une ligne de plus que la limite suffit à savoir qu'il y en a davantage.
  const [overview, visitorRows, eventRows] = await Promise.all([
    getAnalyticsOverview(input.days, now, db),
    db.visitorSession.findMany({
      where: { lastSeenAt: { gte: since } },
      orderBy: { lastSeenAt: 'desc' },
      take: ANALYTICS_EXPORT_MAX_VISITORS + 1,
      select: { id: true, firstSeenAt: true, lastSeenAt: true, country: true, region: true, city: true, source: true, device: true, browser: true, landingPath: true, durationSeconds: true, _count: { select: { events: true } } },
    }),
    // Les actions ne sont lues que pour l'Excel : le CSV ne contient que les visiteurs.
    input.format === 'xlsx'
      ? db.visitorEvent.findMany({
          where: { occurredAt: { gte: since } },
          orderBy: { occurredAt: 'desc' },
          take: ANALYTICS_EXPORT_MAX_EVENTS + 1,
          select: { sessionId: true, type: true, path: true, target: true, durationSeconds: true, occurredAt: true },
        })
      : Promise.resolve([]),
  ]);

  const visitorsTruncated = visitorRows.length > ANALYTICS_EXPORT_MAX_VISITORS;
  const eventsTruncated = eventRows.length > ANALYTICS_EXPORT_MAX_EVENTS;
  const visitors = visitorsTruncated ? visitorRows.slice(0, ANALYTICS_EXPORT_MAX_VISITORS) : visitorRows;
  const events = eventsTruncated ? eventRows.slice(0, ANALYTICS_EXPORT_MAX_EVENTS) : eventRows;

  const content = { overview, visitors, events, visitorsTruncated, eventsTruncated, now };
  const body = input.format === 'xlsx' ? await toAnalyticsXlsx(buildAnalyticsSheets(content)) : Buffer.from(buildAnalyticsCsv(content), 'utf8');

  // Journal avant la livraison : si l'enregistrement échoue, aucun fichier ne sort.
  await recordAudit({ action: 'ANALYTICS_EXPORTED', adminUserId: input.adminUserId, details: { days: input.days, format: input.format, visitors: visitors.length, events: input.format === 'xlsx' ? events.length : 0 } });

  return { format: input.format, filename: analyticsExportFilename(input.format, input.days, abidjanDateStamp(now)), body, rows: visitors.length };
}
