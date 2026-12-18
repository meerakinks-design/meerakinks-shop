/**
 * Synchronise les médias du dossier `public/` vers Cloudinary (adapté de upload-cloudinary.js d'AKATech).
 *
 *   npm run media:sync            envoie ce qui a changé
 *   npm run media:sync -- --force renvoie tout
 *   npm run media:sync -- --include scroll/portrait --include scroll/landscape
 *   npm run media:sync -- --purge --include scroll/portrait --include scroll/landscape
 *                                 supprime d'abord ces dossiers sur Cloudinary (anciennes images comprises, y compris celles
 *                                 en trop quand la nouvelle séquence est plus courte), puis renvoie tout ce qui est dans ces dossiers
 *                                 et vérifie le nombre de médias en ligne. Exige --include : jamais de suppression de tout `public/`.
 *   npm run media:sync -- --delete-remote scroll/portrait --delete-remote scroll/landscape
 *                                 SUPPRIME seulement ces dossiers sur Cloudinary (rien n'est envoyé) : pour retirer les anciennes images
 *                                 d'une séquence remplacée. Avec --dry-run : compte seulement. Ne touche jamais aux fichiers locaux.
 *   npm run media:sync:dry        simule, n'envoie rien
 *
 * - Tous les formats médias partent : images (png, jpg, webp, gif, avif, svg…), vidéos (webm, mp4, mov…), sons (mp3, wav…)
 *   et, à défaut, tout autre fichier en « raw ». Le type est choisi d'après l'extension, comme dans src/lib/cloudinary-static.ts.
 * - Les polices et les icônes de site (favicon) restent locales : voir `localOnly` dans config/cloudinary-media.json.
 * - Même arborescence que `public/` sous `baseFolder` : `/brand/logo-meera-kinks.png` devient
 *   `meera/public/brand/logo-meera-kinks`. Le site lit ensuite ces médias avec `cld('/brand/logo-meera-kinks.png')`.
 * - Relançable à volonté : identifiants déterministes + `overwrite`, donc jamais de doublon ; un manifeste de hachages évite de
 *   renvoyer ce qui n'a pas changé.
 * - Les secrets viennent de `.env.local` en priorité, puis de `.env` (jamais écrits dans le manifeste ni dans les logs).
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const root = path.join(__dirname, '..');
const media = JSON.parse(fs.readFileSync(path.join(root, 'config', 'cloudinary-media.json'), 'utf8'));

// Chargement sans dépendance externe : .env.local remplace .env lorsqu'une clé existe dans les deux.
for (const envFile of ['.env', '.env.local']) {
  const envPath = path.join(root, envFile);
  if (!fs.existsSync(envPath)) continue;
  fs.readFileSync(envPath, 'utf8').split(/\r?\n/).forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) return;
    const equalsIdx = trimmed.indexOf('=');
    if (equalsIdx === -1) return;
    const key = trimmed.slice(0, equalsIdx).trim();
    let value = trimmed.slice(equalsIdx + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    if (envFile === '.env.local' || !(key in process.env)) process.env[key] = value;
  });
}

const FORCE = process.argv.includes('--force');
const DRY_RUN = process.argv.includes('--dry-run');
const PURGE = process.argv.includes('--purge');
const INCLUDE_PATHS = [];
const DELETE_REMOTE = [];
for (let index = 2; index < process.argv.length; index += 1) {
  if (process.argv[index] !== '--include' && process.argv[index] !== '--delete-remote') continue;
  const flag = process.argv[index];
  const value = process.argv[index + 1];
  const normalized = value?.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  if (!normalized || normalized.startsWith('--') || normalized.split('/').some((part) => part === '.' || part === '..')) {
    console.error(`❌ Chaque ${flag} doit être suivi d’un chemin de dossier public valide.`);
    process.exit(1);
  }
  (flag === '--include' ? INCLUDE_PATHS : DELETE_REMOTE).push(normalized);
  index += 1;
}
if (PURGE && INCLUDE_PATHS.length === 0) {
  console.error('❌ --purge exige au moins un --include (ex. --include scroll/portrait) : on ne vide jamais tout Cloudinary.');
  process.exit(1);
}
const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
const apiKey = process.env.CLOUDINARY_API_KEY;
const apiSecret = process.env.CLOUDINARY_API_SECRET;

if (!DRY_RUN && (!cloudName || !apiKey || !apiSecret)) {
  console.error('❌ CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY ou CLOUDINARY_API_SECRET manquants dans .env.local ou .env');
  process.exit(1);
}

const BASE_FOLDER = media.baseFolder;
const publicDir = path.join(root, 'public');
const manifestPath = path.join(__dirname, '.cloudinary-manifest.json');

const extensionOf = (file) => path.extname(file).slice(1).toLowerCase();

function resourceTypeFor(relativePath) {
  const extension = extensionOf(relativePath);
  if (media.imageExtensions.includes(extension)) return 'image';
  if (media.videoExtensions.includes(extension) || media.audioExtensions.includes(extension)) return 'video';
  return 'raw';
}

function isLocalOnly(relativePath) {
  return media.localOnly.some((entry) => (entry.endsWith('/') ? relativePath.startsWith(entry) : relativePath === entry));
}

function isIncluded(relativePath) {
  return INCLUDE_PATHS.length === 0 || INCLUDE_PATHS.some((folder) => relativePath === folder || relativePath.startsWith(`${folder}/`));
}

/** Identifiant déterministe : chemin public sans extension (image, vidéo), avec extension pour « raw ». */
function publicIdFor(relativePath) {
  const normalized = relativePath.replace(/\\/g, '/').normalize('NFC');
  const extension = path.posix.extname(normalized);
  const keepExtension = resourceTypeFor(normalized) === 'raw' || !extension;
  return `${BASE_FOLDER}/${keepExtension ? normalized : normalized.slice(0, -extension.length)}`;
}

