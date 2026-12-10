import { gunzipSync, gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { decryptBackup, encryptBackup, generateBackupKey, parseBackupKey } from '@/lib/backup/crypto';
import { BackupTimeoutError, collectBackup, type BackupSource } from '@/lib/backup/dump';
import { BackupFormatError, BackupTooLargeError, parseBackup } from '@/lib/backup/format';
import { BackupSchemaError, dependenciesOf, insertBatchSize, modelFromDmmf, orderModels, rowForInsert, undecidedModels, type DmmfModelLike } from '@/lib/backup/model-meta';
import { restoreBackup, RestoreError } from '@/lib/backup/restore';

// Schéma factice : Customer ← Order ← Item, une table exclue (Session), une table à clé composée (Link).
const field = (name: string, kind = 'scalar', type = 'String', extra: Record<string, unknown> = {}) => ({ name, kind, type, isList: false, isId: name === 'id', relationFromFields: [] as string[], ...extra });
const DMMF: DmmfModelLike[] = [
  { name: 'Order', primaryKey: null, fields: [field('id'), field('createdAt', 'scalar', 'DateTime'), field('customerId'), field('customer', 'object', 'Customer', { relationFromFields: ['customerId'] }), field('meta', 'scalar', 'Json'), field('tags', 'scalar', 'String', { isList: true })] },
  { name: 'Customer', primaryKey: null, fields: [field('id'), field('name'), field('orders', 'object', 'Order', { isList: true })] },
  { name: 'Item', primaryKey: null, fields: [field('id'), field('orderId'), field('order', 'object', 'Order', { relationFromFields: ['orderId'] })] },
  { name: 'Link', primaryKey: { fields: ['a', 'b'] }, fields: [field('a'), field('b')] },
  { name: 'Session', primaryKey: null, fields: [field('id')] },
];
const MODELS = DMMF.map(modelFromDmmf);
const EXCLUDED = new Set(['Session']);
const DB_NULL = Symbol('DbNull');

const data: Record<string, Record<string, unknown>[]> = {
  Customer: [{ id: 'c1', name: 'Aïcha « é » \n retour' }],
  Order: Array.from({ length: 1203 }, (_, index) => ({ id: `o${index}`, createdAt: new Date(Date.UTC(2026, 11, 1, 0, 0, index)), customerId: 'c1', meta: index % 2 ? { a: 1 } : null, tags: ['x', 'y'] })),
  Item: [{ id: 'i1', orderId: 'o1' }],
  Link: [{ a: '1', b: '2' }],
};
const source: BackupSource = { readPage: async (model, offset, take) => (data[model.name] ?? []).slice(offset, offset + take) };
const HEADER = { createdAt: '2026-12-07T00:00:00.000Z', migrations: 12, excluded: ['Session'] };
const ordered = orderModels(MODELS, EXCLUDED);
const build = () => collectBackup(ordered, source, { pageSize: 500, timeBudgetMs: 5000, maxRawBytes: 50_000_000, header: HEADER });

describe('ordre des tables', () => {
  it('une table vient après celles qu’elle référence ; les tables exclues sont retirées ; ordre stable', () => {
    const names = ordered.map((model) => model.name);
    expect(names).toEqual(['Customer', 'Link', 'Order', 'Item']);
    expect(names.indexOf('Customer')).toBeLessThan(names.indexOf('Order'));
    expect(names.indexOf('Order')).toBeLessThan(names.indexOf('Item'));
    expect(dependenciesOf(MODELS.find((model) => model.name === 'Item')!)).toEqual(['Order']);
  });

  it('refuse une table sauvegardée qui référence une table exclue, une table sans clé primaire et un cycle', () => {
    expect(() => orderModels(MODELS, new Set(['Session', 'Customer']))).toThrow(BackupSchemaError);
    const noKey = modelFromDmmf({ name: 'Sans', primaryKey: null, fields: [field('x')] });
    expect(() => orderModels([noKey], new Set())).toThrow(/clé primaire/);
    const cycle = [
      modelFromDmmf({ name: 'A', primaryKey: null, fields: [field('id'), field('bId'), field('b', 'object', 'B', { relationFromFields: ['bId'] })] }),
      modelFromDmmf({ name: 'B', primaryKey: null, fields: [field('id'), field('aId'), field('a', 'object', 'A', { relationFromFields: ['aId'] })] }),
    ];
    expect(() => orderModels(cycle, new Set())).toThrow(/circulaire/);
  });

  it('garde-fou : toute table du schéma est soit sauvegardée, soit exclue', () => {
    expect(undecidedModels(MODELS, ordered, EXCLUDED)).toEqual([]);
    expect(undecidedModels(MODELS, ordered, new Set())).toEqual(['Session']);
  });
});

describe('fichier de sauvegarde', () => {
  it('lit toutes les tables par pages et compte les lignes', async () => {
    const built = await build();
    expect(built.counts).toEqual({ Customer: 1, Link: 1, Order: 1203, Item: 1 });
    const parsed = parseBackup(built.gzipped);
    expect(parsed.tables.Order?.length).toBe(1203);
    expect(parsed.header.migrations).toBe(12);
    expect(parsed.header.excluded).toEqual(['Session']);
  });

  it('aller-retour complet : sauvegarde → chiffrement → déchiffrement → restauration dans une base factice', async () => {
    const built = await build();
    const key = parseBackupKey(generateBackupKey());
    const file = encryptBackup(built.gzipped, key);
    expect(file.includes(Buffer.from('Aïcha'))).toBe(false);
    const parsed = parseBackup(decryptBackup(file, key));

    const store: Record<string, Record<string, unknown>[]> = {};
    const sink = { count: async (model: { name: string }) => (store[model.name] ?? []).length, insert: async (model: { name: string }, rows: Record<string, unknown>[]) => void (store[model.name] ??= []).push(...rows) };
    const result = await restoreBackup(parsed, ordered, sink, { jsonNull: DB_NULL });
    expect(result.inserted).toEqual({ Customer: 1, Link: 1, Order: 1203, Item: 1 });

    const first = store.Order![0]!;
    expect(first.createdAt instanceof Date).toBe(true);
    expect((first.createdAt as Date).toISOString()).toBe((data.Order![0]!.createdAt as Date).toISOString());
    expect(first.meta).toBe(DB_NULL); // JSON nul → NULL de la base
    expect(store.Order![1]!.meta).toEqual({ a: 1 });
    expect(store.Order![5]!.tags).toEqual(['x', 'y']);
    expect(store.Customer![0]!.name).toBe('Aïcha « é » \n retour');
    expect('customer' in first).toBe(false); // une relation n'est jamais insérée
  });

  it('refuse un fichier incomplet, de mauvaise version, ou dont un compteur ne correspond pas', async () => {
    const lines = gunzipSync((await build()).gzipped).toString().split('\n').filter(Boolean);
    const regzip = (list: string[]) => gzipSync(Buffer.from(list.join('\n')));
    expect(() => parseBackup(regzip(lines.slice(0, -1)))).toThrow(/incomplète/);
    expect(() => parseBackup(regzip(lines.filter((line) => !line.startsWith('{"t":"rows","m":"Item"'))))).toThrow(BackupFormatError);
    expect(() => parseBackup(regzip(lines.map((line) => line.replace('"formatVersion":1', '"formatVersion":99'))))).toThrow(/Version/);
    expect(() => parseBackup(Buffer.from('pas du gzip'))).toThrow(BackupFormatError);
  });

  it('s’arrête (jamais de fichier tronqué) quand la taille ou le temps sont dépassés', async () => {
    await expect(collectBackup(ordered, source, { pageSize: 500, timeBudgetMs: 5000, maxRawBytes: 2000, header: HEADER })).rejects.toThrow(BackupTooLargeError);
    let clock = 0;
    await expect(collectBackup(ordered, source, { pageSize: 500, timeBudgetMs: 10, now: () => (clock += 8), maxRawBytes: 50_000_000, header: HEADER })).rejects.toThrow(BackupTimeoutError);
  });
});

describe('restauration', () => {
  it('refuse une base qui contient déjà des données, et une table inconnue du schéma', async () => {
    const parsed = parseBackup((await build()).gzipped);
    const full = { count: async () => 3, insert: async () => undefined };
    await expect(restoreBackup(parsed, ordered, full, { jsonNull: DB_NULL })).rejects.toThrow(RestoreError);
    const fewer = ordered.filter((model) => model.name !== 'Item');
    const empty = { count: async () => 0, insert: async () => undefined };
    await expect(restoreBackup(parsed, fewer, empty, { jsonNull: DB_NULL })).rejects.toThrow(/inconnues/);
  });

  it('une sauvegarde plus ancienne reste restaurable : colonne disparue ignorée, colonne nouvelle laissée à sa valeur par défaut', () => {
    const customer = MODELS.find((model) => model.name === 'Customer')!;
    expect(rowForInsert(customer, { id: 'c9', name: 'N', ancienneColonne: 1 }, DB_NULL)).toEqual({ id: 'c9', name: 'N' });
  });

  it('les lots d’insertion restent sous la limite de 32 767 paramètres de PostgreSQL', () => {
    const wide = modelFromDmmf({ name: 'Large', primaryKey: null, fields: Array.from({ length: 80 }, (_, index) => field(index === 0 ? 'id' : `c${index}`)) });
    expect(insertBatchSize(wide) * 80).toBeLessThan(32_767);
    expect(insertBatchSize(MODELS[0]!)).toBe(500);
  });
});
