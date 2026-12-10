/**
 * Restauration d'une sauvegarde chiffrée (fichier .mkbk reçu par e-mail chaque dimanche). Lancé À LA MAIN, jamais depuis le site.
 *
 *   # Générer la clé de chiffrement (une seule fois, à ranger dans le gestionnaire de mots de passe ET dans Vercel : BACKUP_ENCRYPTION_KEY)
 *   npx tsx scripts/restore-backup.ts --generate-key
 *
 *   # 1. Vérifier le fichier SANS toucher à aucune base (déchiffre, contrôle les compteurs, affiche le contenu)
 *   npx tsx scripts/restore-backup.ts --file meera-kinks-sauvegarde-2026-12-06.mkbk --key "<clé>" --dry-run
 *
 *   # 2. Restaurer dans une base NEUVE (nouveau projet ou nouvelle branche Neon, migrations déjà appliquées : npx prisma migrate deploy)
 *   npx tsx scripts/restore-backup.ts --file meera-kinks-sauvegarde-2026-12-06.mkbk --key "<clé>" --url "<URL de la base neuve>"
 *
 * La clé peut aussi venir de la variable BACKUP_ENCRYPTION_KEY. L'URL de la base est TOUJOURS explicite (--url) : ce script ne lit jamais DATABASE_URL,
 * pour qu'on ne puisse pas restaurer dans la production par distraction. Il refuse une base qui contient déjà des données (sauf --force), demande
 * confirmation (sauf --yes) et ne remplace jamais une ligne existante. Code de sortie : 0 = tout est restauré et vérifié, 1 = problème.
 *
 * Après la restauration : pointer DATABASE_URL et DIRECT_URL de Vercel vers la nouvelle base, redéployer, puis REFAIRE les effacements de données
 * demandés par des clientes après la date de la sauvegarde (docs/CONSERVATION-DONNEES.md). Les images restent chez Cloudinary (rien à restaurer).
 */
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { Prisma, PrismaClient } from '@prisma/client';
import { BackupDecryptError, BackupKeyError, decryptBackup, generateBackupKey, parseBackupKey } from '../src/lib/backup/crypto';
import { BackupFormatError, parseBackup } from '../src/lib/backup/format';
import { modelFromDmmf, orderModels, type ModelMeta } from '../src/lib/backup/model-meta';
import { restoreBackup, RestoreError, type RestoreSink } from '../src/lib/backup/restore';
import { BACKUP_EXCLUDED_MODELS } from '../src/lib/constants/backup';
import { describeDatabaseTarget } from '../src/lib/restore-check';

function readArgs(argv: string[]) {
  const values = new Map<string, string>();
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    if (flag?.startsWith('--')) {
      const next = argv[index + 1];
      if (next !== undefined && !next.startsWith('--')) {
        values.set(flag.slice(2), next);
        index += 1;
      } else values.set(flag.slice(2), '');
    }
  }
  return values;
}

const lowerFirst = (name: string): string => name.charAt(0).toLowerCase() + name.slice(1);

type Delegate = { count(): Promise<number>; createMany(args: { data: Record<string, unknown>[] }): Promise<unknown> };

function prismaSink(prisma: PrismaClient): RestoreSink {
  const delegate = (model: ModelMeta): Delegate => {
    const found = (prisma as unknown as Record<string, Delegate | undefined>)[lowerFirst(model.name)];
    if (!found) throw new Error(`Aucun accès Prisma pour la table ${model.name}.`);
    return found;
  };
  return {
    count: (model) => delegate(model).count(),
    insert: async (model, rows) => {
      await delegate(model).createMany({ data: rows });
    },
  };
}

async function confirm(question: string): Promise<boolean> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question(`${question} Tapez OUI pour continuer : `)).trim() === 'OUI';
  } finally {
    rl.close();
  }
}

