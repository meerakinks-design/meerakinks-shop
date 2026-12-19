import { parsePeriod } from '@/lib/analytics/aggregate';
import { ANALYTICS_EXPORT_CONTENT_TYPES, ANALYTICS_EXPORT_ROWS_HEADER, isAnalyticsExportFormat } from '@/lib/constants/analytics-export';
import { requireOwnerApi } from '@/server/auth/guards';
import { HttpError, withApi } from '@/server/http';
import { exportAnalytics } from '@/server/services/analytics-export.service';

export const dynamic = 'force-dynamic';

/**
 * Export des données de l'onglet Analytics en Excel ou CSV. Réservé au compte propriétaire ; généré à la demande, jamais stocké ni mis
 * en cache ; chaque export est inscrit au journal. Paramètres : `?jours=7|30|90&format=xlsx|csv`.
 */
export const GET = withApi(async (request) => {
  const admin = await requireOwnerApi();
  const params = new URL(request.url).searchParams;
  const format = params.get('format') ?? 'xlsx';
  if (!isAnalyticsExportFormat(format)) throw new HttpError(422, 'VALIDATION_ERROR', 'Format inconnu : choisissez Excel ou CSV.');

  const file = await exportAnalytics({ days: parsePeriod(params.get('jours') ?? undefined), format, adminUserId: admin.id });
  return new Response(new Uint8Array(file.body), {
    status: 200,
    headers: {
      'Content-Type': ANALYTICS_EXPORT_CONTENT_TYPES[file.format],
      'Content-Disposition': `attachment; filename="${file.filename}"`,
      'Cache-Control': 'private, no-store',
      [ANALYTICS_EXPORT_ROWS_HEADER]: String(file.rows),
    },
  });
});
