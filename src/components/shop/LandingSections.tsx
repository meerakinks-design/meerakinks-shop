import type { CSSProperties } from 'react';
import Link from 'next/link';
import { INSTAGRAM_POSTS, MAX_INSTAGRAM_POSTS, MIN_INSTAGRAM_POSTS } from '@/content/instagram';
import { faqItems } from '@/content/faq';
import { TestimonialsSlider, type TestimonialSlide } from '@/components/shop/TestimonialsSlider';
import type { DelaySummary, DeliveryNotes } from '@/lib/shop/delivery-delay';
import { DELIVERY_FEE_APPROX, DELIVERY_FEE_MIN } from '@/content/livraison';
import { LANDING } from '@/content/landing';
import { REVIEWS } from '@/content/avis';
import { CLIENT_FEEDBACK, type ClientFeedback } from '@/content/retours';
import { ClientFeedbackWall } from './ClientFeedback';
import { StarsSummary } from './StarsSummary';
import type { PublicFeedbackSummary } from '@/server/services/feedback.service';
import { categoryPath, PUBLIC_ROUTES } from '@/lib/constants/routes';
import { fill } from '@/lib/shop/template';
import { hasContactChannels, hasContactSection } from '@/lib/shop/contact';
import { whatsappLink } from '@/lib/shop/whatsapp';
import { buildContactLinks, contactLinkTarget } from '@/lib/shop/socials';
import { cloudinaryResponsive, cloudinaryTransform, cloudinaryVideoPoster, cloudinaryVideoSrc } from '@/lib/cloudinary-url';
import { DEFAULT_HERO_POSTER, type HeroMediaKindValue } from '@/lib/shop/hero-media';
import { embeddedVideo } from '@/lib/video-link';
import { HeroEmbed } from './HeroEmbed';
import { HeroVideo } from './HeroVideo';
import type { CategorySection, ShopProduct } from '@/lib/shop/sections';
import type { FocusProduct, PublicSettings } from '@/server/services/catalog.queries';
import type { BannerPromotion } from '@/server/services/promotions.service';
import { JsonLd } from './JsonLd';
import { ContactForm } from './ContactForm';
import { ProductCard } from './ProductCard';
import { ProductImage } from './ProductImage';
import { ProductPurchase } from './ProductPurchase';
import { PromoBanner } from './PromoBanner';
import Spaghetti from './Spaghetti';
import { SocialIcon } from './SocialIcons';
import { TrustStats } from './TrustStats';
import { effectivePrice } from '@/lib/shop/product-display';
import { summarize } from '@/lib/shop/seo';

/**
 * Héros (référence My Frida + Bucks) : gros titre en deux temps (la fin passe en cursive), bouton pastille incliné,
 * badge circulaire qui tourne, disque orange derrière les produits qui flottent. Le titre (écrit dans la police du filigrane)
 * joue l'effet élastique dès l'affichage. Aucun surtitre au-dessus des titres, aucune description sous le titre. Les produits viennent du catalogue ; sans photo, la tête aux
 * deux puffs de la marque tient la scène.
 */
/** Média du héro choisi dans l'admin (image, GIF ou vidéo) ; absent = l'affiche d'origine. */
export interface HeroMediaView {
  kind: HeroMediaKindValue;
  url: string;
  alt: string;
}

