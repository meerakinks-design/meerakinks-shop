import { strFromU8, unzipSync } from 'fflate'; // dépendance de write-excel-file : sert ici à relire le .xlsx produit
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { analyticsExportFilename, buildAnalyticsCsv, buildAnalyticsSheets, buildDailySheet, buildEventsSheet, buildSummarySheet, buildVisitorsSheet, visitorRef, type AnalyticsExportInput, type ExportEvent, type ExportVisitor } from '@/lib/analytics/export';
import { toAnalyticsXlsx } from '@/lib/analytics/export-xlsx';
import { CSV_BOM } from '@/lib/orders-export';
import type { AnalyticsOverview } from '@/server/services/analytics-stats.service';

const NOW = new Date('2026-12-19T12:00:00Z');
const SINCE = new Date('2026-11-20T00:00:00Z');

const point = (day: string, value: number | null) => ({ day, value });

const overview: AnalyticsOverview = {
  days: 30,
  since: SINCE,
  visitors: 12,
  newVisitors: 9,
  returningVisitors: 3,
  visits: 15,
  pageViews: 80,
  avgVisitSeconds: 125,
  series: {
    visitors: [point('2026-12-18', 4), point('2026-12-19', 2)],
    visits: [point('2026-12-18', 5), point('2026-12-19', 3)],
    pageViews: [point('2026-12-18', 30), point('2026-12-19', 12)],
    avgVisitSeconds: [point('2026-12-18', 100.4), point('2026-12-19', null)],
  },
  sources: [{ label: 'Instagram', count: 6 }],
  countries: [{ label: 'Côte d’Ivoire', count: 10 }],
  cities: [{ label: 'Abidjan, Côte d’Ivoire', count: 8 }],
  devices: [{ label: 'mobile', count: 11 }],
  browsers: [{ label: 'Chrome', count: 7 }],
  topPages: [{ label: '/', count: 40 }],
  topClicks: [{ label: 'Panier (en-tête)', count: 5 }],
  funnel: [
    { key: 'product_view', label: 'Ont vu un produit', visitors: 10, fromPrevious: null },
    { key: 'add_to_cart', label: 'Ont ajouté au panier', visitors: 4, fromPrevious: 40 },
  ],
  recent: [],
};

const visitor = (id: string, extra: Partial<ExportVisitor> = {}): ExportVisitor => ({
  id,
  firstSeenAt: new Date('2026-12-18T10:30:00Z'),
  lastSeenAt: new Date('2026-12-18T10:45:00Z'),
  country: 'Côte d’Ivoire',
  region: 'Abidjan',
  city: 'Abidjan',
  source: 'direct',
  device: 'mobile',
  browser: 'Chrome',
  landingPath: '/',
  durationSeconds: 95,
  _count: { events: 7 },
  ...extra,
});

const event = (extra: Partial<ExportEvent> = {}): ExportEvent => ({ sessionId: 'cabcdefgh12345678', type: 'page_view', path: '/boutique', target: null, durationSeconds: null, occurredAt: new Date('2026-12-18T10:31:00Z'), ...extra });

const input = (extra: Partial<AnalyticsExportInput> = {}): AnalyticsExportInput => ({ overview, visitors: [visitor('cabcdefgh12345678')], events: [event()], visitorsTruncated: false, eventsTruncated: false, now: NOW, ...extra });

