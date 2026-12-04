import { z } from 'zod';
import { VIDEO_PROVIDER_LABELS } from '@/lib/video-link';
import { requireAdminApi } from '@/server/auth/guards';
import { assertSameOrigin, jsonOk, readJson, withApi } from '@/server/http';
import { resolveVideoLink } from '@/server/integrations/video-link';

export const dynamic = 'force-dynamic';

const inputSchema = z.object({ url: z.string().trim().min(1, 'Colle le lien de la vidéo.').max(500, 'Lien trop long.'), context: z.enum(['usage', 'hero']) }).strict();

/**
 * Vérifie un lien vidéo collé dans l'admin (YouTube, TikTok, Facebook, Instagram, Vimeo, fichier vidéo) et rend son adresse définitive, de quoi
 * l'aperçu avant enregistrement. Rien n'est enregistré ici : l'enregistrement se fait avec le formulaire (produit) ou l'écran Héro.
 */
export const POST = withApi(async (request) => {
  assertSameOrigin(request);
  await requireAdminApi();
  const input = inputSchema.parse(await readJson(request));
  const link = await resolveVideoLink(input.url, input.context);
  return jsonOk({ url: link.url, provider: link.provider, providerLabel: VIDEO_PROVIDER_LABELS[link.provider], orientation: link.orientation });
});
