/**
 * Catalogue Meëra Kinks : `npm run db:seed:catalogue` (la logique est dans prisma/catalogue-seeder.ts ; `npx prisma db seed` l'appelle aussi).
 *
 *   npm run db:seed:catalogue                 crée ce qui manque ; ne modifie AUCUN produit déjà présent
 *   npm run db:seed:catalogue -- --sync       réaligne aussi les produits présents (nom, textes, prix, ordre, catégorie, photos du seed) sur le
 *                                             dossier ; ne touche jamais au stock, au statut, à la date de publication ni aux photos de la vendeuse
 *   npm run db:seed:catalogue -- --dry-run    affiche le plan sans rien écrire ni envoyer
 *   npm run db:patch:catalogue                applique les retouches du dossier pas encore faites (une seule fois chacune : voir src/lib/shop/catalogue-patches.ts)
 *                                             et accepte --dry-run ; c'est ce que fait aussi le déploiement de production
 *
 * Variables lues dans .env puis .env.local : DATABASE_URL, CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET.
 */
import { PrismaClient } from '@prisma/client';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { applyCataloguePatches, seedCatalogue } from './catalogue-seeder';

/** .env puis .env.local (celui-ci l'emporte), sans dépendance externe : même principe que scripts/upload-cloudinary.js. */
function loadLocalEnv(): void {
  const root = path.join(__dirname, '..');
  for (const file of ['.env', '.env.local']) {
    const envPath = path.join(root, file);
    if (!existsSync(envPath)) continue;
    for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const equals = trimmed.indexOf('=');
      if (equals === -1) continue;
      const key = trimmed.slice(0, equals).trim();
      let value = trimmed.slice(equals + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
      if (file === '.env.local' || !(key in process.env)) process.env[key] = value;
    }
  }
}

loadLocalEnv();
const prisma = new PrismaClient();

const dryRun = process.argv.includes('--dry-run');

if (process.argv.includes('--patches')) {
  applyCataloguePatches(prisma, { dryRun })
    .then((result) => {
      if (result.applied.length > 0) console.info('La landing et les fiches se rafraîchissent dans l’heure (ou à la prochaine modification en back-office).');
      if (result.retry.length > 0) process.exitCode = 1;
    })
    .catch((error) => {
      console.error('Retouches du catalogue échouées :', error instanceof Error ? error.message : error);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
} else {
  seedCatalogue(prisma, { sync: process.argv.includes('--sync'), dryRun })
    .then((result) => {
      if (!process.argv.includes('--dry-run') && result.created + result.updated > 0) console.info('La landing et les fiches se rafraîchissent dans l’heure (ou à la prochaine modification en back-office).');
    })
    .catch((error) => {
      // Jamais le secret Cloudinary ni l'URL de la base : seulement le message.
      console.error('Seed du catalogue échoué :', error instanceof Error ? error.message : error);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
