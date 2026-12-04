import type { Metadata } from 'next';
import { NewsletterTokenAction } from '@/components/shop/NewsletterTokenAction';
import { NEWSLETTER_TEXT } from '@/content/newsletter';
import { NEWSLETTER_TOKEN_PATTERN } from '@/lib/constants/newsletter';
import { inspectToken } from '@/server/services/newsletter.service';

// Le lien de l'e-mail mène ici ; le jeton est lu côté serveur (sans rien modifier) pour afficher le bon message. Jamais indexée.
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: NEWSLETTER_TEXT.unsubscribePage.title, robots: { index: false, follow: false } };

export default async function NewsletterPage({ searchParams }: { searchParams: { token?: string | string[] } }) {
  const raw = Array.isArray(searchParams.token) ? searchParams.token[0] : searchParams.token;
  const token = raw && NEWSLETTER_TOKEN_PATTERN.test(raw) ? raw : null;
  const state = token ? await inspectToken(token) : 'INVALID';

  return (
    <article className="container reading-page newsletter-page" aria-labelledby="newsletter-title">
      <h1 id="newsletter-title">{NEWSLETTER_TEXT.unsubscribePage.title}</h1>
      <p className="lead">{NEWSLETTER_TEXT.unsubscribePage.intro}</p>
      <NewsletterTokenAction token={token ?? ''} mode="unsubscribe" initial={state} />
    </article>
  );
}