describe('feuilles du fichier', () => {
  it('quatre feuilles, dans l’ordre, chaque ligne a autant de cellules que d’en-têtes', () => {
    const sheets = buildAnalyticsSheets(input());
    expect(sheets.map((sheet) => sheet.name)).toEqual(['Résumé', 'Par jour', 'Visiteurs', 'Événements']);
    for (const sheet of sheets) {
      expect(sheet.widths).toHaveLength(sheet.table.headers.length);
      for (const row of sheet.table.rows) expect(row).toHaveLength(sheet.table.headers.length);
    }
  });

  it('résumé : indicateurs, classements et parcours d’achat', () => {
    const rows = buildSummarySheet(input()).table.rows;
    expect(rows).toContainEqual(['Visiteurs', 12, '9 nouveaux · 3 de retour']);
    expect(rows).toContainEqual(['Pages vues', 80, '']);
    expect(rows).toContainEqual(['Instagram', 6, '']);
    expect(rows).toContainEqual(['Boutons les plus touchés', null, null]);
    expect(rows).toContainEqual(['Ont ajouté au panier', 4, '40 % de l’étape précédente']);
    expect(rows).toContainEqual(['Durée moyenne d’une visite (secondes)', 125, '2 min 05 s']);
  });

  it('résumé : signale quand le fichier a été limité', () => {
    const rows = buildSummarySheet(input({ visitorsTruncated: true, eventsTruncated: true })).table.rows;
    expect(rows.filter((row) => row[0] === 'Attention')).toHaveLength(2);
    expect(buildSummarySheet(input()).table.rows.some((row) => row[0] === 'Attention')).toBe(false);
  });

  it('par jour : une ligne par jour, jour au format français, durée arrondie, jour vide laissé vide', () => {
    expect(buildDailySheet(overview).table.rows).toEqual([
      ['18/12/2026', 4, 5, 30, 100],
      ['19/12/2026', 2, 3, 12, null],
    ]);
  });

  it('visiteurs : référence courte, dates à l’heure d’Abidjan, provenance en clair', () => {
    const [row] = buildVisitorsSheet([visitor('cabcdefgh12345678')]).table.rows;
    expect(row?.[0]).toBe('12345678');
    expect(visitorRef('cabcdefgh12345678')).toBe('12345678');
    expect(row?.[1]).toEqual({ at: new Date('2026-12-18T10:30:00Z') });
    expect(row?.slice(3, 6)).toEqual(['Côte d’Ivoire', 'Abidjan', 'Abidjan']);
    expect(row?.slice(10)).toEqual([95, 7]);
  });

  it('événements : libellés en clair, bouton traduit, même référence que la feuille Visiteurs', () => {
    const rows = buildEventsSheet([event(), event({ type: 'click', path: '/', target: 'header_cart' }), event({ type: 'visit_start', path: '/', target: 'direct' })]).table.rows;
    expect(rows[0]?.[1]).toBe(visitorRef('cabcdefgh12345678'));
    expect(rows[0]?.[2]).toBe('Page vue');
    expect(rows[1]?.[2]).toBe('Bouton touché');
    expect(rows[1]?.[4]).toBe('Panier (en-tête)');
    expect(rows[2]?.[2]).toBe('Arrivée sur le site');
  });

  it('protège les tableurs : un texte qui commence par = + - @ est neutralisé, un nombre reste un nombre', () => {
    const [row] = buildVisitorsSheet([visitor('c1', { city: '=HYPERLINK("http://x")', browser: '+cmd', landingPath: '@x', durationSeconds: -3 })]).table.rows;
    expect(row?.[5]).toBe(`'=HYPERLINK("http://x")`);
    expect(row?.[8]).toBe("'+cmd");
    expect(row?.[9]).toBe("'@x");
    expect(row?.[10]).toBe(-3);
    const rows = buildEventsSheet([event({ path: '=1+1' })]).table.rows;
    expect(rows[0]?.[3]).toBe("'=1+1");
  });

  it('le fichier ne contient jamais d’adresse IP, de nom ni d’e-mail (aucune colonne de ce genre)', () => {
    const headers = buildAnalyticsSheets(input()).flatMap((sheet) => sheet.table.headers).join(' ').toLowerCase();
    for (const forbidden of ['ip', 'e-mail', 'email', 'téléphone', 'nom ', 'user-agent']) expect(` ${headers} `).not.toContain(` ${forbidden} `);
  });
});

describe('CSV', () => {
  it('UTF-8 avec BOM, séparateur « ; », fins de ligne CRLF, une ligne par visiteur', () => {
    const csv = buildAnalyticsCsv(input({ visitors: [visitor('c1aaaaaaaa'), visitor('c2bbbbbbbb')] }));
    expect(csv.startsWith(`${CSV_BOM}Visiteur;Première visite;`)).toBe(true);
    const lines = csv.split('\r\n');
    expect(lines).toHaveLength(4); // en-tête + 2 visiteurs + fin de ligne finale
    expect(lines[1]).toContain('18/12/2026 10:30');
    expect(lines[1]?.split(';')).toHaveLength(12);
  });
});

