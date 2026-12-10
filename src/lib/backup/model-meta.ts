// Description du schéma utile à la sauvegarde et à la restauration, tirée du schéma Prisma (Prisma.dmmf) : la liste des tables n'est
// JAMAIS écrite à la main, une table ajoutée demain est donc sauvegardée sans qu'on y pense. Fonctions pures (testées sans base).

export interface FieldMeta {
  name: string;
  kind: string; // 'scalar' | 'enum' | 'object' | 'unsupported'
  type: string;
  isList: boolean;
  /** Pour une relation : les colonnes de CETTE table qui portent la clé étrangère (vide côté « liste »). */
  relationFromFields: readonly string[];
}

export interface ModelMeta {
  name: string;
  primaryKey: readonly string[];
  fields: readonly FieldMeta[];
}

/** Forme minimale d'un modèle de Prisma.dmmf.datamodel.models. */
export interface DmmfModelLike {
  name: string;
  primaryKey: { fields: readonly string[] } | null;
  fields: readonly { name: string; kind: string; type: string; isList: boolean; isId?: boolean; relationFromFields?: readonly string[] }[];
}

export function modelFromDmmf(model: DmmfModelLike): ModelMeta {
  const idFields = model.fields.filter((field) => field.isId).map((field) => field.name);
  const primaryKey = model.primaryKey?.fields ?? idFields;
  return {
    name: model.name,
    primaryKey: [...primaryKey],
    fields: model.fields.map((field) => ({ name: field.name, kind: field.kind, type: field.type, isList: field.isList, relationFromFields: field.relationFromFields ?? [] })),
  };
}

/** Colonnes réellement stockées (pas les relations). */
export const scalarFields = (model: ModelMeta): FieldMeta[] => model.fields.filter((field) => field.kind === 'scalar' || field.kind === 'enum');

/** Tables dont `model` dépend (clés étrangères portées par `model`), sans lui-même. */
export function dependenciesOf(model: ModelMeta): string[] {
  const names = new Set<string>();
  for (const field of model.fields) {
    if (field.kind === 'object' && field.relationFromFields.length > 0 && field.type !== model.name) names.add(field.type);
  }
  return [...names];
}

export class BackupSchemaError extends Error {}

/**
 * Tables à sauvegarder = toutes sauf les exclues, dans l'ordre où elles peuvent être RÉINSÉRÉES (une table après celles qu'elle référence).
 * Ordre stable (alphabétique à dépendances égales). Erreur si une table sauvegardée référence une table exclue, ou en cas de cycle.
 */
export function orderModels(models: readonly ModelMeta[], excluded: ReadonlySet<string>): ModelMeta[] {
  const kept = models.filter((model) => !excluded.has(model.name)).sort((a, b) => a.name.localeCompare(b.name));
  const names = new Set(kept.map((model) => model.name));
  for (const model of kept) {
    for (const dependency of dependenciesOf(model)) {
      if (excluded.has(dependency)) throw new BackupSchemaError(`${model.name} référence ${dependency}, qui est exclue de la sauvegarde : la restauration serait impossible.`);
      if (!names.has(dependency)) throw new BackupSchemaError(`${model.name} référence une table inconnue : ${dependency}.`);
    }
    if (model.primaryKey.length === 0) throw new BackupSchemaError(`${model.name} n'a pas de clé primaire : sa lecture par pages ne serait pas fiable.`);
  }
  const ordered: ModelMeta[] = [];
  const done = new Set<string>();
  let remaining = [...kept];
  while (remaining.length > 0) {
    const ready = remaining.filter((model) => dependenciesOf(model).every((dependency) => done.has(dependency)));
    if (ready.length === 0) throw new BackupSchemaError(`Dépendance circulaire entre : ${remaining.map((model) => model.name).join(', ')}.`);
    for (const model of ready) {
      ordered.push(model);
      done.add(model.name);
    }
    remaining = remaining.filter((model) => !done.has(model.name));
  }
  return ordered;
}

/** Tables du schéma qui ne sont ni sauvegardées ni exclues : doit toujours être vide (test garde-fou). */
export function undecidedModels(models: readonly ModelMeta[], backedUp: readonly ModelMeta[], excluded: ReadonlySet<string>): string[] {
  const kept = new Set(backedUp.map((model) => model.name));
  return models.map((model) => model.name).filter((name) => !kept.has(name) && !excluded.has(name));
}

/**
 * Ligne de la sauvegarde → données acceptées par Prisma. Les dates (texte ISO) redeviennent des dates ; un JSON nul devient le NULL de la base
 * (`jsonNull` = Prisma.DbNull, injecté pour que ce fichier reste pur). Une colonne disparue du schéma depuis la sauvegarde est ignorée,
 * une colonne nouvelle reprend sa valeur par défaut : une sauvegarde plus ancienne reste restaurable après une migration additive.
 */
export function rowForInsert(model: ModelMeta, row: Record<string, unknown>, jsonNull: unknown): Record<string, unknown> {
  const data: Record<string, unknown> = {};
  for (const field of scalarFields(model)) {
    if (!(field.name in row)) continue;
    const value = row[field.name];
    if (field.type === 'DateTime') {
      data[field.name] = value === null || value === undefined ? null : field.isList ? (value as string[]).map((item) => new Date(item)) : new Date(value as string);
    } else if (field.type === 'Json') {
      data[field.name] = value === null || value === undefined ? jsonNull : value;
    } else {
      data[field.name] = value ?? null;
    }
  }
  return data;
}

/** Lignes par requête d'insertion : PostgreSQL accepte 32 767 paramètres au plus. */
export function insertBatchSize(model: ModelMeta, maxRows = 500): number {
  return Math.max(1, Math.min(maxRows, Math.floor(30_000 / Math.max(1, scalarFields(model).length))));
}
