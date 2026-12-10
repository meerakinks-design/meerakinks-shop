import { BackupBuilder, type BackupHeader, type BackupRow } from '@/lib/backup/format';
import type { ModelMeta } from '@/lib/backup/model-meta';

// Lecture de toutes les tables, page par page, jusqu'au fichier de sauvegarde. La source est injectée : en production c'est Prisma, dans les
// tests une base factice. Aucune donnée n'est lue hors de cette boucle, et rien ne part si le temps ou la taille sont dépassés.

export interface BackupSource {
  /** `take` lignes à partir de `offset`, triées par clé primaire (ordre stable entre deux pages). */
  readPage(model: ModelMeta, offset: number, take: number): Promise<BackupRow[]>;
}

export class BackupTimeoutError extends Error {}

export interface CollectOptions {
  pageSize: number;
  timeBudgetMs: number;
  maxRawBytes: number;
  header: Omit<BackupHeader, 'app' | 'formatVersion' | 'models'>;
  /** Horloge injectable (millisecondes). */
  now?: () => number;
}

export async function collectBackup(models: readonly ModelMeta[], source: BackupSource, options: CollectOptions) {
  const now = options.now ?? Date.now;
  const startedAt = now();
  const builder = new BackupBuilder({ ...options.header, models: models.map((model) => model.name) }, options.maxRawBytes);
  for (const model of models) {
    let offset = 0;
    for (;;) {
      if (now() - startedAt > options.timeBudgetMs) throw new BackupTimeoutError(`Temps dépassé pendant la lecture de ${model.name}.`);
      const rows = await source.readPage(model, offset, options.pageSize);
      builder.addRows(model.name, rows);
      if (rows.length < options.pageSize) break;
      offset += rows.length;
    }
  }
  return builder.finish();
}