function loadManifest() {
  if (FORCE) return {};
  try { return JSON.parse(fs.readFileSync(manifestPath, 'utf8')); } catch { return {}; }
}

const fileHash = (filePath) => crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');

function getFilesRecursively(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const filePath = path.join(dir, entry.name);
    return entry.isDirectory() ? getFilesRecursively(filePath) : [filePath];
  });
}

function generateSignature(params, secret) {
  const payload = Object.keys(params).sort().map((key) => `${key}=${params[key]}`).join('&');
  return crypto.createHash('sha1').update(payload + secret).digest('hex');
}

// --- Option --purge : API d'administration de Cloudinary (authentification de base, sans dépendance) ---
const RESOURCE_TYPES = ['image', 'video', 'raw'];

async function adminCall(method, pathname, params) {
  const init = { method, headers: { Authorization: `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString('base64')}` } };
  let url = `https://api.cloudinary.com/v1_1/${cloudName}${pathname}`;
  if (params && method === 'GET') url += `?${new URLSearchParams(params)}`;
  else if (params) init.body = new URLSearchParams(params);
  const response = await fetch(url, init);
  const text = await response.text();
  let data;
  try { data = JSON.parse(text); } catch { data = { raw: text.slice(0, 200) }; }
  return { ok: response.ok, status: response.status, data };
}

const adminError = (what, result) => new Error(`${what} : ${result.data.error?.message || `HTTP ${result.status}`}`);

/** Médias (images, vidéos, « raw ») dont l'identifiant commence par le préfixe. Le « / » final évite de toucher un dossier voisin au nom proche. */
async function countRemote(prefix) {
  let total = 0;
  for (const type of RESOURCE_TYPES) {
    let cursor;
    do {
      const result = await adminCall('GET', `/resources/${type}/upload`, { prefix, max_results: '500', ...(cursor ? { next_cursor: cursor } : {}) });
      if (!result.ok) throw adminError(`lecture de ${prefix} (${type})`, result);
      total += result.data.resources.length;
      cursor = result.data.next_cursor;
    } while (cursor);
  }
  return total;
}

