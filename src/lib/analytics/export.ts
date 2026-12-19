import { formatAbidjanDateTime, formatGeo, formatDuration, sourceLabel } from '@/lib/analytics/classify';
import { EVENT_LABELS, TARGET_LABELS, isTrackTarget, type StoredEventType } from '@/lib/analytics/events';
import { neutralizeFormula, toCsv, type ExportCell, type ExportTable } from '@/lib/orders-export';
import type { AnalyticsOverview } from '@/server/services/analytics-stats.service';

// Construction du fichier d'export de l'onglet Analytics. Fonctions pures : le même contenu sert au CSV (feuille « Visiteurs »)
// et à l'Excel (4 feuilles). Aucune adresse IP ni user-agent brut n'existe en base : le fichier n'en contient donc jamais.

export interface ExportSheet {
  name: string;
  table: ExportTable;
  /** Largeurs de colonnes (en caractères) pour Excel. */
  widths: number[];
}

export interface ExportVisitor {
  id: string;
  firstSeenAt: Date;
  lastSeenAt: Date;
  country: string | null;
  region: string | null;
  city: string | null;
  source: string | null;
  device: string | null;
  browser: string | null;
  landingPath: string | null;
  durationSeconds: number;
  _count: { events: number };
}

export interface ExportEvent {
  sessionId: string;
  type: string;
  path: string | null;
  target: string | null;
  durationSeconds: number | null;
  occurredAt: Date;
}

export interface AnalyticsExportInput {
  overview: AnalyticsOverview;
  visitors: readonly ExportVisitor[];
  events: readonly ExportEvent[];
  /** Vrai si la base contenait plus de lignes que le fichier n'en accepte. */
  visitorsTruncated: boolean;
  eventsTruncated: boolean;
  now: Date;
}

const text = (value: string | null | undefined): string => neutralizeFormula((value ?? '').trim());
const at = (date: Date): ExportCell => ({ at: date });

/** Référence courte et stable d'un visiteur : permet de relier les feuilles entre elles sans rien révéler. */
export const visitorRef = (id: string): string => id.slice(-8);

const dayLabel = (day: string): string => {
  const [year, month, date] = day.split('-');
  return year && month && date ? `${date}/${month}/${year}` : day;
};

export function buildSummarySheet(input: AnalyticsExportInput): ExportSheet {
  const { overview } = input;
  const rows: ExportCell[][] = [];
  const add = (indicator: string, value: ExportCell = null, detail: string = '') => rows.push([text(indicator), value, text(detail)]);
  const section = (title: string) => {
    rows.push([null, null, null]);
    rows.push([text(title), null, null]);
  };
  const ranking = (title: string, items: readonly { label: string; count: number }[]) => {
    section(title);
    if (items.length === 0) add('Aucune donnée sur la période');
    for (const item of items) add(item.label, item.count);
  };

  add('Période', overview.days, `du ${formatAbidjanDateTime(overview.since).slice(0, 10)} au ${formatAbidjanDateTime(input.now).slice(0, 10)} (heure d’Abidjan)`);
  add('Fichier généré le', null, formatAbidjanDateTime(input.now));
  add('Visiteurs', overview.visitors, `${overview.newVisitors} nouveaux · ${overview.returningVisitors} de retour`);
  add('Visites', overview.visits);
  add('Pages vues', overview.pageViews);
  add('Durée moyenne d’une visite (secondes)', overview.avgVisitSeconds === null ? null : Math.round(overview.avgVisitSeconds), overview.avgVisitSeconds === null ? '' : formatDuration(overview.avgVisitSeconds));
  if (input.visitorsTruncated) add('Attention', null, `Fichier limité aux ${input.visitors.length.toLocaleString('fr-FR')} visiteurs les plus récents`);
  if (input.eventsTruncated) add('Attention', null, `Feuille « Événements » limitée aux ${input.events.length.toLocaleString('fr-FR')} actions les plus récentes`);

  ranking('Provenance', overview.sources);
  ranking('Pays', overview.countries);
  ranking('Villes', overview.cities);
  ranking('Appareils', overview.devices);
  ranking('Navigateurs', overview.browsers);
  ranking('Pages les plus vues', overview.topPages);
  ranking('Boutons les plus touchés', overview.topClicks);

  section('Parcours d’achat (visiteurs distincts)');
  for (const step of overview.funnel) add(step.label, step.visitors, step.fromPrevious === null ? '' : `${step.fromPrevious} % de l’étape précédente`);

  return { name: 'Résumé', table: { headers: ['Indicateur', 'Valeur', 'Détail'], rows }, widths: [44, 14, 60] };
}

