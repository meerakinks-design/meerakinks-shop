import writeXlsxFile, { type Cell } from 'write-excel-file/node';
import type { ExportSheet } from '@/lib/analytics/export';
import { isExportDateTime, toExcelSerial, type ExportCell } from '@/lib/orders-export';

// Fichier Excel (.xlsx) de l'export Analytics : plusieurs feuilles, en-têtes en gras et figés. Même bibliothèque que l'export des commandes.

const DATE_TIME_FORMAT = 'dd/mm/yyyy hh:mm';
const NUMBER_FORMAT = '#,##0';

export type SheetCell = NonNullable<Cell>;

export function toSheetCell(cell: ExportCell): SheetCell | null {
  if (cell === null || cell === '') return null;
  if (typeof cell === 'number') return { value: cell, type: Number, format: NUMBER_FORMAT, alignVertical: 'top' };
  if (isExportDateTime(cell)) return { value: toExcelSerial(cell.at), type: Number, format: DATE_TIME_FORMAT, alignVertical: 'top' };
  return { value: cell, type: String, wrap: true, alignVertical: 'top' };
}

export async function toAnalyticsXlsx(sheets: readonly ExportSheet[]): Promise<Buffer> {
  const definitions = sheets.map((sheet) => {
    const header: SheetCell[] = sheet.table.headers.map((value) => ({ value, type: String, fontWeight: 'bold', wrap: true, alignVertical: 'center' }));
    return {
      data: [header, ...sheet.table.rows.map((row) => row.map(toSheetCell))],
      sheet: sheet.name,
      columns: sheet.widths.map((width) => ({ width })),
      stickyRowsCount: 1,
    };
  });
  const output = await writeXlsxFile(definitions).toBuffer();
  return Buffer.from(output);
}