export function Hero({ showCollections, iconSrc, media = null, promo = null }: { showCollections: boolean; products?: readonly ShopProduct[]; iconSrc: string; media?: HeroMediaView | null; promo?: BannerPromotion | null }) {
  const hero = LANDING.hero;
  const heroLink = media?.kind === 'VIDEO' ? embeddedVideo(media.url, 'hero') : null;
  return (
    <section className="hero" aria-labelledby="hero-title">
      {/* Promotion en cours : bandeau tout en haut du héros (rendu côté serveur, dans le HTML initial). */}
      {promo && <PromoBanner promo={promo} />}
      <div className="container hero-inner">
        <h1 id="hero-title" className="hero-title" aria-label={hero.title}>
          <Spaghetti as="span" mode="chars" trigger="mount" className="hero-title-main">{hero.titleMain}</Spaghetti>{' '}
          <Spaghetti as="span" mode="chars" trigger="mount" className="hero-title-script">{hero.titleScript}</Spaghetti>
        </h1>
        <div className="hero-actions">
          <Link className="btn btn-pill" href={PUBLIC_ROUTES.shop}>
            {hero.primaryCta}
            <span aria-hidden="true">›</span>
          </Link>
          {showCollections && (
            <Link className="btn btn-quiet" href="/#collections">
              {hero.secondaryCta}
            </Link>
          )}
        </div>
        <p className="hero-reassurance">{hero.reassurance}</p>

        <div className="hero-stage">
          <div className="hero-poster">
            {media?.kind === 'VIDEO' && heroLink ? (
              <HeroEmbed link={heroLink} poster={DEFAULT_HERO_POSTER.src} alt={media.alt} />
            ) : media?.kind === 'VIDEO' ? (
              <HeroVideo
                src={cloudinaryVideoSrc(media.url, 1080)}
                poster={media.url.includes('/video/upload/') ? cloudinaryVideoPoster(media.url, 1080) : DEFAULT_HERO_POSTER.src}
                alt={media.alt}
              />
            ) : media ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="hero-poster-img" {...cloudinaryResponsive(media.url, [640, 1080])} sizes="(min-width: 900px) 40vw, 90vw" alt={media.alt} />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="hero-poster-img" src={DEFAULT_HERO_POSTER.src} alt={hero.posterAlt} width={DEFAULT_HERO_POSTER.width} height={DEFAULT_HERO_POSTER.height} />
            )}
          </div>
          <svg className="hero-badge" viewBox="0 0 200 200" aria-hidden="true" focusable="false">
            <defs>
              <path id="hero-badge-circle" d="M100,100 m-76,0 a76,76 0 1,1 152,0 a76,76 0 1,1 -152,0" />
            </defs>
            <circle cx="100" cy="100" r="96" className="hero-badge-bg" />
            <text className="hero-badge-text">
              <textPath href="#hero-badge-circle" startOffset="0">
                {`${hero.badge} • ${hero.badge} • `}
              </textPath>
            </text>
            <image href={iconSrc} x="46" y="46" width="108" height="108" />
          </svg>
        </div>
      </div>
    </section>
  );
}

/** Bandeau décoratif : masqué aux lecteurs d'écran, en pause au survol, arrêté si l'utilisateur demande moins de mouvement. */
export function Marquee() {
  const words = [...LANDING.marquee, ...LANDING.marquee];
  return (
    <div className="marquee" aria-hidden="true">
      <div className="marquee-track">
        {words.map((word, index) => (
          <span key={`${word}-${index}`}>
            {word} <span className="marquee-dot">•</span>
          </span>
        ))}
      </div>
    </div>
  );
}

export function Collections({ sections, hasOffers }: { sections: readonly CategorySection[]; hasOffers: boolean }) {
  const copy = LANDING.collections;
  return (
    <section id="collections" className="section" aria-labelledby="collections-title">
      <div className="container">
        <Spaghetti as="h2" id="collections-title" ghost={copy.titleGhost}>{copy.title}</Spaghetti>
        <p className="lead">{copy.text}</p>
        <ul className="collection-cards">
          {sections.map((section) => (
            <li key={section.category.id} className="collection-card" style={{ background: section.background, color: section.textColor }}>
              <h3>{section.category.name}</h3>
              {section.category.description && <p>{section.category.description}</p>}
              <Link href={categoryPath(section.category.slug)}>{copy.cta}</Link>
            </li>
          ))}
          {hasOffers && (
            <li className="collection-card collection-offers">
              <h3>{copy.offersLabel}</h3>
              <p>{copy.offersText}</p>
              <Link href="/?filtre=offres#boutique">{copy.offersCta}</Link>
            </li>
          )}
        </ul>
      </div>
    </section>
  );
}

export function BestSellers({ products }: { products: readonly ShopProduct[] }) {
  const copy = LANDING.bestSellers;
  return (
    <section id="best-sellers" className="section" aria-labelledby="best-sellers-title">
      <div className="container">
        <Spaghetti as="h2" id="best-sellers-title" ghost={copy.titleGhost}>{copy.title}</Spaghetti>
        <p className="lead">{copy.text}</p>
        <ul className="row-scroll">
          {products.map((product, index) => (
            <li key={product.id}>
              <ProductCard product={product} priority={index < 2} sizes="(min-width: 900px) 25vw, 60vw" />
            </li>
          ))}
        </ul>
        <p>
          <Link className="btn btn-quiet" href={PUBLIC_ROUTES.shop}>
            {copy.cta}
          </Link>
        </p>
      </div>
    </section>
  );
}

export function StoryTeaser({ storeName }: { storeName: string }) {
  const copy = LANDING.story;
  return (
    <section className="section section-brand" aria-labelledby="story-title">
      <div className="container page-narrow">
        <Spaghetti as="h2" id="story-title" ghost={copy.titleGhost}>{copy.title}</Spaghetti>
        <p className="lead">{fill(copy.intro[0], { storeName })}</p>
        <Link href={PUBLIC_ROUTES.about} className="btn btn-quiet">
          {copy.openCta}
        </Link>
      </div>
    </section>
  );
}

