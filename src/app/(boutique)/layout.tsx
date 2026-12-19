import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SEO, SITE_NAME } from '@/content/seo';
import { LANDING } from '@/content/landing';
import { LOADER_PRODUCTS } from '@/content/loader';
import { SHOWCASE_ENABLED } from '@/content/vitrine';
import { CartModal } from '@/components/shop/CartModal';
import { CartProvider } from '@/components/shop/CartProvider';
import { CheckoutModal } from '@/components/shop/CheckoutModal';
import { AnalyticsTracker } from '@/components/shop/AnalyticsTracker';
import { ConsentGatedAnalytics } from '@/components/shop/ConsentGatedAnalytics';
import { CookieBanner } from '@/components/shop/CookieBanner';
import { CurrencyBanner } from '@/components/shop/CurrencyBanner';
import { CurrencyProvider } from '@/components/shop/CurrencyProvider';
import { Footer } from '@/components/shop/Footer';
import { Header } from '@/components/shop/Header';
import { IntroLoader } from '@/components/shop/IntroLoader';
import { MenuModal } from '@/components/shop/MenuModal';
import { PageTransition } from '@/components/shop/PageTransition';
import { SmoothScroll } from '@/components/shop/SmoothScroll';
import { TranslateRuntime } from '@/components/shop/TranslateRuntime';
import { WhatsAppFab } from '@/components/shop/WhatsAppFab';
import { FeedbackFab } from '@/components/shop/FeedbackFab';
import { socialMetadata } from '@/lib/shop/social-meta';
import { FEEDBACK_ENABLED } from '@/lib/constants/feedback';
import { ConfirmationModal } from '@/components/shop/ConfirmationModal';
import { ModalRouteSync } from '@/components/shop/ModalRouteSync';
import { cld } from '@/lib/cloudinary-static';
import { CHECKOUT_ENABLED, HOME_ANALYTICS_ENABLED } from '@/lib/constants/features';
import { hasContactSection } from '@/lib/shop/contact';
import { buildContactLinks } from '@/lib/shop/socials';
import { fill } from '@/lib/shop/template';
import { whatsappLink } from '@/lib/shop/whatsapp';
import { getCategoryAccents, getPublicDelivery, getPublicSettings, getPublicZones, hasCollections } from '@/server/services/catalog.queries';
import '@/styles/shop.css';
import '@/styles/smash.css';
import '@/styles/spaghetti.css';
import '@/styles/ui.css';
import '@/styles/showcase.css';
import '@/styles/embed.css';
import '@/styles/fiche.css';
import '@/styles/testimonials.css';
import '@/styles/stage.css';
import '@/styles/titles.css';
import '@/styles/reading.css';
import '@/styles/gooey.css';
import '@/styles/promo.css';
import '@/styles/newsletter.css';
import '@/styles/unboxing.css';
import '@/styles/zoom.css';
import '@/styles/feedback.css';

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getPublicSettings();
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  return {
    ...(siteUrl ? { metadataBase: new URL(siteUrl) } : {}),
    title: { default: SEO.home.title, template: `%s – ${settings.storeName}` },
    description: SEO.home.description,
    // og:site_name est le 2e signal du nom de site pour Google : on lui donne le nom en casse normale, pas « MEËRA KINKS ».
    applicationName: SITE_NAME,
    // Aperçu de partage par défaut (WhatsApp, Instagram, Facebook, X) : la carte de marque /og. Chaque page peut donner le sien (voir socialMetadata).
    ...socialMetadata({ title: SEO.home.title, description: SEO.home.description, path: '/' }),
  };
}

/**
 * Layout de la vitrine : synchrone, pour que le LOADER parte dans le tout premier morceau de HTML (hors de l'attente de la base de données),
 * puis que le reste de la vitrine arrive en flux dès que ses données sont prêtes. Sans cela, la visiteuse verrait un écran vide avant le loader.
 */
export default function ShopLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* Tout premier élément : plein écran marron dès la première image, jamais après la page. Texte du nom accessible : voir SITE_NAME. */}
      <IntroLoader
        logoSrc={cld('/brand/logo-meera-kinks.png', { width: 500 })}
        productSrcs={LOADER_PRODUCTS.map((product) => cld(`/loader/${product.name}.webp`))}
        storeName={SITE_NAME}
      />
      <Suspense fallback={null}>
        <ShopShell>{children}</ShopShell>
      </Suspense>
    </>
  );
}

async function ShopShell({ children }: { children: React.ReactNode }) {
  const [settings, hasCollectionsInDb, zones, accents, delivery] = await Promise.all([getPublicSettings(), hasCollections(), getPublicZones(), getCategoryAccents(), getPublicDelivery()]);
  // Vitrine photo active : il n'y a pas de section « Collections » sur la landing, donc pas de lien vers elle.
  const showCollections = SHOWCASE_ENABLED ? false : hasCollectionsInDb;
  const showContact = hasContactSection(settings);
  // Menu et pied de page : la même liste d'icônes (réseaux, puis e-mail).
  const socials = buildContactLinks(settings);
  // Assistance client : WhatsApp (bouton flottant en bas à droite), message prérempli.
  const assistanceLink = whatsappLink(settings.whatsappNumber, fill(LANDING.contact.whatsappMessage, { storeName: settings.storeName }));

  return (
    <CurrencyProvider>
      <CartProvider>
        {/* Modak (titres et grand titre du héros) : chargée tout de suite pour éviter le saut de police au premier affichage. */}
        <link rel="preload" href="/fonts/modak-latin-400.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        {/* Défilement doux (Lenis) : le logo du pied de page en suit le mouvement. */}
        <SmoothScroll />
        <a className="skip-link" href="#contenu">
          Aller au contenu
        </a>
        <Header storeName={settings.storeName} />
        <main id="contenu" tabIndex={-1}>
          {children}
        </main>
        <Footer settings={settings} showCollections={showCollections} accents={accents} />
        <WhatsAppFab href={assistanceLink} />
        {/* Bouton « Avis » (FB), au-dessus de WhatsApp. NEXT_PUBLIC_FEEDBACK_ENABLED=0 le retire. */}
        {FEEDBACK_ENABLED && <FeedbackFab />}
        {/* Google Traduction : ne charge rien tant que la visiteuse reste en français (choix de langue dans le menu). */}
        <TranslateRuntime />
        {/* Les modals (menu, panier, commande, confirmation) vivent dans le layout, entrent par la droite et partagent le même mécanisme. */}
        <MenuModal storeName={settings.storeName} showCollections={showCollections} showContact={showContact} socials={socials} />
        <CartModal depositAmount={settings.depositAmount} storeName={settings.storeName} />
        {CHECKOUT_ENABLED && <CheckoutModal depositAmount={settings.depositAmount} zones={zones} deliveryNotes={delivery.notes} storeName={settings.storeName} />}
        <ConfirmationModal depositAmount={settings.depositAmount} storeName={settings.storeName} deliveryNotes={delivery.notes} />
        <ModalRouteSync />
        <PageTransition />
        {/* Proposition de devise (selon le pays) et bannière des cookies : empilées dans le même cadre, la devise au-dessus. */}
        <div className="banner-stack">
          <CurrencyBanner />
          <CookieBanner homeAnalytics={HOME_ANALYTICS_ENABLED} />
        </div>
        <ConsentGatedAnalytics />
        {HOME_ANALYTICS_ENABLED && <AnalyticsTracker />}
      </CartProvider>
    </CurrencyProvider>
  );
}
