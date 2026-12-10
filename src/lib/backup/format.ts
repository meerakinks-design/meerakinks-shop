import { gunzipSync, gzipSync } from 'node:zlib';
import { BACKUP_FORMAT_VERSION } from '@/lib/constants/backup';

// Contenu d'une sauvegarde : des lignes JSON (NDJSON) compressées en gzip, puis chiffrées (crypto.ts).
//   {"t":"header", ...}                       en-tête : version, date, tables sauvegardées / exclues
//   {"t":"rows","m":"Order","r":[{...},...]}  un lot de lignes d'une table (500 au plus)
//   {"t":"end","counts":{"Order":12,...}}     compteurs : le fichier est refusé s'ils ne correspondent pas aux lignes lues
// Les dates sont écrites en ISO 8601 (JSON.stringify) ; la restauration les relit selon le type de la colonne (restore-model.ts).

export const BACKUP_APP_ID = 'meera-kinks-boutique';

export interface BackupHeader {
  app: typeof BACKUP_APP_ID;
  formatVersion: number;
  createdAt: string;
  /** Migrations Prisma appliquées au moment de la sauvegarde (null = non lisible). */
  migrations: number | null;
  models: string[];
  excluded: string[];
}

export type BackupRow = Record<string, unknown>;

export class BackupTooLargeError extends Error {}
export class BackupFormatError extends Error {}

export class BackupBuilder {
  private readonly lines: string[] = [];
  private rawBytes = 0;
  private readonly counts: Record<string, number> = {};

  constructor(
    header: Omit<BackupHeader, 'app' | 'formatVersion'>,
    private readonly maxRawBytes: number,
  ) {
    for (const model of header.models) this.counts[model] = 0;
    this.push({ t: 'header', app: BACKUP_APP_ID, formatVersion: BACKUP_FORMAT_VERSION, ...header });
  }

  private push(value: unknown): void {
    const line = JSON.stringify(value);
    this.rawBytes += Buffer.byteLength(line) + 1;
    if (this.rawBytes > this.maxRawBytes) throw new BackupTooLargeError('La sauvegarde dépasse la taille maximale autorisée.');
    this.lines.push(line);
  }

  addRows(model: string, rows: readonly BackupRow[]): void {
    if (!(model in this.counts)) throw new BackupFormatError(`Table inconnue : ${model}`);
    if (rows.length === 0) return;
    this.push({ t: 'rows', m: model, r: rows });
    this.counts[model] = (this.counts[model] ?? 0) + rows.length;
  }

  /** Termine le fichier : compteurs, puis compression. */
  finish(): { gzipped: Buffer; counts: Record<string, number>; rawBytes: number } {
    this.push({ t: 'end', counts: this.counts });
    const gzipped = gzipSync(Buffer.from(`${this.lines.join('\n')}\n`, 'utf8'), { level: 9 });
    return { gzipped, counts: { ...this.counts }, rawBytes: this.rawBytes };
  }
}

export interface ParsedBackup {
  header: BackupHeader;
  /** Lignes par table, dans l'ordre du fichier. */
  tables: Record<string, BackupRow[]>;
  counts: Record<string, number>;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Relit une sauvegarde déchiffrée. Refuse une version inconnue, une structure invalide ou des compteurs qui ne correspondent pas. */
export function parseBackup(gzipped: Buffer): ParsedBackup {
  let text: string;
  try {
    text = gunzipSync(gzipped).toString('utf8');
  } catch {
    throw new BackupFormatError('Contenu illisible (compression invalide).');
  }
  const tables: Record<string, BackupRow[]> = {};
  let header: BackupHeader | null = null;
  let endCounts: Record<string, number> | null = null;

  for (const line of text.split('\n')) {
    if (!line) continue;
    let value: unknown;
    try {
      value = JSON.parse(line);
    } catch {
      throw new BackupFormatError('Ligne illisible dans la sauvegarde.');
    }
    if (!isRecord(value)) throw new BackupFormatError('Ligne invalide dans la sauvegarde.');
    if (value.t === 'header') {
      if (value.app !== BACKUP_APP_ID) throw new BackupFormatError('Ce fichier ne vient pas de la boutique Meëra Kinks.');
      if (value.formatVersion !== BACKUP_FORMAT_VERSION) throw new BackupFormatError(`Version de format inconnue : ${String(value.formatVersion)} (attendue : ${BACKUP_FORMAT_VERSION}).`);
      header = value as unknown as BackupHeader;
      for (const model of header.models) tables[model] = [];
    } else if (value.t === 'rows') {
      if (!header) throw new BackupFormatError('En-tête manquant.');
      const model = value.m;
      if (typeof model !== 'string' || !(model in tables) || !Array.isArray(value.r)) throw new BackupFormatError('Lot de lignes invalide.');
      (tables[model] as BackupRow[]).push(...(value.r as BackupRow[]));
    } else if (value.t === 'end') {
      endCounts = isRecord(value.counts) ? (value.counts as Record<string, number>) : null;
    }
  }
  if (!header) throw new BackupFormatError('En-tête manquant.');
  if (!endCounts) throw new BackupFormatError('Fin de fichier manquante : la sauvegarde est incomplète.');
  for (const model of header.models) {
    const read = tables[model]?.length ?? 0;
    if (endCounts[model] !== read) throw new BackupFormatError(`Compteur incohérent pour ${model} : ${read} ligne(s) lue(s), ${String(endCounts[model])} annoncée(s).`);
  }
  return { header, tables, counts: endCounts };
}
