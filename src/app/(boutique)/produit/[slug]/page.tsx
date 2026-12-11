import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import { PRODUCT_TEXT } from '@/content/product-page';
import { FICHE } from '@/content/fiche-produit';
import { SHOWCASE_CART, SHOWCASE_ENABLED } from '@/content/vitrine';
import { SEO, SITE_NAME } from '@/content/seo';
import { GAMMES } from '@/content/catalogue';
import { DeliveryInfo } from '@/components/shop/DeliveryInfo';
import { JsonLd } from '@/components/shop/JsonLd';
import { ProductBadges } from '@/components/shop/ProductBadges';
import { ProductFiche } from '@/components/shop/ProductFiche';
import { ProductPurchase } from '@/components/shop/ProductPurchase';
import { ShopGrid } from '@/components/shop/ShopGrid';
import { categoryPath, productPath, PUBLIC_ROUTES } from '@/lib/constants/routes';
import { findEntry, isBundle, relatedOfferSlugs } from '@/lib/shop/catalogue';
import { effectivePrice, isOutOfStock } from '@/lib/shop/product-display';
import { absoluteUrl, summarize } from '@/lib/shop/seo';
import { socialMetadata } from '@/lib/shop/social-meta';
import { getProductPage, getProductsBySlugs, getPublicSettings, getRelatedProducts } from '@/server/services/catalog.queries';
import { resolveProductSlug } from '@/server/services/slug-redirects.service';

export const revalidate = 300; // 5 minutes : la fin d'une promotion se voit sans attendre la tâche planifiée (la facturation, elle, est toujours exacte)
export const dynamicParams = true;
export function generateStaticParams() {
  // Les fiches se génèrent à la première visite puis se rafraîchissent toutes les heures (et à chaque modification dans l'admin).
  return [];
}

/** Un ancien slug redirige (308, permanent) vers le slug actuel ; brouillon, archivé ou inconnu : 404. */
async function loadProduct(slug: string) {
  const resolution = await resolveProductSlug(slug);
  if (resolution.kind === 'redirect') permanentRedirect(productPath(resolution.slug));
  if (resolution.kind === 'missing') notFound();
  const product = await getProductPage(resolution.id);
  if (!product) notFound();
  return product;
}

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const resolution = await resolveProductSlug(params.slug);
  if (resolution.kind !== 'found') return {};
  const product = await getProductPage(resolution.id);
  if (!product) return {};
  const image = product.images[0];
  // Titre et méta-description : ceux saisis en back-office, sinon générés depuis le nom et la description.
  const title = product.seoTitle ?? product.name;
  const description = product.metaDescription ?? (product.description.trim() ? summarize(product.description) : SEO.productFallback(product.name));
  return {
    title,
    description,
    alternates: { canonical: productPath(product.slug) },
    // Aperçu de partage complet (nom du site, langue, adresse, carte Twitter) ; la photo du produit, sinon la carte de marque.
    ...socialMetadata({ title, description, path: productPath(product.slug), images: image ? [{ url: image.url, alt: image.alt }] : undefined }),
  };
}