export function buildDailySheet(overview: AnalyticsOverview): ExportSheet {
  const { visitors, visits, pageViews, avgVisitSeconds } = overview.series;
  const rows: ExportCell[][] = visitors.map((point, index) => [
    dayLabel(point.day),
    point.value,
    visits[index]?.value ?? null,
    pageViews[index]?.value ?? null,
    avgVisitSeconds[index]?.value === null || avgVisitSeconds[index]?.value === undefined ? null : Math.round(avgVisitSeconds[index]!.value!),
  ]);
  return { name: 'Par jour', table: { headers: ['Jour', 'Visiteurs', 'Visites', 'Pages vues', 'Durée moyenne d’une visite (s)'], rows }, widths: [14, 12, 12, 12, 30] };
}

export function buildVisitorsSheet(visitors: readonly ExportVisitor[]): ExportSheet {
  const rows: ExportCell[][] = visitors.map((visitor) => [
    visitorRef(visitor.id),
    at(visitor.firstSeenAt),
    at(visitor.lastSeenAt),
    text(visitor.country),
    text(visitor.region),
    text(visitor.city),
    text(sourceLabel(visitor.source)),
    text(visitor.device ?? 'inconnu'),
    text(visitor.browser ?? 'inconnu'),
    text(visitor.landingPath),
    visitor.durationSeconds,
    visitor._count.events,
  ]);
  return {
    name: 'Visiteurs',
    table: {
      headers: ['Visiteur', 'Première visite', 'Dernière activité', 'Pays', 'Région', 'Ville', 'Provenance', 'Appareil', 'Navigateur', 'Page d’arrivée', 'Durée (s)', 'Actions'],
      rows,
    },
    widths: [12, 18, 18, 10, 18, 18, 22, 12, 14, 28, 10, 10],
  };
}

export function buildEventsSheet(events: readonly ExportEvent[]): ExportSheet {
  const rows: ExportCell[][] = events.map((event) => {
    const type = event.type as StoredEventType;
    const detail = event.type === 'click' ? (isTrackTarget(event.target) ? TARGET_LABELS[event.target] : (event.target ?? '')) : event.type === 'visit_start' ? sourceLabel(event.target) : '';
    return [at(event.occurredAt), visitorRef(event.sessionId), text(EVENT_LABELS[type] ?? event.type), text(event.path), text(detail), event.durationSeconds];
  });
  return { name: 'Événements', table: { headers: ['Date et heure', 'Visiteur', 'Action', 'Page', 'Détail', 'Durée (s)'], rows }, widths: [18, 12, 24, 30, 28, 10] };
}

/** Les quatre feuilles de l'Excel, dans l'ordre d'affichage. */
export function buildAnalyticsSheets(input: AnalyticsExportInput): ExportSheet[] {
  return [buildSummarySheet(input), buildDailySheet(input.overview), buildVisitorsSheet(input.visitors), buildEventsSheet(input.events)];
}

/** CSV : la feuille « Visiteurs » (la plus utile à plat). UTF-8 avec BOM, séparateur « ; », fins de ligne CRLF, comme l'export des commandes. */
export function buildAnalyticsCsv(input: AnalyticsExportInput): string {
  return toCsv(buildVisitorsSheet(input.visitors).table);
}

export function analyticsExportFilename(format: 'xlsx' | 'csv', days: number, dateStamp: string): string {
  return `analytics-${days}j-${dateStamp}.${format}`;
}
