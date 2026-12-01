import { buildLlmsTxt } from '@/lib/shop/llms-txt';
import { buildContactLinks } from '@/lib/shop/socials';
import { getPublicSettings } from '@/server/services/catalog.queries';

// /llms.txt : présentation de la marque pour les assistants IA (format llmstxt.org). Le texte est construit dans src/lib/shop/llms-txt.ts
// à partir des mêmes sources que le site ; les liens utilisent NEXT_PUBLIC_SITE_URL (la même variable que les métadonnées du site) et les
// moyens de contact sont ceux déjà affichés dans le pied de page : aucun lien fabriqué. Régénéré toutes les heures.
export const revalidate = 3600;

export async function GET() {
  const settings = await getPublicSettings();
  const body = buildLlmsTxt({
    siteUrl: process.env.NEXT_PUBLIC_SITE_URL,
    depositAmount: settings.depositAmount,
    contacts: buildContactLinks(settings).map(({ name, label, href }) => ({ name, label, href })),
  });
  return new Response(body, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400',
    },
  });
}