export default async function ProductPage({ params }: { params: { slug: string } }) {
  const product = await loadProduct(params.slug);
  const entry = findEntry(product.slug);
  // Fiche d'un soin du catalogue (pas d'une offre) : contenance, type et ingrédients, pour les données structurées.
  const details = entry && !isBundle(entry) ? entry : null;
  // `ordering` : catalogue complet (commande ouverte). `purchasable` : la fiche propose « − 1 + » et « Ajouter au panier » (aussi en
  // vitrine tant que SHOWCASE_CART vaut true, voir src/content/vitrine.ts).
  const ordering = !SHOWCASE_ENABLED;
  const purchasable = ordering || SHOWCASE_CART;
  const [settings, components, offers, related] = await Promise.all([
    purchasable ? getPublicSettings() : null,
    getProductsBySlugs(entry && isBundle(entry) ? entry.contains : []),
    getProductsBySlugs(entry ? relatedOfferSlugs(entry) : []),
    // Produits proches : seulement pour un produit ajouté depuis l'admin (les produits du catalogue ont leurs offres), commande ouverte.
    ordering && !entry ? getRelatedProducts(product.id, product.category?.id ?? null) : [],
  ]);

  const price = effectivePrice(product);
  const url = absoluteUrl(productPath(product.slug));
  const home = absoluteUrl('/');
  const shop = absoluteUrl(PUBLIC_ROUTES.shop);
  const categoryUrl = product.category ? absoluteUrl(categoryPath(product.category.slug)) : null;

  const crumbs = [
    home && { name: 'Accueil', item: home },
    shop && { name: 'Boutique', item: shop },
    product.category && categoryUrl && { name: product.category.name, item: categoryUrl },
    url && { name: product.name, item: url },
  ].filter((crumb): crumb is { name: string; item: string } => Boolean(crumb));

  return (
    <ProductFiche
      product={product}
      components={components}
      offers={offers}
      backExtra={
        ordering && product.category ? (
          <>
            {' · '}
            <Link href={categoryPath(product.category.slug)}>{product.category.name}</Link>
          </>
        ) : null
      }
      order={
        purchasable ? (
          <ProductPurchase product={{ id: product.id, name: product.name, price, regularPrice: product.price, salePrice: product.salePrice, stock: product.stock, optionLabel: product.optionLabel, variants: product.variants }} />
        ) : (
          <p className="fiche-soon">
            {FICHE.soon} <Link href="/#contact">{FICHE.question}</Link>
          </p>
        )
      }
      infoFooter={
        purchasable && settings ? (
          <>
            <ProductBadges />
            {/* Même accordéon que dans le panier (remplace l'ancien encadré « Paiement et livraison ») : frais, grille de paiement et instructions de la zone choisie. */}
            <DeliveryInfo depositAmount={settings.depositAmount} />
          </>
        ) : null
      }
    >
      {related.length > 0 && (
        <section aria-labelledby="related" className="section">
          <h2 id="related">Vous aimerez aussi</h2>
          <ShopGrid products={related} uniform />
        </section>
      )}

      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'Product',
          name: product.name,
          brand: { '@type': 'Brand', name: SITE_NAME },
          ...(product.category ? { category: product.category.name } : {}),
          // Ce que la fiche affiche déjà (contenance, besoin, ingrédients) : des faits que Google et les assistants IA peuvent citer.
          ...(details
            ? {
                size: details.size,
                additionalProperty: [
                  { '@type': 'PropertyValue', name: 'Type de produit', value: details.productType },
                  { '@type': 'PropertyValue', name: 'Besoin', value: GAMMES[details.gamme].need },
                  { '@type': 'PropertyValue', name: 'Ingrédients', value: details.inci.join(', ') },
                ],
              }
            : {}),
          description: product.metaDescription ?? summarize(product.description, 300),
          ...(product.sku ? { sku: product.sku } : {}),
          ...(product.images.length > 0 ? { image: product.images.map((image) => image.url) } : {}),
          ...(url ? { url } : {}),
          // Pas d'offre (prix, disponibilité) dans les données structurées tant que le panier n'est pas ouvert (vitrine sans SHOWCASE_CART).
          ...(purchasable
            ? {
                offers: {
                  '@type': 'Offer',
                  itemCondition: 'https://schema.org/NewCondition',
                  seller: { '@type': 'Organization', name: SITE_NAME },
                  priceCurrency: 'XOF',
                  price: price,
                  // Promotion en cours : le prix promo est annoncé jusqu'à sa fin (même contenu que celui qui est visible).
                  ...(product.promoEndsAt ? { priceValidUntil: product.promoEndsAt.slice(0, 10) } : {}),
                  availability: isOutOfStock(product.stock) ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock',
                  ...(url ? { url } : {}),
                },
              }
            : {}),
          // Pas de note moyenne ni d'avis : aucune donnée réelle (RM-40).
        }}
      />
      {crumbs.length > 1 && (
        <JsonLd
          data={{
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: crumbs.map((crumb, index) => ({ '@type': 'ListItem', position: index + 1, name: crumb.name, item: crumb.item })),
          }}
        />
      )}
    </ProductFiche>
  );
}
