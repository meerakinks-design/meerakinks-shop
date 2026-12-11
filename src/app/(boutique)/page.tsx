import type { Metadata } from 'next';
import { JsonLd } from '@/components/shop/JsonLd';
import { CategorySections } from '@/components/shop/CategorySections';
import { ShopCatalog } from '@/components/shop/ShopCatalog';
import { ShopGrid } from '@/components/shop/ShopGrid';
import { ScrollUnboxing } from '@/components/shop/ScrollUnboxing';
import { ShowcaseGroups } from '@/components/shop/ShowcaseGroups';
import Spaghetti from '@/components/shop/Spaghetti';
import { Collections, Contact, Faq, FinalCta, Hero, Marquee, Testimonials, Trust, Why } from '@/components/shop/LandingSections';
import { LANDING } from '@/content/landing';
import { SEO, SITE_ALTERNATE_NAMES, SITE_NAME } from '@/content/seo';
import { SHOWCASE_ENABLED } from '@/content/vitrine';
import { groupShowcase } from '@/lib/shop/catalogue';
import { cld } from '@/lib/cloudinary-static';
import { hasPromotion } from '@/lib/shop/product-display';
import { buildShopLayout } from '@/lib/shop/sections';
import { absoluteUrl, websiteJsonLd } from '@/lib/shop/seo';
import { CLIENT_FEEDBACK } from '@/content/retours';
import { getPublicFeedbackSummary } from '@/server/services/feedback.service';
import { socialMetadata } from '@/lib/shop/social-meta';
import { organizationJsonLd } from '@/lib/shop/structured-data';
import { BRAND_FACTS } from '@/content/about';
import { COMMON } from '@/content/catalogue';
import { PUBLIC_ROUTES } from '@/lib/constants/routes';
import { getHeroMedia, getPublicDelivery, getPublicSettings, getPublishedTestimonials, getShopData, getShowcaseRows } from '@/server/services/catalog.queries';
import { getBannerPromotion } from '@/server/services/promotions.service';

// Page statique régénérée toutes les 5 minutes (la fin d'une promotion se voit sans attendre la tâche planifiée), et immédiatement après
// chaque modification du back-office. La valeur doit être écrite en toutes lettres : Next ne lit pas une constante importée ici.
export const revalidate = 300;

export const metadata: Metadata = {
  title: { absolute: SEO.home.title },
  description: SEO.home.description,
  alternates: { canonical: '/' },
  ...socialMetadata({ title: SEO.home.title, description: SEO.home.description, path: '/' }),
};

