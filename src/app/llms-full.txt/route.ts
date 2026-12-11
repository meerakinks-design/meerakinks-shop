import { buildLlmsFullTxt } from '@/lib/shop/llms-full-txt';
import { buildContactLinks } from '@/lib/shop/socials';
import { getPublicSettings } from '@/server/services/catalog.queries';

// /llms-full.txt : version détaillée de /llms.txt (fiches complètes des soins, FAQ, biographie) pour les assistants IA. Même contenu que
// le site, construit dans src/lib/shop/llms-full-txt.ts ; mêmes liens et mêmes contacts que /llms.txt. Régénéré toutes les heures.
export const revalidate = 3600;

export async function GET() {
  const settings = await getPublicSettings();
  const body = buildLlmsFullTxt({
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