/** Supprime tout ce qui est sous `baseFolder/dossier/` (versions dérivées et cache du CDN compris) ; renvoie le nombre de médias supprimés. */
async function deleteRemote(folder) {
  const prefix = `${BASE_FOLDER}/${folder}/`;
  let deleted = 0;
  for (const type of RESOURCE_TYPES) {
    let partial = true;
    // 1 000 médias au plus par appel : on recommence tant que Cloudinary répond « partial ».
    for (let round = 0; partial && round < 20; round += 1) {
      const result = await adminCall('DELETE', `/resources/${type}/upload`, { prefix, invalidate: 'true' });
      if (!result.ok) throw adminError(`suppression de ${prefix} (${type})`, result);
      deleted += Object.values(result.data.deleted || {}).filter((state) => state === 'deleted').length;
      partial = Boolean(result.data.partial);
    }
    if (partial) throw new Error(`suppression de ${prefix} (${type}) : trop de passes, relancez la commande.`);
  }
  // Le dossier lui-même (mode « dossiers dynamiques ») : absent ou déjà disparu avec son contenu, ce n'est pas une erreur.
  const folderPath = `${BASE_FOLDER}/${folder}`.split('/').map(encodeURIComponent).join('/');
  await adminCall('DELETE', `/folders/${folderPath}`).catch(() => {});
  return deleted;
}

async function uploadFile(filePath, relativePath) {
  const publicId = publicIdFor(relativePath);
  const resourceType = resourceTypeFor(relativePath);
  const timestamp = Math.floor(Date.now() / 1000);
  const paramsToSign = {
    invalidate: 'true',
    overwrite: 'true',
    public_id: publicId,
    timestamp,
    unique_filename: 'false',
    use_filename: 'false',
  };
  // Vidéos : version optimisée générée en arrière-plan, pour que le premier visiteur n'attende pas (et éviter
  // l'erreur « trop lourd pour un traitement synchrone »).
  if (resourceType === 'video') {
    paramsToSign.eager = 'f_auto,q_auto';
    paramsToSign.eager_async = 'true';
  }
  const signature = generateSignature(paramsToSign, apiSecret);

  const formData = new FormData();
  formData.append('file', new Blob([fs.readFileSync(filePath)]), path.basename(filePath));
  formData.append('api_key', apiKey);
  formData.append('signature', signature);
  for (const [key, value] of Object.entries(paramsToSign)) formData.append(key, String(value));

  if (DRY_RUN) return { secure_url: '[dry-run]', public_id: publicId, resource_type: resourceType };

  const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/upload`, { method: 'POST', body: formData });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || JSON.stringify(data));
  return data;
}

async function uploadAll() {
  if (!fs.existsSync(publicDir)) throw new Error("Le dossier public n'existe pas.");
  const manifest = loadManifest();
  const files = getFilesRecursively(publicDir).filter((filePath) => {
    const relativePath = path.relative(publicDir, filePath).replace(/\\/g, '/');
    return !path.basename(filePath).startsWith('.') && !isLocalOnly(relativePath) && isIncluded(relativePath);
  });
  if (INCLUDE_PATHS.length && files.length === 0) throw new Error(`Aucun média trouvé dans : ${INCLUDE_PATHS.join(', ')}`);
  const localFiles = files.map((filePath) => path.relative(publicDir, filePath).replace(/\\/g, '/'));
  const expectedIn = (folder) => localFiles.filter((relativePath) => relativePath === folder || relativePath.startsWith(`${folder}/`)).length;
  let uploaded = 0;
  let skipped = 0;
  let failed = 0;
  const seenPaths = new Set();

  if (PURGE) {
    // Garde-fou : on ne vide jamais un dossier Cloudinary sans avoir de quoi le remplir.
    for (const folder of INCLUDE_PATHS) {
      if (!expectedIn(folder)) throw new Error(`Aucun média local dans « ${folder} » : suppression annulée, rien n'a été touché.`);
    }
    // Les dossiers vont être vidés : le manifeste ne doit plus croire que ces fichiers sont déjà en ligne (sinon ils seraient sautés).
    for (const knownPath of Object.keys(manifest)) if (isIncluded(knownPath)) delete manifest[knownPath];
  }

  console.log(`🚀 Synchronisation de ${files.length} médias vers Cloudinary${INCLUDE_PATHS.length ? ` (${INCLUDE_PATHS.join(', ')})` : ''}${DRY_RUN ? ' (dry-run)' : ''}${FORCE ? ' (force)' : ''}`);

  if (PURGE) {
    for (const folder of INCLUDE_PATHS) {
      const prefix = `${BASE_FOLDER}/${folder}/`;
      if (DRY_RUN) {
        const online = cloudName && apiKey && apiSecret ? `${await countRemote(prefix)} média(s) en ligne, ` : '';
        console.log(`🗑️  (dry-run) ${prefix} : ${online}${expectedIn(folder)} à renvoyer`);
      } else {
        console.log(`🗑️  ${prefix} : ${await deleteRemote(folder)} média(s) supprimé(s)`);
      }
    }
  }

  for (const filePath of files) {
    const relativePath = path.relative(publicDir, filePath).replace(/\\/g, '/');
    const publicId = publicIdFor(relativePath);
    const hash = fileHash(filePath);
    seenPaths.add(relativePath);
    const previous = manifest[relativePath];
    const previousHash = typeof previous === 'string' ? previous : previous?.hash;

    if (!FORCE && previousHash === hash) {
      skipped++;
      continue;
    }

    try {
      console.log(`⏳ ${relativePath} → ${publicId} (${resourceTypeFor(relativePath)})`);
      const result = await uploadFile(filePath, relativePath);
      manifest[relativePath] = { hash, publicId, resourceType: resourceTypeFor(relativePath), updatedAt: new Date().toISOString() };
      console.log(`  ✅ ${result.secure_url}`);
      uploaded++;
    } catch (error) {
      console.error(`  ❌ ${relativePath}: ${error.message}`);
      failed++;
    }
  }

  for (const knownPath of Object.keys(manifest)) {
    if (isIncluded(knownPath) && !seenPaths.has(knownPath)) delete manifest[knownPath];
  }
  if (!DRY_RUN) fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  console.log(`\nTerminé — envoyés: ${uploaded}, inchangés: ${skipped}, échecs: ${failed}`);
  if (failed) process.exitCode = 1;
  if (PURGE && !DRY_RUN && failed) console.error('⚠️  Des dossiers ont été vidés : relancez la même commande sans --purge pour renvoyer les médias en échec.');
  if (PURGE && !DRY_RUN && !failed) {
    for (const folder of INCLUDE_PATHS) {
      const online = await countRemote(`${BASE_FOLDER}/${folder}/`);
      const expected = expectedIn(folder);
      console.log(`${online === expected ? '✅' : '❌'} ${folder} : ${online} média(s) en ligne pour ${expected} attendus`);
      if (online !== expected) process.exitCode = 1;
    }
  }
}

