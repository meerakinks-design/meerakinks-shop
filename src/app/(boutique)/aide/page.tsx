import type { CSSProperties } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import Spaghetti from '@/components/shop/Spaghetti';
import { JsonLd } from '@/components/shop/JsonLd';
import { AIDE, deliveryZonesHelp } from '@/content/aide';
import { LANDING } from '@/content/landing';
import { SEO } from '@/content/seo';
import { PUBLIC_ROUTES } from '@/lib/constants/routes';
import { absoluteUrl } from '@/lib/shop/seo';
import { fill } from '@/lib/shop/template';
import { whatsappLink } from '@/lib/shop/whatsapp';
import { getPublicDelivery, getPublicSettings } from '@/server/services/catalog.queries';

// Page « Aide » : le parcours d'une commande (cartes qui se posent les unes sur les autres, comme la section « guide » de la
// landing) puis l'organisation des livraisons. La section « Organisation des livraisons » porte l'ancre #organisation-des-livraisons :
// c'est là que mène « En savoir plus » dans le panier. Acompte et délais viennent des réglages (src/content/aide.ts).
export const revalidate = 3600;
export const metadata: Metadata = { title: { absolute: SEO.help.title }, description: SEO.help.description, alternates: { canonical: PUBLIC_ROUTES.help } };

export default async function HelpPage() {
  const [settings, delivery] = await Promise.all([getPublicSettings(), getPublicDelivery()]);
  const zones = deliveryZonesHelp(settings.depositAmount, delivery.summary);
  const copy = AIDE;
  const url = absoluteUrl(PUBLIC_ROUTES.help);
  const askLink = whatsappLink(settings.whatsappNumber, fill(LANDING.contact.whatsappMessage, { storeName: settings.storeName }));

  return (
    <article className="container reading-page aide-page" aria-labelledby="aide-title">
      <Spaghetti as="h1" id="aide-title" ghost={copy.titleGhost}>{copy.title}</Spaghetti>
      <p className="lead">{copy.lead}</p>

      <section id={copy.journey.id} className="aide-journey" aria-labelledby="aide-journey-title">
        <Spaghetti as="h2" id="aide-journey-title" ghost={copy.journey.titleGhost}>{copy.journey.title}</Spaghetti>
        <p className="aide-intro">{copy.journey.intro}</p>
        <ol className="why-steps aide-steps" role="list">
          {copy.journey.steps.map((step, index) => (
            <li key={step.title} className="why-step" style={{ '--i': index } as CSSProperties}>
              <h3 className="why-step-tab">
                <span className="why-step-dot" aria-hidden="true" />
                <span className="why-step-title">{step.title}</span>
                <span className="why-step-dot" aria-hidden="true" />
              </h3>
              <div className="why-step-card">
                <span className="why-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                <p>{step.text}</p>
                {step.items.length > 0 && (
                  <ul className="aide-list">
                    {step.items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                )}
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section id={copy.delivery.id} className="reading-block aide-delivery" aria-labelledby="aide-delivery-title">
        <Spaghetti as="h2" id="aide-delivery-title" ghost={copy.delivery.titleGhost}>{copy.delivery.title}</Spaghetti>
        <p className="aide-intro">{copy.delivery.intro}</p>
        <div className="aide-zones">
          {zones.map((zone) => (
            <article key={zone.type} className="aide-zone" aria-labelledby={`aide-zone-${zone.type}`}>
              <h3 id={`aide-zone-${zone.type}`}>{zone.title}</h3>
              <dl className="aide-zone-facts">
                <div>
                  <dt>{copy.delivery.paymentLabel}</dt>
                  <dd>{zone.payment}</dd>
                </div>
                <div>
                  <dt>{copy.delivery.feeLabel}</dt>
                  <dd>{zone.fee}</dd>
                </div>
                <div>
                  <dt>{copy.delivery.delayLabel}</dt>
                  <dd>{zone.delay}</dd>
                </div>
              </dl>
              <p className="aide-zone-steps-title">{copy.delivery.stepsLabel}</p>
              <ol className="aide-zone-steps">
                {zone.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </article>
          ))}
        </div>

        <div className="aide-services">
          <h3>{copy.delivery.services.title}</h3>
          <p>{copy.delivery.services.text}</p>
          <ul className="aide-service-list">
            {copy.delivery.services.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <p className="help-text">{copy.delivery.services.note}</p>
        </div>
      </section>

      <p className="reading-actions">
        <Link className="btn btn-pill" href={PUBLIC_ROUTES.shop}>
          {copy.delivery.back}
          <span aria-hidden="true">›</span>
        </Link>
        {askLink && (
          <a className="btn btn-quiet" href={askLink} target="_blank" rel="noopener noreferrer">
            {copy.delivery.cta}
          </a>
        )}
      </p>

      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'WebPage',
          name: SEO.help.title,
          description: SEO.help.description,
          ...(url ? { url } : {}),
        }}
      />
    </article>
  );
}
