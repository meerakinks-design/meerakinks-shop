// Export des données de l'onglet Analytics (propriétaire). Une seule source pour le chemin, les formats et les limites.

export const ANALYTICS_EXPORT_API_PATH = '/api/v1/admin/analytics/export';
export const ANALYTICS_ALERTS_API_PATH = '/api/v1/admin/analytics/alerts';

export const ANALYTICS_EXPORT_FORMATS = ['xlsx', 'csv'] as const;
export type AnalyticsExportFormat = (typeof ANALYTICS_EXPORT_FORMATS)[number];

export const ANALYTICS_EXPORT_FORMAT_LABELS: Record<AnalyticsExportFormat, string> = {
  xlsx: 'Excel (.xlsx)',
  csv: 'CSV (visiteurs)',
};

export const ANALYTICS_EXPORT_CONTENT_TYPES: Record<AnalyticsExportFormat, string> = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv; charset=utf-8',
};

/** En-tête de réponse : nombre de visiteurs dans le fichier. */
export const ANALYTICS_EXPORT_ROWS_HEADER = 'X-Rows';

/** Limites d'un fichier : au-delà, les plus récentes lignes sont gardées et le fichier le dit dans l'onglet « Résumé ». */
export const ANALYTICS_EXPORT_MAX_VISITORS = 20_000;
export const ANALYTICS_EXPORT_MAX_EVENTS = 50_000;

export function isAnalyticsExportFormat(value: unknown): value is AnalyticsExportFormat {
  return typeof value === 'string' && (ANALYTICS_EXPORT_FORMATS as readonly string[]).includes(value);
}