export default async function HomePage() {
  const settings = await getPublicSettings();
  // Vitrine photo (étape 1) : la section Boutique vient de src/content/vitrine.ts ; le catalogue de la base n'est pas lu.
  const noShopData: Awaited<ReturnType<typeof getShopData>> = { categories: [], products: [] };
  const [{ categories, products }, showcaseRows, delivery, testimonials, heroMedia, promo, ratings] = await Promise.all([
    SHOWCASE_ENABLED ? noShopData : getShopData(),
    SHOWCASE_ENABLED ? getShowcaseRows() : [],
    getPublicDelivery(),
    getPublishedTestimonials(),
    getHeroMedia(),
    getBannerPromotion(),
    getPublicFeedbackSummary(),
  ]);
  const layout = buildShopLayout(categories, products);
  const siteUrl = absoluteUrl('/');
  const sameAs = [settings.instagramUrl, settings.tiktokUrl, settings.facebookUrl].filter(Boolean);
  // Pastilles du catalogue : seulement les catégories qui ont au moins un produit publié.
  const catalogCategories = categories
    .filter((category) => products.some((product) => product.category?.id === category.id))
    .map(({ id, name, slug }) => ({ id, name, slug }));

  return (
    <>
      {/* Parcours : héros (le pot Fluffy Kinks 3D sort de l'affiche) → coffret qui s'ouvre au scroll → chiffres clés → section « guide » (Vos cheveux ont des besoins…) → boutique
          (l'ancienne page /boutique, déplacée ici : vitrine photo tant que SHOWCASE_ENABLED, sinon catalogue avec recherche, catégories,
          offres, tri) → collections par besoin → produits par catégorie → témoignages (slide automatique) → FAQ (la brume prend le relais) → contact (titre fixe à gauche,
          formulaire à droite) → CTA (la brume glisse sous sa carte). Étoiles de la moyenne seulement à partir de FEEDBACK_MIN_RATINGS_TO_SHOW retours (lib/constants/feedback.ts) ; citations seulement publiées par la vendeuse avec l'accord de la cliente. */}
      <Hero showCollections={layout.mode === 'categories'} iconSrc={cld('/brand/favicon-icon.png')} media={heroMedia} promo={promo} />
      <Marquee />
      {/* Coffret piloté par le scroll (7 déc. 2026) : la vidéo du coffret qui s'ouvre, image par image, AVANT les chiffres clés. Réglages : src/content/unboxing.ts. */}
      <ScrollUnboxing />
      {/* Chiffres clés AVANT le guide (6 déc. 2026) : la preuve sociale d'abord, puis l'explication de la gamme. */}
      <Trust />
      <Why storeName={settings.storeName} />

      {/* Vitrine photo : chaque soin, puis les duos, puis la gamme complète, en grille asymétrique (réf. Hello Hello). Pas de prix sur les cartes : ils sont sur
          les fiches /produit/<id>. /boutique renvoie ici (#boutique). */}
      {SHOWCASE_ENABLED && (
        <section id="boutique" className="shop-section" aria-label={LANDING.shop.title}>
          <div className="container section">
            <div className="section-head">
              <Spaghetti as="h2" ghost={LANDING.shop.titleGhost}>{LANDING.shop.title}</Spaghetti>
              <p className="lead lead-wide">{LANDING.shop.text}</p>
            </div>
            <ShowcaseGroups groups={groupShowcase(showcaseRows, LANDING.shop.othersTitle)} />
          </div>
        </section>
      )}

      {/* Catalogue de la base (l'ancienne page /boutique) : recherche, catégories, offres, tri. Rien sans produit publié. */}
      {!SHOWCASE_ENABLED && products.length > 0 && <ShopCatalog products={products} categories={catalogCategories} />}

      {layout.mode === 'categories' && <Collections sections={layout.sections} hasOffers={products.some(hasPromotion)} />}

      {/* Produits par catégorie (décision D-12) : sections sticky par catégorie. Rien sans produit publié. */}
      {!SHOWCASE_ENABLED && products.length > 0 && layout.mode === 'categories' && (
        <section id="par-categorie" className="shop-section" aria-label={LANDING.collections.title}>
          <CategorySections sections={layout.sections} />
          {layout.others.length > 0 && (
            <div className="container section">
              <Spaghetti as="h2">{LANDING.shop.othersTitle}</Spaghetti>
              <ShopGrid products={layout.others} />
            </div>
          )}
        </section>
      )}

      {/* Retours de clientes (captures d'écran déposées dans le back-office), avant la FAQ. Rien sans capture publiée. */}
      <Testimonials items={testimonials} feedback={[...CLIENT_FEEDBACK, ...ratings.comments.map((comment) => ({ name: comment.firstName, date: comment.date, dateKind: 'on' as const, messages: [comment.message] as [string] }))]} ratings={ratings} />

      <Faq settings={settings} delays={delivery.summary} notes={delivery.notes} />
      <Contact settings={settings} />
      <FinalCta />

      {/* Nom du site pour Google (« Meëra Kinks » au-dessus de l'adresse) : il ne le lit que dans ce bloc WebSite de la page d'accueil. */}
      <JsonLd data={websiteJsonLd(SITE_NAME, SITE_ALTERNATE_NAMES, siteUrl)} />
      {/* La marque et sa boutique : fondatrice, année de création, zones servies, réseaux, contact (ce que le site affiche déjà). Sert aussi de repère aux assistants IA (GEO). */}
      <JsonLd
        data={organizationJsonLd({
          name: settings.storeName,
          siteUrl,
          logoUrl: cld('/brand/logo-meera-kinks.png', { width: 600 }),
          sameAs: sameAs.filter((link): link is string => Boolean(link)),
          email: settings.contactEmail ?? COMMON.contactEmail,
          telephone: settings.contactPhone,
          founderName: BRAND_FACTS.founderName,
          founderUrl: absoluteUrl(PUBLIC_ROUTES.about),
          foundingYear: BRAND_FACTS.founded,
          slogan: COMMON.slogan,
          description: SEO.home.description,
        })}
      />
    </>
  );
}