/** --delete-remote : retire des dossiers de Cloudinary sans rien envoyer. La racine entière est impossible : un dossier est toujours demandé par son nom. */
async function deleteRemoteOnly() {
  for (const folder of DELETE_REMOTE) {
    const prefix = `${BASE_FOLDER}/${folder}/`;
    if (DRY_RUN) {
      const online = cloudName && apiKey && apiSecret ? await countRemote(prefix) : '?';
      console.log(`🗑️  (dry-run) ${prefix} : ${online} média(s) en ligne, rien supprimé`);
      continue;
    }
    console.log(`🗑️  ${prefix} : ${await deleteRemote(folder)} média(s) supprimé(s)`);
    console.log(`   ↳ reste en ligne : ${await countRemote(prefix)}`);
  }
  // Le manifeste local ne doit plus croire que ces fichiers sont en ligne.
  if (!DRY_RUN) {
    const manifest = loadManifest();
    for (const knownPath of Object.keys(manifest)) if (DELETE_REMOTE.some((folder) => knownPath.startsWith(`${folder}/`))) delete manifest[knownPath];
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  }
}

(DELETE_REMOTE.length ? deleteRemoteOnly() : uploadAll()).catch((error) => { console.error(`❌ ${error.message}`); process.exitCode = 1; });
