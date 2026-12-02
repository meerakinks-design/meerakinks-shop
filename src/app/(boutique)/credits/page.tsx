import type { Metadata } from 'next';
import Link from 'next/link';
import { CREDITS } from '@/content/credits';
import { SEO } from '@/content/seo';
import { AKATECH_LOGO_SRC, AKATECH_URL } from '@/lib/constants/credits';
import { PUBLIC_ROUTES } from '@/lib/constants/routes';

// Page mince : pas dans le sitemap, pas indexée. Ne nomme que ce qui est confirmé : AKATech Studio a conçu le site web, le jeu et
// les images en 3D (textes dans src/content/credits.ts). Même largeur que la landing, voir src/styles/reading.css. Son logo (sans fond) est en grand à droite du bloc.
export const metadata: Metadata = { title: { absolute: SEO.credits.title }, description: SEO.credits.description, robots: { index: false, follow: true } };

export default function CreditsPage() {
  return (
    <article className="container reading-page credits-page" aria-labelledby="credits-title">
      <h1 id="credits-title">{CREDITS.title}</h1>
      <p className="lead">{CREDITS.lead}</p>
      <p className="lead">{CREDITS.intro}</p>

      <section className="reading-block credits-team" aria-labelledby="credits-team">
        <div className="credits-team-text">
          <h2 id="credits-team">{CREDITS.teamTitle}</h2>
          <p>{CREDITS.teamRole}</p>
          <p>{CREDITS.teamPlace}</p>
          <p>
            <a className="btn btn-quiet" href={AKATECH_URL} target="_blank" rel="noopener noreferrer">
              {CREDITS.visitCta}
              <span className="visually-hidden">{CREDITS.newTab}</span>
            </a>
          </p>
        </div>
        {/* Le logo d'AKATech Studio (fichier sans arrière-plan : public/brand), en grand, posé directement sur le beige de la page. Décoratif : le nom est dans le titre. */}
        {/* eslint-disable-next-line @next/next/no-img-element -- logo local, dimensions connues */}
        <img className="credits-team-logo" src={AKATECH_LOGO_SRC} alt="" width={512} height={512} decoding="async" draggable={false} />
      </section>

      {CREDITS.items.map((item) => (
        <section key={item.title} className="reading-block" aria-labelledby={`credits-${item.id}`}>
          <h2 id={`credits-${item.id}`}>{item.title}</h2>
          <p>{item.text}</p>
        </section>
      ))}

      <p className="reading-actions">
        <Link className="btn btn-quiet" href={PUBLIC_ROUTES.home}>
          {CREDITS.backCta}
        </Link>
      </p>
    </article>
  );
}
