import type { MetadataRoute } from 'next';
import { categoryPath, productPath, PUBLIC_ROUTES } from '@/lib/constants/routes';
import { siteBaseUrl } from '@/lib/shop/seo';
import { listSitemapEntries } from '@/server/services/catalog.queries';
import { logError } from '@/server/logger';

export const revalidate = 3600;

/**
 * Plan du site lu par Google : https://<site>/sitemap.xml (Next.js le génère à partir de ce fichier ; il n'y a pas de fichier sitemap.xml à
 * déposer dans public/). À envoyer dans Search Console, rubrique « Sitemaps », en tapant seulement : sitemap.xml
 *
 * Pages à indexer : accueil (le catalogue en fait partie), catégories, à propos, aide, catégories de produits, produits publiés. Ni le back-office,
 * ni la commande, ni les crédits, ni les pages légales (indexables depuis le 30 novembre 2026, mais volontairement hors du plan du site : elles ne sont
 * pas des pages à référencer). Sans adresse de site configurée en production : vide.
 *
 * Les adresses du plan viennent de NEXT_PUBLIC_SITE_URL : elles doivent être sur LE MÊME DOMAINE que la propriété Search Console (avec ou sans « www »,
 * exactement comme la propriété), sinon Google refuse les adresses du plan.
 *
 * Si la base de données ne répond pas, les pages fixes sont quand même publiées (un plan incomplet vaut mieux qu'une erreur pour Google).
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteBaseUrl();
  if (!base) return [];
  let entries: Awaited<ReturnType<typeof listSitemapEntries>> = { products: [], categories: [] };
  try {
    entries = await listSitemapEntries();
  } catch (error) {
    logError('sitemap.entries_failed', {}, error);
  }
  const { products, categories } = entries;
  return [
    { url: `${base}${PUBLIC_ROUTES.home}` },
    { url: `${base}${PUBLIC_ROUTES.categories}` },
    { url: `${base}${PUBLIC_ROUTES.about}` },
    { url: `${base}${PUBLIC_ROUTES.help}` },
    ...categories.map((category) => ({ url: `${base}${categoryPath(category.slug)}` })),
    ...products.map((product) => ({ url: `${base}${productPath(product.slug)}`, lastModified: product.updatedAt })),
  ];
}
