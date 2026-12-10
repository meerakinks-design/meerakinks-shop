import writeXlsxFile from 'write-excel-file/node';
import type { SheetSpec } from '@/lib/backup/workbook';
import { toSheetCell, type SheetCell } from '@/lib/orders-export-xlsx';

/** Écrit le classeur : une feuille par SheetSpec, en-têtes en gras et figés, largeurs de colonnes (write-excel-file 4.x : un tableau d'objets « feuille »). */
export async function toWorkbookXlsx(sheets: readonly SheetSpec[]): Promise<Buffer> {
  const output = await writeXlsxFile(
    sheets.map((spec) => {
      const header: SheetCell[] = spec.table.headers.map((value) => ({ value, type: String, fontWeight: 'bold', wrap: true, alignVertical: 'center' }));
      return {
        data: [header, ...spec.table.rows.map((row) => row.map(toSheetCell))],
        sheet: spec.name,
        columns: spec.widths.map((width) => ({ width })),
        stickyRowsCount: 1,
      };
    }),
  ).toBuffer();
  return Buffer.from(output);
}