async function main(): Promise<number> {
  const args = readArgs(process.argv.slice(2));

  if (args.has('generate-key')) {
    console.log(generateBackupKey());
    console.error('\nClé générée. Rangez-la dans le gestionnaire de mots de passe ET dans Vercel (BACKUP_ENCRYPTION_KEY). Sans elle, aucune sauvegarde ne peut être relue.');
    return 0;
  }

  const file = args.get('file');
  if (!file) {
    console.error('Indiquez le fichier : --file sauvegarde.mkbk  (ou --generate-key pour créer une clé).');
    return 1;
  }

  let parsed;
  try {
    const key = parseBackupKey(args.get('key') || process.env.BACKUP_ENCRYPTION_KEY);
    parsed = parseBackup(decryptBackup(readFileSync(file), key));
  } catch (error) {
    if (error instanceof BackupKeyError || error instanceof BackupDecryptError || error instanceof BackupFormatError) {
      console.error(`Fichier refusé : ${error.message}`);
      return 1;
    }
    console.error('Lecture impossible :', error instanceof Error ? error.message : error);
    return 1;
  }

  const { header, counts } = parsed;
  console.log(`Sauvegarde du ${header.createdAt} (migrations Prisma appliquées à l'époque : ${header.migrations ?? 'inconnu'})`);
  console.log('\nLignes par table :');
  for (const [model, count] of Object.entries(counts)) console.log(`  ${model.padEnd(24)} ${count}`);
  console.log(`\nTables volontairement absentes : ${header.excluded.join(', ') || '(aucune)'}`);
  console.log('Fichier déchiffré et compteurs vérifiés : la sauvegarde est lisible et complète.');
  if (args.has('dry-run')) return 0;

  const url = args.get('url');
  if (!url) {
    console.error('\nIndiquez la base NEUVE où restaurer : --url "<URL PostgreSQL>". (Ce script ne lit jamais DATABASE_URL : pas de restauration dans la production par distraction. Ajoutez --dry-run pour seulement vérifier le fichier.)');
    return 1;
  }

  const prisma = new PrismaClient({ datasourceUrl: url });
  try {
    const models = orderModels(Prisma.dmmf.datamodel.models.map(modelFromDmmf), new Set(Object.keys(BACKUP_EXCLUDED_MODELS)));
    try {
      const rows = await prisma.$queryRaw<{ count: number }[]>`SELECT COUNT(*)::int AS count FROM "_prisma_migrations" WHERE finished_at IS NOT NULL`;
      const applied = rows[0]?.count ?? 0;
      console.log(`\nBase cible : ${describeDatabaseTarget(url)} (${applied} migration(s) appliquée(s))`);
      if (applied === 0) {
        console.error('Aucune migration appliquée sur cette base : lancez d\'abord  npx prisma migrate deploy  (avec DATABASE_URL et DIRECT_URL pointant vers elle).');
        return 1;
      }
    } catch {
      console.error('Impossible de lire les migrations de la base cible : le schéma n\'y est pas créé. Lancez d\'abord  npx prisma migrate deploy.');
      return 1;
    }

    if (!args.has('yes') && !(await confirm(`\nRestaurer ${Object.values(counts).reduce((sum, count) => sum + count, 0)} ligne(s) dans ${describeDatabaseTarget(url)} ?`))) {
      console.log('Annulé : rien n\'a été écrit.');
      return 1;
    }

    const sink = prismaSink(prisma);
    const result = await restoreBackup(parsed, models, sink, {
      allowNonEmpty: args.has('force'),
      jsonNull: Prisma.DbNull,
      onProgress: (model, rows) => console.log(`  ${model.padEnd(24)} ${rows} ligne(s) restaurée(s)`),
    });

    // Contrôle final : le nombre de lignes de chaque table restaurée doit être celui de la sauvegarde.
    const problems: string[] = [];
    for (const model of models) {
      if (!(model.name in result.inserted)) continue;
      const now = await sink.count(model);
      const expected = counts[model.name] ?? 0;
      if (now !== expected) problems.push(`${model.name} : ${now} ligne(s) en base, ${expected} dans la sauvegarde`);
    }
    if (problems.length > 0) {
      console.error('\nDifférences après restauration :');
      for (const problem of problems) console.error(`  ${problem}`);
      return 1;
    }
    console.log('\nRestauration terminée et vérifiée : chaque table contient exactement le nombre de lignes de la sauvegarde.');
    console.log(`Reste à faire : pointer DATABASE_URL et DIRECT_URL de Vercel vers cette base, redéployer, puis REFAIRE les effacements de données demandés après le ${header.createdAt.slice(0, 10)}.`);
    return 0;
  } catch (error) {
    if (error instanceof RestoreError) console.error(`\nRestauration refusée : ${error.message}`);
    else console.error('\nRestauration interrompue :', error instanceof Error ? error.message : error, '\nLa base cible est peut-être à moitié remplie : recréez une base neuve avant de recommencer.');
    return 1;
  } finally {
    await prisma.$disconnect();
  }
}

main().then((code) => process.exit(code));