export function Focus({ product }: { product: FocusProduct }) {
  const copy = LANDING.focus;
  return (
    <section id="focus-produit" className="section" aria-labelledby="focus-title">
      <div className="container focus-grid">
        <div className="focus-media">
          <ProductImage image={product.image} sizes="(min-width: 900px) 40vw, 90vw" />
        </div>
        <div>
          <Spaghetti as="h2" id="focus-title" ghost={copy.titleGhost}>{copy.title}</Spaghetti>
          <p className="lead">{copy.text}</p>
          <Spaghetti as="h3">{product.name}</Spaghetti>
          <p>{summarize(product.description, 240)}</p>
          {product.characteristics.length > 0 && (
            <ul className="check-list">
              {product.characteristics.slice(0, 3).map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          )}
          <ProductPurchase product={{ id: product.id, name: product.name, price: effectivePrice(product), stock: product.stock }} stickyBar={false} />
          <p>
            <Link className="section-link" href={`/produit/${product.slug}`}>
              {copy.primaryCta}
            </Link>
          </p>
        </div>
      </div>
    </section>
  );
}

/**
 * Chiffres clés (6 déc. 2026 : désormais AVANT le guide, juste après le bandeau défilant). La preuve sociale ouvre le parcours, puis le guide
 * (« Vos cheveux ont des besoins… ») explique la gamme. Titre et texte fixes à gauche (sticky sur ordinateur), chiffres à droite qui défilent :
 * même mise en page que le Contact et la FAQ. Les chiffres finaux sont dans le HTML ; les compteurs se jouent au défilement.
 */
export function Trust() {
  const copy = LANDING.why.trust;
  return (
    <section id="chiffres-cles" className="section trust-section" aria-labelledby="trust-title">
      <div className="container">
        <div className="trust">
          <div className="trust-intro">
            <Spaghetti as="h2" id="trust-title" mode="chars" className="trust-title" ghost={copy.titleGhost}>{copy.title}</Spaghetti>
            <p className="trust-text">{copy.text}</p>
          </div>
          <TrustStats copy={{ ...copy, fees: { label: copy.fees.label, amount: DELIVERY_FEE_MIN, approx: DELIVERY_FEE_APPROX } }} />
        </div>
      </div>
    </section>
  );
}

/**
 * « Le soin en toute simplicité » : de vraies étapes. Chaque étape est une carte à onglet ; en défilant, les cartes se
 * posent les unes sur les autres (sticky, légèrement inclinées) et seuls les onglets des étapes précédentes restent
 * visibles, comme sur la capture de référence. Tout le texte est dans le HTML ; l'empilement est du CSS pur (ui.css).
 */
export function Why({ storeName }: { storeName: string }) {
  const copy = LANDING.why;
  return (
    <section id="pourquoi-nous" className="section" aria-labelledby="why-title">
      <div className="container">
        <Spaghetti as="h2" id="why-title" ghost={copy.titleGhost}>{copy.title}</Spaghetti>
        <p className="lead lead-wide">{fill(copy.intro, { storeName })}</p>
        <ol className="why-steps" role="list">
          {copy.items.map((item, index) => (
            <li key={item.title} className="why-step" style={{ '--i': index } as CSSProperties}>
              <h3 className="why-step-tab">
                <span className="why-step-dot" aria-hidden="true" />
                <span className="why-step-title">{item.title}</span>
                <span className="why-step-dot" aria-hidden="true" />
              </h3>
              <div className="why-step-card">
                <span className="why-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                <p>{item.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/**
 * Avis (RM-40). Tant qu'il n'existe aucun avis RÉEL avec autorisation, seule l'invitation s'affiche :
 * ni fausses cartes, ni étoiles, ni note moyenne.
 */
export function Reviews({ settings }: { settings: PublicSettings }) {
  const copy = LANDING.reviews;
  const shareLink = whatsappLink(settings.whatsappNumber, fill(copy.shareMessage, { storeName: settings.storeName }));
  const reviews = REVIEWS.slice(0, 6);
  return (
    <section id="avis" className="section" aria-labelledby="reviews-title">
      <div className="container">
        <Spaghetti as="h2" id="reviews-title" ghost={copy.titleGhost}>{copy.title}</Spaghetti>
        {reviews.length > 0 ? (
          <>
            <p className="lead">{fill(copy.text, { storeName: settings.storeName })}</p>
            <ul className="review-cards">
              {reviews.map((review) => (
                <li key={`${review.displayName}-${review.consent.grantedOn}`}>
                  <blockquote>
                    <p>{review.text}</p>
                    <footer>
                      {review.rating && <span role="img" aria-label={`Note : ${review.rating} sur 5`}>{'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}</span>}{' '}
                      <cite>{review.displayName}</cite>
                    </footer>
                  </blockquote>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="lead">{fill(copy.emptyText, { storeName: settings.storeName })}</p>
        )}
        {shareLink && (
          <p>
            <a className="btn btn-quiet" href={shareLink} target="_blank" rel="noopener noreferrer">
              {copy.shareCta}
            </a>
          </p>
        )}
      </div>
    </section>
  );
}

export function Instagram({ settings }: { settings: PublicSettings }) {
  if (INSTAGRAM_POSTS.length < MIN_INSTAGRAM_POSTS) return null; // sous 4 publications : section non affichée
  const copy = LANDING.instagram;
  return (
    <section id="instagram" className="section" aria-labelledby="instagram-title">
      <div className="container">
        <Spaghetti as="h2" id="instagram-title" ghost={copy.titleGhost}>{copy.title}</Spaghetti>
        <p className="lead">{fill(copy.text, { storeName: settings.storeName })}</p>
        <ul className="instagram-grid">
          {INSTAGRAM_POSTS.slice(0, MAX_INSTAGRAM_POSTS).map((post) => (
            <li key={post.href}>
              <a href={post.href} target="_blank" rel="noopener noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={cloudinaryTransform(post.imageUrl, 'c_fill,ar_1:1,w_480,f_auto,q_auto')} alt={post.alt} width={480} height={480} loading="lazy" />
              </a>
            </li>
          ))}
        </ul>
        {settings.instagramUrl && (
          <p>
            <a className="btn btn-quiet" href={settings.instagramUrl} target="_blank" rel="noopener noreferrer">
              {fill(copy.cta, { storeName: settings.storeName })}
            </a>
          </p>
        )}
      </div>
    </section>
  );
}

/**
 * Retours de clientes, juste avant la FAQ : leurs messages écrits, puis leurs captures d'écran.
 * Même mise en page sur ordinateur et sur téléphone, sans épinglage : le titre et le texte prennent leur place normale en haut de la
 * section et les retours suivent tout de suite en dessous, visibles au fil du défilement. Ordinateur : les cartes en trois colonnes ;
 * boucle cinétique de trois pistes pilotée par le défilement (VoicesRegion : colonnes sur ordinateur avec l'affiche au milieu, lignes sur téléphone) ; les captures sont dans un slide (TestimonialsSlider).
 * Rien n'est affiché sans retour écrit ni capture publiée (onglet Témoignages du back-office).
 */
export function Testimonials({ items, feedback = CLIENT_FEEDBACK, ratings }: { items: readonly TestimonialSlide[]; feedback?: readonly ClientFeedback[]; ratings?: Pick<PublicFeedbackSummary, 'showStars' | 'average' | 'count'> }) {
  const hasCaptures = items.length > 0;
  const hasFeedback = feedback.length > 0;
  // Étoiles : seulement une fois le seuil de retours atteint (une moyenne sur 2 avis ne dit rien).
  const showRatings = Boolean(ratings?.showStars && ratings.average !== null);
  if (!hasCaptures && !hasFeedback && !showRatings) return null;
  const copy = LANDING.testimonials;
  return (
    <section id="temoignages" className="section testimonials" aria-labelledby="temoignages-title">
      <div className="container">
        <Spaghetti as="h2" id="temoignages-title" ghost={copy.titleGhost}>{copy.title}</Spaghetti>
        <p className="lead lead-wide">{hasFeedback ? copy.textWritten : copy.text}</p>
        {showRatings && ratings && ratings.average !== null && <StarsSummary average={ratings.average} count={ratings.count} />}
      </div>
      {hasFeedback && <ClientFeedbackWall items={feedback} label={copy.feedbackRegion} controls={{ pause: copy.pause, play: copy.play }} />}
      {hasCaptures && (
        <>
          {hasFeedback && <h3 className="testi-subtitle">{copy.capturesTitle}</h3>}
          <TestimonialsSlider items={items} labels={{ region: copy.region, previous: copy.previous, next: copy.next, pause: copy.pause, play: copy.play, slide: copy.slide }} />
        </>
      )}
    </section>
  );
}

export function Faq({ settings, delays, notes }: { settings: PublicSettings; delays?: DelaySummary; notes?: DeliveryNotes }) {
  const copy = LANDING.faq;
  const items = faqItems(settings.depositAmount, settings.storeName, delays, notes);
  const askLink = whatsappLink(settings.whatsappNumber, fill(LANDING.contact.whatsappMessage, { storeName: settings.storeName }));
  return (
    <section id="faq" className="section faq-section" aria-labelledby="faq-title">
      {/* Deux colonnes sur ordinateur : titre et texte FIXES à gauche (sticky), accordéons qui DÉFILENT à droite. Empilé sur téléphone. */}
      <div className="container faq-split">
        <div className="faq-intro">
          <Spaghetti as="h2" id="faq-title" ghost={copy.titleGhost}>{copy.title}</Spaghetti>
          <p className="lead">{copy.text}</p>
        </div>
        <div className="faq-col">
          <div className="faq-list">
            {items.map((item) => (
              <details key={item.question}>
                <summary>{item.question}</summary>
                <p>{item.answer}</p>
              </details>
            ))}
          </div>
          {askLink && (
            <p className="faq-ask">
              <a className="btn btn-quiet" href={askLink} target="_blank" rel="noopener noreferrer">
                {copy.cta}
              </a>
            </p>
          )}
        </div>
      </div>
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: items.map((item) => ({ '@type': 'Question', name: item.question, acceptedAnswer: { '@type': 'Answer', text: item.answer } })),
        }}
      />
    </section>
  );
}

/**
 * Contact (avant le CTA) : à gauche le titre et le texte restent fixes (sticky sur ordinateur), à droite le formulaire intelligent
 * (envoi par Resend vers la vendeuse) défile. Sur téléphone tout s'empile. Seules les coordonnées présentes dans les paramètres
 * sont affichées. Sans formulaire (interrupteur) ni coordonnée, la section n'est pas affichée.
 */
export function Contact({ settings }: { settings: PublicSettings }) {
  const copy = LANDING.contact;
  const whatsapp = whatsappLink(settings.whatsappNumber, fill(copy.whatsappMessage, { storeName: settings.storeName }));
  // E-mail et réseaux en pictogrammes ronds, les mêmes que ceux du pied de page (WhatsApp garde son bouton orange juste au-dessus).
  const icons = buildContactLinks({ ...settings, whatsappLink: null });
  if (!hasContactSection({ ...settings, whatsappLink: whatsapp })) return null;
  const hasChannels = hasContactChannels({ ...settings, whatsappLink: whatsapp });

  return (
    <section id="contact" className="section contact-section" aria-labelledby="contact-title">
      <div className="container contact-split">
        <div className="contact-intro">
          <Spaghetti as="h2" id="contact-title" ghost={copy.titleGhost}>{copy.title}</Spaghetti>
          <p className="lead">{copy.text}</p>
          {hasChannels && (
            <div className="contact-channels">
              {whatsapp && (
                <a className="btn" href={whatsapp} target="_blank" rel="noopener noreferrer">
                  {copy.cta}
                </a>
              )}
              {icons.length > 0 && (
                <nav className="contact-icons" aria-label="Nous joindre">
                  {icons.map((icon) => (
                    <a key={icon.name} href={icon.href} aria-label={icon.label} title={icon.label} {...contactLinkTarget(icon)}>
                      <SocialIcon name={icon.name} size={22} />
                    </a>
                  ))}
                </nav>
              )}
            </div>
          )}
        </div>
        <div className="contact-formcol">
          <ContactForm whatsappHref={whatsapp} />
        </div>
      </div>
    </section>
  );
}

/**
 * CTA final (réf. carte E-Carnet) : la photo de la femme qui tend le spray se fond en dégradé dans une carte brun chocolat,
 * puis titre, texte, bouton et lien. Le spray 3D (brume) atterrit sur celui de la photo au défilement.
 */
export function FinalCta() {
  const copy = LANDING.finalCta;
  return (
    <section className="section cta-section" aria-labelledby="final-title">
      <div className="container">
        <div className="cta-card">
          <div className="cta-photo">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/stage/cta1.webp" alt={copy.photoAlt} width={1122} height={1402} loading="lazy" />
          </div>
          <div className="cta-body">
            <Spaghetti as="h2" id="final-title" ghost={copy.titleGhost}>{copy.title}</Spaghetti>
            <p className="lead">{copy.text}</p>
            <Link className="cta-btn" href={PUBLIC_ROUTES.shop}>
              {copy.primaryCta}
              <span aria-hidden="true">›</span>
            </Link>
            <Link className="cta-link" href="/?tri=nouveautes#boutique">
              {copy.secondaryCta}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
