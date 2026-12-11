import type { Metadata } from 'next';
import Link from 'next/link';
import Spaghetti from '@/components/shop/Spaghetti';
import { JsonLd } from '@/components/shop/JsonLd';
import { ABOUT } from '@/content/about';
import { SEO } from '@/content/seo';
import { PUBLIC_ROUTES } from '@/lib/constants/routes';
import { absoluteUrl } from '@/lib/shop/seo';
import { socialMetadata } from '@/lib/shop/social-meta';
import { founderJsonLd } from '@/lib/shop/structured-data';
import { BRAND_FACTS } from '@/content/about';
import { getPublicSettings } from '@/server/services/catalog.queries';

// Page dédiée « À propos » (avant : modal « Notre histoire »). Textes du PDF « Biographie » (src/content/about.ts), deux sections :
// « La fondatrice » avec le portrait, puis « Biographie de la marque » avec le flacon Mousse Kinky détouré (juste sous le titre)
// et le tableau couleur → besoin. Même largeur que la landing, voir src/styles/reading.css.
export const revalidate = 3600;
export const metadata: Metadata = {
  title: { absolute: SEO.about.title },
  description: SEO.about.description,
  alternates: { canonical: PUBLIC_ROUTES.about },
  ...socialMetadata({ title: SEO.about.title, description: SEO.about.description, path: PUBLIC_ROUTES.about }),
};

export default async function AboutPage() {
  const settings = await getPublicSettings();
  const copy = ABOUT;
  const url = absoluteUrl(PUBLIC_ROUTES.about);

  return (
    <article className="container reading-page about-page" aria-labelledby="about-title">
      <Spaghetti as="h1" id="about-title" ghost={copy.titleGhost}>{copy.title}</Spaghetti>

      <section className="about-split" aria-labelledby="about-founder">
        <Spaghetti as="h2" id="about-founder">{copy.founder.title}</Spaghetti>
        <figure className="about-figure about-figure-portrait">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={copy.founder.portrait.src} alt={copy.founder.portrait.alt} width={copy.founder.portrait.width} height={copy.founder.portrait.height} decoding="async" />
        </figure>
        <div className="about-text">
          <p className="about-lead">{copy.founder.lead}</p>
          {copy.founder.text.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>
      </section>

      <section className="reading-block about-split about-split-reverse" aria-labelledby="about-brand">
        <Spaghetti as="h2" id="about-brand">{copy.brand.title}</Spaghetti>
        <figure className="about-figure about-figure-cutout">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={copy.brand.image.src} alt={copy.brand.image.alt} width={copy.brand.image.width} height={copy.brand.image.height} loading="lazy" decoding="async" />
        </figure>
        <div className="about-text">
          <p className="about-lead">{copy.brand.lead}</p>
          {copy.brand.intro.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
          <table className="about-colors">
            <thead>
              <tr>
                <th scope="col">{copy.brand.colorsHead.color}</th>
                <th scope="col">{copy.brand.colorsHead.need}</th>
              </tr>
            </thead>
            <tbody>
              {copy.brand.colors.map((color) => (
                <tr key={color.id}>
                  <th scope="row">
                    <span className="about-swatch" data-color={color.id} aria-hidden="true" />
                    {color.name}
                  </th>
                  <td>{color.need}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {copy.brand.outro.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
          <p className="about-signature">{copy.brand.signature}</p>
        </div>
      </section>

      <p className="reading-actions">
        <Link className="btn btn-pill" href={PUBLIC_ROUTES.shop}>
          {copy.cta}
          <span aria-hidden="true">›</span>
        </Link>
      </p>

      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'AboutPage',
          name: SEO.about.title,
          ...(url ? { url } : {}),
          about: { '@type': 'Organization', name: settings.storeName },
          // La fondatrice, entité nommée reliée à la marque (qui a fondé Meëra Kinks ? Yappi Akouassi, en 2024).
          mainEntity: founderJsonLd({ name: BRAND_FACTS.founderName, jobTitle: 'Fondatrice', url, organizationName: settings.storeName }),
        }}
      />
    </article>
  );
}