describe('nom du fichier', () => {
  it('analytics-30j-2026-12-19.xlsx', () => {
    expect(analyticsExportFilename('xlsx', 30, '2026-12-19')).toBe('analytics-30j-2026-12-19.xlsx');
    expect(analyticsExportFilename('csv', 7, '2026-12-19')).toBe('analytics-7j-2026-12-19.csv');
  });
});

describe('Excel (.xlsx)', () => {
  it('produit un vrai classeur à quatre feuilles nommées, en-têtes en gras', async () => {
    const buffer = await toAnalyticsXlsx(buildAnalyticsSheets(input()));
    expect(buffer.subarray(0, 2).toString('latin1')).toBe('PK');
    const files = unzipSync(new Uint8Array(buffer));
    const text = (name: string) => strFromU8(files[name] as Uint8Array);
    const workbook = text('xl/workbook.xml');
    for (const name of ['Résumé', 'Par jour', 'Visiteurs', 'Événements']) expect(workbook).toContain(name);
    expect(Object.keys(files).filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name))).toHaveLength(4);
    const strings = text('xl/sharedStrings.xml');
    expect(strings).toContain('Instagram');
    expect(strings).toContain('Panier (en-tête)'); // libellé d’un bouton, feuille « Résumé »
    expect(text('xl/styles.xml')).toContain('dd/mm/yyyy hh:mm');
  });
});

// ---------------------------------------------------------------- service

const m = vi.hoisted(() => ({
  sessions: vi.fn(),
  events: vi.fn(),
  recordAudit: vi.fn(async (_entry: unknown) => undefined),
  overview: vi.fn(),
}));
vi.mock('@/server/db', () => ({ prisma: { visitorSession: { findMany: m.sessions }, visitorEvent: { findMany: m.events } } }));
vi.mock('@/server/services/audit.service', () => ({ recordAudit: m.recordAudit }));
vi.mock('@/server/services/analytics-stats.service', () => ({ getAnalyticsOverview: m.overview }));

const { exportAnalytics } = await import('@/server/services/analytics-export.service');

beforeEach(() => {
  m.sessions.mockReset().mockResolvedValue([visitor('c1aaaaaaaa')]);
  m.events.mockReset().mockResolvedValue([event()]);
  m.overview.mockReset().mockResolvedValue(overview);
  m.recordAudit.mockClear();
});

describe('exportAnalytics', () => {
  it('Excel : fichier, nombre de visiteurs, une ligne de journal avec la période et les nombres', async () => {
    const file = await exportAnalytics({ days: 30, format: 'xlsx', adminUserId: 'admin1', now: NOW });
    expect(file.filename).toBe('analytics-30j-2026-12-19.xlsx');
    expect(file.rows).toBe(1);
    expect(file.body.subarray(0, 2).toString('latin1')).toBe('PK');
    expect(m.recordAudit).toHaveBeenCalledTimes(1);
    expect(m.recordAudit).toHaveBeenCalledWith({ action: 'ANALYTICS_EXPORTED', adminUserId: 'admin1', details: { days: 30, format: 'xlsx', visitors: 1, events: 1 } });
  });

  it('CSV : les actions ne sont pas lues en base', async () => {
    const file = await exportAnalytics({ days: 7, format: 'csv', adminUserId: 'admin1', now: NOW });
    expect(file.filename).toBe('analytics-7j-2026-12-19.csv');
    expect(file.body.toString('utf8').startsWith(CSV_BOM)).toBe(true);
    expect(m.events).not.toHaveBeenCalled();
    expect(m.recordAudit.mock.calls[0]?.[0]).toMatchObject({ details: { format: 'csv', events: 0 } });
  });

  it('limite : au-delà du plafond, les lignes en trop sont retirées et le fichier le dit', async () => {
    const { ANALYTICS_EXPORT_MAX_VISITORS } = await import('@/lib/constants/analytics-export');
    m.sessions.mockResolvedValue(Array.from({ length: ANALYTICS_EXPORT_MAX_VISITORS + 1 }, (_, index) => visitor(`c${index}`)));
    const file = await exportAnalytics({ days: 30, format: 'csv', adminUserId: 'admin1', now: NOW });
    expect(file.rows).toBe(ANALYTICS_EXPORT_MAX_VISITORS);
    expect(m.sessions.mock.calls[0]?.[0]).toMatchObject({ take: ANALYTICS_EXPORT_MAX_VISITORS + 1 });
  });

  it('si le journal échoue, aucun fichier ne sort', async () => {
    m.recordAudit.mockRejectedValueOnce(new Error('base indisponible'));
    await expect(exportAnalytics({ days: 30, format: 'csv', adminUserId: 'admin1', now: NOW })).rejects.toThrow('base indisponible');
  });

  it('lit la bonne période', async () => {
    await exportAnalytics({ days: 7, format: 'xlsx', adminUserId: 'admin1', now: NOW });
    expect(m.overview).toHaveBeenCalledWith(7, NOW, expect.anything());
    const where = m.sessions.mock.calls[0]?.[0]?.where as { lastSeenAt: { gte: Date } };
    expect(where.lastSeenAt.gte.getTime()).toBeLessThan(NOW.getTime());
    expect(NOW.getTime() - where.lastSeenAt.gte.getTime()).toBeLessThan(8 * 86_400_000);
  });
});

