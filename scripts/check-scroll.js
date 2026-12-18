/**
 * Vérifie, image par image, ce que le SITE EN LIGNE sert vraiment pour la vidéo du coffret (aucune clé secrète nécessaire : ce sont des
 * adresses publiques). Répond à « pourquoi je vois encore l'ancienne vidéo ? » en désignant l'image fautive et sa source.
 *
 *   node scripts/check-scroll.js                       Cloudinary + site (NEXT_PUBLIC_SITE_URL du .env)
 *   node scripts/check-scroll.js --site https://mon-site.com
 *   node scripts/check-scroll.js --no-site             Cloudinary seulement
 *
 * Pour chaque image 0001… de chaque série (portrait, landscape) : l'adresse existe-t-elle, et sa taille en pixels est-elle celle de
 * public/scroll/<version>/manifest.json ? Une image de l'ancienne vidéo n'a pas la même taille (ex. 640 × 360 au lieu de 1080 × 608).
 * Code de sortie 1 s'il reste un problème.
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
for (const envFile of ['.env', '.env.local']) {
  const envPath = path.join(root, envFile);
  if (!fs.existsSync(envPath)) continue;
  fs.readFileSync(envPath, 'utf8').split(/\r?\n/).forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) return;
    const key = trimmed.slice(0, trimmed.indexOf('=')).trim();
    let value = trimmed.slice(trimmed.indexOf('=') + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    if (envFile === '.env.local' || !(key in process.env)) process.env[key] = value;
  });
}

const argValue = (flag) => {
  const index = process.argv.indexOf(flag);
  return index > -1 ? process.argv[index + 1] : undefined;
};
const media = JSON.parse(fs.readFileSync(path.join(root, 'config', 'cloudinary-media.json'), 'utf8'));
const config = fs.readFileSync(path.join(root, 'src', 'content', 'unboxing.ts'), 'utf8');
const version = (config.match(/SEQUENCE_VERSION\s*=\s*'([^']+)'/) || [])[1];
if (!version) {
  console.error('❌ Version introuvable dans src/content/unboxing.ts');
  process.exit(1);
}
const localManifestPath = path.join(root, 'public', 'scroll', version, 'manifest.json');
if (!fs.existsSync(localManifestPath)) {
  console.error(`❌ public/scroll/${version}/manifest.json est introuvable : le dossier des images doit s'appeler « ${version} » (voir src/content/unboxing.ts).`);
  process.exit(1);
}
const manifest = JSON.parse(fs.readFileSync(localManifestPath, 'utf8'));

const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || process.env.CLOUDINARY_CLOUD_NAME;
const cloudBase = process.env.CLOUDINARY_BASE_URL || (cloudName ? `https://res.cloudinary.com/${cloudName}` : '');
const siteBase = process.argv.includes('--no-site') ? '' : (argValue('--site') || process.env.NEXT_PUBLIC_SITE_URL || '').replace(/\/+$/, '');

const number = (index) => String(index + 1).padStart(4, '0');
const cloudUrl = (kind, index) => `${cloudBase}/image/upload/f_auto,q_auto/${media.baseFolder}/scroll/${version}/${kind}/${number(index)}`;
const siteUrl = (kind, index) => `${siteBase}/scroll/${version}/${kind}/${number(index)}.webp`;

/** Largeur et hauteur d'un WebP (VP8 lossy, VP8L sans perte, VP8X étendu) ; null si ce n'est pas un WebP. */
function webpSize(bytes) {
  if (bytes.length < 30 || bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WEBP') return null;
  const chunk = bytes.toString('ascii', 12, 16);
  if (chunk === 'VP8X') return [1 + bytes.readUIntLE(24, 3), 1 + bytes.readUIntLE(27, 3)];
  if (chunk === 'VP8L') {
    const bits = bytes.readUInt32LE(21);
    return [1 + (bits & 0x3fff), 1 + ((bits >> 14) & 0x3fff)];
  }
  return [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff];
}

async function probe(url, expected) {
  try {
    const response = await fetch(url, { headers: { Accept: 'image/webp', 'Cache-Control': 'no-cache' } });
    if (!response.ok) return `HTTP ${response.status}`;
    const size = webpSize(Buffer.from(await response.arrayBuffer()));
    if (!size) return `format illisible (${response.headers.get('content-type') || '?'})`;
    return size[0] === expected.width && size[1] === expected.height ? null : `taille ${size[0]}×${size[1]} au lieu de ${expected.width}×${expected.height} (ancienne vidéo ?)`;
  } catch (error) {
    return `réseau : ${error.message}`;
  }
}

async function runPool(jobs, limit) {
  const results = new Array(jobs.length);
  let next = 0;
  await Promise.all(Array.from({ length: limit }, async () => {
    while (next < jobs.length) {
      const mine = next++;
      results[mine] = await jobs[mine]();
    }
  }));
  return results;
}

(async () => {
  if (!cloudBase && !siteBase) {
    console.error('❌ Ni nom de cloud Cloudinary ni adresse du site (NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME / NEXT_PUBLIC_SITE_URL dans .env, ou --site).');
    process.exit(1);
  }
  console.log(`🔎 Séquence « ${version} » · portrait ${manifest.portrait?.count} images, paysage ${manifest.landscape?.count} images`);
  let problems = 0;
  for (const [label, base, build] of [['Cloudinary', cloudBase, cloudUrl], ['Site', siteBase, siteUrl]]) {
    if (!base) {
      console.log(`⏭️  ${label} : ignoré`);
      continue;
    }
    for (const kind of ['portrait', 'landscape']) {
      const info = manifest[kind];
      if (!info) continue;
      const jobs = Array.from({ length: info.count }, (_, index) => () => probe(build(kind, index), info));
      const errors = await runPool(jobs, 8);
      const bad = errors.map((error, index) => (error ? `   ✗ ${number(index)} : ${error}` : null)).filter(Boolean);
      problems += bad.length;
      console.log(`${bad.length ? '❌' : '✅'} ${label} / ${kind} : ${info.count - bad.length} images bonnes sur ${info.count}`);
      bad.slice(0, 8).forEach((line) => console.log(line));
      if (bad.length > 8) console.log(`   … et ${bad.length - 8} autres`);
    }
  }
  console.log(problems ? '\n⚠️  Il reste des images fautives : voir les lignes ✗ ci-dessus.' : '\n🎉 Toutes les images servies en ligne sont celles de la nouvelle vidéo.');
  process.exitCode = problems ? 1 : 0;
})();
