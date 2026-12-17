/**
 * Retouches du catalogue appliquées UNE SEULE FOIS aux boutiques déjà en ligne.
 *
 * Pourquoi : `prisma db seed` ne modifie jamais un produit déjà présent (la vendeuse peut l'avoir changé). Quand le dossier produit évolue
 * (une contenance, une photo), la base en production ne suivait donc pas. Une retouche réaligne les produits NOMMÉS sur le dossier
 * (nom, textes, prix, ordre, catégorie, photos du seed : voir `prisma/catalogue-seeder.ts`), puis s'inscrit au journal d'audit
 * (action CATALOGUE_PATCH_APPLIED, details.patch = identifiant) pour ne plus jamais se rejouer : les modifications faites ensuite par la
 * vendeuse dans le back-office ne sont pas écrasées à chaque déploiement.
 *
 * Pour ajouter une retouche : une ligne ci-dessous, avec un identifiant NOUVEAU (date + sujet). Ne jamais réutiliser un identifiant.
 * Appliquée au déploiement de production (`prisma db seed`) ou à la main : `npm run db:patch:catalogue`.
 */
export interface CataloguePatch {
  /** Identifiant unique et définitif (date + sujet). */
  id: string;
  /** Produits (slug) à réaligner sur le dossier. */
  slugs: readonly string[];
  /** Vrai : la retouche ne change QUE l'ordre d'affichage (`sortOrder`) ; prix, textes, photos et stock restent ceux de la vendeuse. */
  orderOnly?: boolean;
  /** Pour mémoire : ce que la retouche change. */
  note: string;
}

export const CATALOGUE_PATCHES: readonly CataloguePatch[] = [
  {
    id: '2026-12-10-mousse-kinky-300ml',
    slugs: ['mousse-kinky'],
    note: 'Mousse Kinky : contenance 300 ml (au lieu de 250 ml) et nouvelle photo (public/products/mousse-kinky-1.webp).',
  },
  {
    id: '2026-12-11-duo-jaune-300ml-photo',
    slugs: ['duo-jaune', 'gamme-kinks-complete'],
    note: 'Duo jaune : nouvelle photo (public/products/duo-jaune-1.webp) et « Contenu : Mousse Kinky (300 ml) + Elixir Wunter (50 ml) ». Gamme Kinks complète : son « Contenu » reprend aussi les 300 ml. Le poids du colis suit (380 g + 110 g, src/content/poids.ts).',
  },
  {
    id: '2026-12-17-ordre-jaune-orange-marron',
    slugs: ['mousse-kinky', 'elixir-wunter', 'slik', 'brume', 'fluffy-kinks', 'velvet'],
    orderOnly: true,
    note: 'Boutique : soins rangés par couleur, jaune puis orange puis marron (ordre d’affichage seulement).',
  },
];

/** Identifiant de retouche lu dans le champ `details` (JSON libre) d'une ligne du journal d'audit ; null si absent ou mal formé. */
export function patchIdOf(details: unknown): string | null {
  if (typeof details !== 'object' || details === null || Array.isArray(details)) return null;
  const value = (details as Record<string, unknown>).patch;
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/** Retouches pas encore appliquées, dans l'ordre de la liste. */
export function pendingPatches(appliedIds: Iterable<string>, patches: readonly CataloguePatch[] = CATALOGUE_PATCHES): CataloguePatch[] {
  const applied = new Set(appliedIds);
  return patches.filter((patch) => !applied.has(patch.id));
}

/** Garde-fou : une retouche sans produit, ou deux retouches au même identifiant, sont des erreurs de saisie. */
export function patchListProblems(patches: readonly CataloguePatch[] = CATALOGUE_PATCHES): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const patch of patches) {
    if (!/^\d{4}-\d{2}-\d{2}-[a-z0-9-]+$/.test(patch.id)) problems.push(`Identifiant invalide : ${patch.id}`);
    if (seen.has(patch.id)) problems.push(`Identifiant en double : ${patch.id}`);
    seen.add(patch.id);
    if (patch.slugs.length === 0) problems.push(`Aucun produit : ${patch.id}`);
  }
  return problems;
}
