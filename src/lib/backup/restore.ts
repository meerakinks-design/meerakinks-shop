import { insertBatchSize, rowForInsert, type ModelMeta } from '@/lib/backup/model-meta';
import type { ParsedBackup } from '@/lib/backup/format';

// Restauration : réinsère les tables d'une sauvegarde déjà déchiffrée et vérifiée (parseBackup), dans l'ordre des dépendances.
// La destination est injectée (Prisma dans scripts/restore-backup.ts, une base factice dans les tests).

export interface RestoreSink {
  count(model: ModelMeta): Promise<number>;
  insert(model: ModelMeta, rows: Record<string, unknown>[]): Promise<void>;
}

export class RestoreError extends Error {}

export interface RestoreResult {
  inserted: Record<string, number>;
}

/**
 * `models` : tables dans l'ordre de réinsertion (orderModels). Refuse de toucher une base qui contient déjà des données, sauf `allowNonEmpty`
 * (alors les identifiants déjà présents font échouer l'insertion : on n'écrase jamais). Une table de la sauvegarde absente du schéma actuel
 * est signalée, jamais ignorée en silence.
 */
export async function restoreBackup(parsed: ParsedBackup, models: readonly ModelMeta[], sink: RestoreSink, options: { allowNonEmpty?: boolean; jsonNull: unknown; onProgress?: (model: string, rows: number) => void }): Promise<RestoreResult> {
  const known = new Set(models.map((model) => model.name));
  const unknown = parsed.header.models.filter((name) => !known.has(name));
  if (unknown.length > 0) throw new RestoreError(`La sauvegarde contient des tables inconnues du schéma actuel : ${unknown.join(', ')}. Appliquez d'abord les migrations correspondantes (prisma migrate deploy).`);

  if (!options.allowNonEmpty) {
    for (const model of models) {
      if (!(model.name in parsed.tables)) continue;
      const existing = await sink.count(model);
      if (existing > 0) throw new RestoreError(`La base n'est pas vide (${model.name} : ${existing} ligne(s)). Restaurez dans une base NEUVE, ou ajoutez --force en connaissance de cause.`);
    }
  }

  const inserted: Record<string, number> = {};
  for (const model of models) {
    const rows = parsed.tables[model.name];
    if (!rows) continue;
    const size = insertBatchSize(model);
    for (let index = 0; index < rows.length; index += size) {
      const batch = rows.slice(index, index + size).map((row) => rowForInsert(model, row, options.jsonNull));
      await sink.insert(model, batch);
    }
    inserted[model.name] = rows.length;
    options.onProgress?.(model.name, rows.length);
  }
  return { inserted };
}
