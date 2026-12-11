import type { Metadata } from 'next';
import Link from 'next/link';
import { SEO } from '@/content/seo';
import { readableTextColor } from '@/lib/color';
import { categoryPath, PUBLIC_ROUTES } from '@/lib/constants/routes';
import { FALLBACK_ACCENTS } from '@/lib/shop/sections';
import { socialMetadata } from '@/lib/shop/social-meta';
import { listActiveCategories } from '@/server/services/catalog.queries';

export const revalidate = 300; // 5 minutes : la fin d'une promotion se voit sans attendre la tâche planifiée (la facturation, elle, est toujours exacte)
export const metadata: Metadata = {
  title: { absolute: SEO.categories.title },
  description: SEO.categories.description,
  alternates: { canonical: '/categories' },
  ...socialMetadata({ title: SEO.categories.title, description: SEO.categories.description, path: '/categories' }),
};

export default async function CategoriesPage() {
  const categories = await listActiveCategories();
  return (
    <div className="container section">
      <h1>Catégories</h1>
      {categories.length === 0 ? (
        <div className="empty-state">
          <h2>Les catégories arrivent bientôt.</h2>
          <Link className="btn" href={PUBLIC_ROUTES.shop}>
            Voir la boutique
          </Link>
        </div>
      ) : (
        <ul className="collection-cards">
          {categories.map((category, index) => {
            const background = category.accentColor ?? FALLBACK_ACCENTS[index % FALLBACK_ACCENTS.length]!;
            return (
              <li key={category.id} className="collection-card" style={{ background, color: readableTextColor(background) }}>
                <h2>{category.name}</h2>
                {category.description && <p>{category.description}</p>}
                <p>{category._count.products} produit{category._count.products > 1 ? 's' : ''}</p>
                <Link href={categoryPath(category.slug)}>Explorer la collection</Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
