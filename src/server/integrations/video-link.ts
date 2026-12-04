import { HttpError } from '@/server/http';
import { parseVideoLink, type VideoContext, type VideoLink } from '@/lib/video-link';

/** Les liens courts TikTok (vm.tiktok.com/…, vt.tiktok.com/…, tiktok.com/t/…) ne contiennent pas l'identifiant de la vidéo : on les suit jusqu'à la vraie adresse. */
const MAX_HOPS = 5;
const TIMEOUT_MS = 6000;
const isTikTokHost = (host: string): boolean => host === 'tiktok.com' || host.endsWith('.tiktok.com');

const unreadable = () =>
  new HttpError(422, 'VALIDATION_ERROR', 'Ce lien TikTok court n’a pas pu être ouvert. Ouvre la vidéo dans TikTok, copie le lien complet depuis la barre d’adresse (…/video/123…) et colle-le ici.');

/**
 * Vérifie un lien collé et rend son adresse définitive. Un lien court TikTok est suivi, mais SEULEMENT vers des adresses tiktok.com : aucune autre
 * adresse n'est jamais appelée depuis le serveur (pas de requête vers un site choisi par le visiteur). Les autres liens sont lus sans aucun appel réseau.
 */
export async function resolveVideoLink(raw: string, context: VideoContext): Promise<VideoLink> {
  const first = parseVideoLink(raw, context);
  if (first.ok) return first.link;
  if (first.error !== 'short') throw new HttpError(422, 'VALIDATION_ERROR', first.message);

  let current: URL;
  try {
    current = new URL(raw.trim());
  } catch {
    throw unreadable();
  }
  for (let hop = 0; hop < MAX_HOPS; hop += 1) {
    if (current.protocol !== 'https:' || !isTikTokHost(current.hostname.toLowerCase())) throw unreadable();
    let response: Response;
    try {
      response = await fetch(current, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { 'user-agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36', accept: 'text/html' },
      });
    } catch {
      throw unreadable();
    }
    const location = response.headers.get('location');
    void response.body?.cancel().catch(() => undefined);
    if (response.status < 300 || response.status >= 400 || !location) throw unreadable();
    try {
      current = new URL(location, current);
    } catch {
      throw unreadable();
    }
    const parsed = parseVideoLink(current.toString(), context);
    if (parsed.ok) return parsed.link;
  }
  throw unreadable();
}