// ---------------------------------------------------------------- routes (câblage lu dans le code source)

const read = (file: string) => readFileSync(path.join(process.cwd(), file), 'utf8');

describe('câblage', () => {
  it('route d’export : propriétaire seulement, jamais en cache, pièce jointe, format validé', () => {
    const route = read('src/app/api/v1/admin/analytics/export/route.ts');
    expect(route).toContain('requireOwnerApi()');
    expect(route).toContain("'Cache-Control': 'private, no-store'");
    expect(route).toContain('attachment; filename=');
    expect(route).toContain('isAnalyticsExportFormat');
    expect(route).not.toContain('requireAdminApi');
  });

  it('route de l’interrupteur : même origine, propriétaire, corps strict', () => {
    const route = read('src/app/api/v1/admin/analytics/alerts/route.ts');
    expect(route).toContain('assertSameOrigin(request)');
    expect(route).toContain('requireOwnerApi()');
    expect(route).toContain('.strict()');
    expect(route).toContain('setVisitorAlertsEnabled(enabled, admin.id)');
  });

  it('page : l’interrupteur et l’export sont affichés dans la vue des statistiques', () => {
    const page = read('src/app/admin/(protege)/analytics/page.tsx');
    expect(page).toContain('<VisitorAlertsSwitch initialEnabled={alerts.enabled} recipient={alerts.recipient} />');
    expect(page).toContain('<AnalyticsExportButtons days={days} />');
    // ... et pas dans la vue « parcours d'un visiteur »
    const journey = page.slice(page.indexOf('if (visitorId)'), page.indexOf('const days = parsePeriod'));
    expect(journey).not.toContain('VisitorAlertsSwitch');
  });

  it('l’interrupteur est un vrai interrupteur accessible', () => {
    const source = read('src/components/admin/VisitorAlertsSwitch.tsx');
    expect(source).toContain('role="switch"');
    expect(source).toContain('aria-checked={enabled}');
    expect(source).toContain('aria-live="polite"');
  });

  it('les actions du journal existent', () => {
    const audit = read('src/lib/constants/audit.ts');
    expect(audit).toContain("'ANALYTICS_EXPORTED'");
    expect(audit).toContain("'VISITOR_ALERTS_TOGGLED'");
  });

  it('la migration ajoute la colonne allumée par défaut', () => {
    const sql = read('prisma/migrations/20261219000000_visitor_alerts_switch/migration.sql');
    expect(sql).toMatch(/ADD COLUMN "visitorAlertsEnabled" BOOLEAN NOT NULL DEFAULT true/);
    expect(read('prisma/schema.prisma')).toMatch(/visitorAlertsEnabled\s+Boolean\s+@default\(true\)/);
  });
});
