import { describe, expect, it } from 'vitest';
import { buildSummarySheet, buildWorkbookSheets, type WorkbookData } from '@/lib/backup/workbook';
import type { ExportOrder } from '@/lib/orders-export';

// Seules les feuilles « Résumé », « Clientes », « Soins et stock » et « Retours clients » sont testées ici (données simples) ; la feuille « Commandes » réutilise
// buildExportTable, déjà couvert par tests/unit/orders-export.test.ts.
const NOW = new Date('2026-12-06T03:30:00Z');
const base: WorkbookData = {
  generatedAt: NOW,
  orders: [],
  ordersTruncated: false,
  customers: [
    { fullName: '=HYPERLINK("http://x","clique")', phone: '+2250700000001', email: 'a@exemple.ci', anonymizedAt: null, createdAt: new Date('2026-11-01T10:00:00Z'), orderCount: 3 },
    { fullName: 'Client sans téléphone', phone: 'email:b@exemple.ci', email: 'b@exemple.ci', anonymizedAt: new Date('2026-12-01T00:00:00Z'), createdAt: new Date('2026-11-02T10:00:00Z'), orderCount: 1 },
  ],
  products: [
    { name: 'Beurre de karité', sku: 'BK-01', status: 'PUBLISHED', categoryName: 'Corps', price: 5000, salePrice: null, stock: 0, variants: [{ label: '250 g', stock: 0, isActive: true }, { label: '500 g', stock: null, isActive: false }] },
    { name: 'Brouillon', sku: null, status: 'DRAFT', categoryName: null, price: 1000, salePrice: 800, stock: null, variants: [] },
  ],
};

describe('classeur Excel de la sauvegarde', () => {
  it('contient les feuilles dans l’ordre de lecture ; « Retours clients » seulement si la liste est fournie', () => {
    expect(buildWorkbookSheets(base).map((sheet) => sheet.name)).toEqual(['Résumé', 'Commandes', 'Clientes', 'Soins et stock']);
    const withFeedback = buildWorkbookSheets({ ...base, feedback: [] });
    expect(withFeedback.map((sheet) => sheet.name)).toEqual(['Résumé', 'Commandes', 'Clientes', 'Soins et stock', 'Retours clients']);
  });

  it('les coordonnées des clientes y figurent (choix de la propriétaire) mais une saisie ne devient jamais une formule', () => {
    const sheet = buildWorkbookSheets(base).find((entry) => entry.name === 'Clientes')!;
    expect(sheet.table.headers).toEqual(['Nom', 'Téléphone', 'Email', 'Commandes', 'Fiche créée le', 'Données effacées le']);
    // L'apostrophe devant « + » est la protection du cahier P-55 (un « + » initial pourrait être pris pour une formule) : même choix que l'export des commandes.
    expect(sheet.table.rows[0]![1]).toBe("'+2250700000001");
    expect(sheet.table.rows[0]![2]).toBe('a@exemple.ci');
    expect(String(sheet.table.rows[0]![0]).startsWith('=')).toBe(false);
    expect(String(sheet.table.rows[0]![0])).toContain('HYPERLINK');
    expect(sheet.table.rows[1]![1]).toBe(''); // jeton interne « sans téléphone » jamais affiché
  });

  it('les largeurs correspondent aux colonnes de chaque feuille', () => {
    for (const sheet of buildWorkbookSheets({ ...base, feedback: [] })) expect(sheet.widths.length).toBe(sheet.table.headers.length);
  });

  it('soins et stock : stock non suivi lisible, options avec leur stock', () => {
    const sheet = buildWorkbookSheets(base).find((entry) => entry.name === 'Soins et stock')!;
    expect(sheet.table.rows[0]!.slice(3, 7)).toEqual(['Publié', 5000, null, 0]);
    expect(String(sheet.table.rows[0]![7])).toContain('250 g : 0');
    expect(String(sheet.table.rows[0]![7])).toContain('500 g (inactive) : non suivi');
    expect(sheet.table.rows[1]![6]).toBe('Non suivi');
  });

  it('résumé : comptes de la semaine et soins épuisés ; avertit si la liste des commandes a été coupée', () => {
    const order = (daysAgo: number, total: number) => ({ createdAt: new Date(NOW.getTime() - daysAgo * 86_400_000), total }) as unknown as ExportOrder;
    const summary = buildSummarySheet({ ...base, orders: [order(1, 10_000), order(3, 5_000), order(30, 99_000)], ordersTruncated: true });
    const rows = Object.fromEntries(summary.table.rows.map((row) => [String(row[0]), row[1]]));
    expect(rows['Commandes (total)']).toBe(3);
    expect(rows['Commandes des 7 derniers jours']).toBe(2);
    expect(rows['Montant des commandes des 7 derniers jours (FCFA)']).toBe(15_000);
    expect(rows['Clientes']).toBe(2);
    expect(rows['Soins publiés']).toBe(1);
    expect(rows['Soins publiés épuisés']).toBe(1);
    expect(String(rows['Attention'])).toContain('limitée');
  });

  it('retours clients : formules neutralisées, contact présent', () => {
    const sheet = buildWorkbookSheets({ ...base, feedback: [{ createdAt: NOW, siteRating: 4, serviceRating: null, topics: ['DELIVERY'], message: '=1+1', verified: true, status: 'NEW', published: false, displayName: 'Awa', contact: '+2250700000002' }] }).find((entry) => entry.name === 'Retours clients')!;
    expect(String(sheet.table.rows[0]![4]).startsWith('=')).toBe(false);
    expect(sheet.table.rows[0]![5]).toBe('Oui');
    expect(sheet.table.rows[0]![9]).toBe("'+2250700000002");
  });
});
