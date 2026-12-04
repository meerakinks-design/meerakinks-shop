// Liens vidéo collés par la vendeuse (YouTube, TikTok, Facebook, Instagram, Vimeo, ou un fichier vidéo direct) : fonctions pures, sans réseau.
//
// Ce fichier fait trois choses : (1) reconnaître un lien et en tirer l'identifiant de la vidéo ; (2) en faire une adresse « à intégrer »
// (iframe) pour la fiche produit ou pour l'accueil ; (3) dire si un lien est trop court pour être lu sans le suivre (TikTok vm.tiktok.com).
// Seules les plateformes de la liste sont acceptées : on n'intègre jamais une page quelconque. Un fichier .mp4/.webm/.mov en https est lu
// par le lecteur du navigateur. Rien n'est enregistré ici : la base garde le lien dans `usageVideoUrl` / `HeroMedia.url`.

export const VIDEO_PROVIDERS = ['youtube', 'tiktok', 'facebook', 'instagram', 'vimeo', 'file'] as const;
export type VideoProvider = (typeof VIDEO_PROVIDERS)[number];

export const VIDEO_PROVIDER_LABELS: Record<VideoProvider, string> = {
  youtube: 'YouTube',
  tiktok: 'TikTok',
  facebook: 'Facebook',
  instagram: 'Instagram',
  vimeo: 'Vimeo',
  file: 'Fichier vidéo',
};

export type VideoOrientation = 'portrait' | 'landscape';

export interface VideoLink {
  provider: VideoProvider;
  /** Adresse nettoyée (sans suivi publicitaire), celle qui est enregistrée. */
  url: string;
  /** Identifiant de la vidéo chez la plateforme (ou empreinte de l'adresse pour Facebook et les fichiers). */
  id: string;
  /** Format de l'image : une vidéo verticale (TikTok, Reels, Shorts) n'est pas affichée comme une vidéo large. */
  orientation: VideoOrientation;
}

export type VideoLinkError = 'empty' | 'invalid' | 'insecure' | 'unsupported' | 'short' | 'hero';
export type VideoLinkParse = { ok: true; link: VideoLink } | { ok: false; error: VideoLinkError; message: string };

export type VideoContext = 'usage' | 'hero';

/** Sur l'accueil la vidéo démarre seule, sans son, en boucle : Instagram ne sait pas le faire, il est refusé là. */
export const HERO_PROVIDERS: readonly VideoProvider[] = ['youtube', 'tiktok', 'facebook', 'vimeo', 'file'];

export const VIDEO_LINK_HELP = 'YouTube, TikTok, Facebook, Instagram, Vimeo, ou un lien direct vers un fichier .mp4 / .webm / .mov. La vidéo doit être publique.';

const MESSAGES: Record<VideoLinkError, string> = {
  empty: 'Colle le lien de la vidéo.',
  invalid: 'Ce lien n’est pas une adresse valide. Copie-le en entier depuis la barre d’adresse ou le bouton Partager.',
  insecure: 'Le lien doit commencer par https://.',
  unsupported: `Ce lien n’est pas pris en charge. ${VIDEO_LINK_HELP}`,
  short: 'Ce lien TikTok est un lien court : il doit d’abord être ouvert pour retrouver la vidéo.',
  hero: 'Instagram ne peut pas démarrer tout seul sur l’accueil. Utilise YouTube, TikTok, Facebook, Vimeo ou un fichier vidéo.',
};

const fail = (error: VideoLinkError): VideoLinkParse => ({ ok: false, error, message: MESSAGES[error] });

/** Empreinte courte et stable d'un texte (pour identifier un lien sans identifiant de vidéo). Pas de secret : seulement de quoi distinguer deux liens. */
function fingerprint(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36);
}

const hostOf = (url: URL): string => url.hostname.toLowerCase().replace(/^(www|m|mobile|web|music)\./, '');
const isHost = (host: string, ...names: string[]): boolean => names.some((name) => host === name || host.endsWith(`.${name}`));

const YOUTUBE_ID = /^[\w-]{11}$/;
const FILE_EXTENSION = /\.(mp4|webm|mov|m4v|ogv)$/i;

function parseYouTube(url: URL, host: string): VideoLink | null {
  let id: string | null = null;
  let shorts = false;
  if (host === 'youtu.be') id = url.pathname.split('/')[1] ?? null;
  else {
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts[0] === 'watch') id = url.searchParams.get('v');
    else if (parts[0] === 'shorts') {
      id = parts[1] ?? null;
      shorts = true;
    } else if (parts[0] === 'embed' || parts[0] === 'live' || parts[0] === 'v') id = parts[1] ?? null;
  }
  if (!id || !YOUTUBE_ID.test(id)) return null;
  return { provider: 'youtube', id, orientation: shorts ? 'portrait' : 'landscape', url: shorts ? `https://www.youtube.com/shorts/${id}` : `https://www.youtube.com/watch?v=${id}` };
}

/** Lien court TikTok (vm.tiktok.com/xxxx, vt.tiktok.com/xxxx, tiktok.com/t/xxxx) : l'identifiant n'est pas dans l'adresse. */
export function isTikTokShortLink(raw: string): boolean {
  try {
    const url = new URL(raw.trim());
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'vm.tiktok.com' || host === 'vt.tiktok.com') return url.pathname.length > 1;
    return host === 'tiktok.com' && /^\/t\/[\w-]+/.test(url.pathname);
  } catch {
    return false;
  }
}

function parseTikTok(url: URL): VideoLink | null {
  const match = /\/(?:video|embed\/v2|player\/v1|v)\/(\d{8,25})/.exec(url.pathname);
  if (!match) return null;
  const id = match[1]!;
  const user = /^\/(@[\w.-]+)\/video\//.exec(url.pathname)?.[1];
  return { provider: 'tiktok', id, orientation: 'portrait', url: user ? `https://www.tiktok.com/${user}/video/${id}` : `https://www.tiktok.com/embed/v2/${id}` };
}

const FACEBOOK_TRACKING = /^(fbclid|mibextid|rdid|sfnsn|_rdr|__cft__|__tn__|ref|refsrc)$/i;

function parseFacebook(url: URL, host: string): VideoLink | null {
  const path = url.pathname;
  const isShort = host === 'fb.watch' && path.length > 1;
  const looksLikeVideo = /\/(watch|reel|reels|videos|share\/(v|r))(\/|$)/.test(path) || url.searchParams.has('v');
  if (!isShort && !looksLikeVideo) return null;
  const clean = new URL(url.toString());
  clean.protocol = 'https:';
  clean.hash = '';
  for (const key of [...clean.searchParams.keys()]) if (FACEBOOK_TRACKING.test(key)) clean.searchParams.delete(key);
  const portrait = /\/(reel|reels|share\/r)(\/|$)/.test(path);
  return { provider: 'facebook', id: fingerprint(`${clean.hostname}${clean.pathname}${clean.search}`), orientation: portrait ? 'portrait' : 'landscape', url: clean.toString() };
}

function parseInstagram(url: URL): VideoLink | null {
  const match = /^\/(?:[\w.]+\/)?(reel|reels|p|tv)\/([\w-]+)/.exec(url.pathname);
  if (!match) return null;
  const type = match[1] === 'reels' ? 'reel' : match[1]!;
  return { provider: 'instagram', id: match[2]!, orientation: 'portrait', url: `https://www.instagram.com/${type}/${match[2]}/` };
}

function parseVimeo(url: URL, host: string): VideoLink | null {
  const parts = url.pathname.split('/').filter(Boolean);
  const numeric = host === 'player.vimeo.com' ? (parts[0] === 'video' ? parts[1] : undefined) : parts.find((part) => /^\d{5,}$/.test(part));
  if (!numeric || !/^\d{5,}$/.test(numeric)) return null;
  const hash = host === 'player.vimeo.com' ? url.searchParams.get('h') : parts[parts.indexOf(numeric) + 1];
  const withHash = hash && /^[a-f0-9]{6,}$/i.test(hash) ? hash : null;
  return { provider: 'vimeo', id: withHash ? `${numeric}/${withHash}` : numeric, orientation: 'landscape', url: `https://vimeo.com/${numeric}${withHash ? `/${withHash}` : ''}` };
}

/**
 * Lit un lien collé. `context: 'hero'` refuse ce qui ne peut pas démarrer seul sur l'accueil. Un lien court TikTok est signalé (`error: 'short'`) :
 * c'est le serveur qui le suit (resolveVideoLink) avant d'enregistrer.
 */
export function parseVideoLink(raw: string, context: VideoContext = 'usage'): VideoLinkParse {
  const text = raw.trim();
  if (!text) return fail('empty');
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
  } catch {
    return fail('invalid');
  }
  if (url.protocol === 'http:') return fail('insecure');
  if (url.protocol !== 'https:') return fail('invalid');
  if (url.username || url.password) return fail('invalid');

  const host = hostOf(url);
  let link: VideoLink | null = null;
  if (isHost(host, 'youtube.com', 'youtube-nocookie.com') || host === 'youtu.be') link = parseYouTube(url, host);
  else if (isHost(host, 'tiktok.com')) {
    if (isTikTokShortLink(url.toString())) return fail('short');
    link = parseTikTok(url);
  } else if (isHost(host, 'facebook.com', 'fb.watch', 'fb.com')) link = parseFacebook(url, host);
  else if (isHost(host, 'instagram.com')) link = parseInstagram(url);
  else if (isHost(host, 'vimeo.com')) link = parseVimeo(url, host);
  else if (FILE_EXTENSION.test(url.pathname)) link = { provider: 'file', id: fingerprint(url.toString()), orientation: 'landscape', url: url.toString() };

  if (!link) return fail('unsupported');
  if (context === 'hero' && !HERO_PROVIDERS.includes(link.provider)) return fail('hero');
  return { ok: true, link };
}

/**
 * Adresse à intégrer (iframe). `hero` : lecture automatique, sans son, en boucle, sans commandes (comme la vidéo Cloudinary de l'accueil).
 * Un fichier vidéo n'est pas intégré : il est lu par le lecteur du navigateur (null).
 */
export function embedUrl(link: VideoLink, mode: VideoContext = 'usage'): string | null {
  const hero = mode === 'hero';
  switch (link.provider) {
    case 'youtube': {
      const base = `https://www.youtube-nocookie.com/embed/${link.id}`;
      const params = hero
        ? `autoplay=1&mute=1&loop=1&playlist=${link.id}&controls=0&disablekb=1&playsinline=1&rel=0&modestbranding=1&iv_load_policy=3`
        : 'playsinline=1&rel=0&modestbranding=1';
      return `${base}?${params}`;
    }
    case 'tiktok': {
      const params = hero
        ? 'autoplay=1&muted=1&loop=1&controls=0&progress_bar=0&play_button=0&volume_control=0&fullscreen_button=0&timestamp=0&music_info=0&description=0&rel=0&native_context_menu=0&closed_caption=0'
        : 'music_info=1&description=1&rel=0';
      return `https://www.tiktok.com/player/v1/${link.id}?${params}`;
    }
    case 'facebook': {
      const params = `href=${encodeURIComponent(link.url)}&show_text=false&width=560${hero ? '&autoplay=true&muted=true' : ''}`;
      return `https://www.facebook.com/plugins/video.php?${params}`;
    }
    case 'instagram':
      return `https://www.instagram.com/${link.url.split('/')[3]}/${link.id}/embed/`;
    case 'vimeo': {
      const [numeric, hash] = link.id.split('/');
      const params = [hero ? 'autoplay=1&muted=1&loop=1&background=1' : 'playsinline=1', hash ? `h=${hash}` : ''].filter(Boolean).join('&');
      return `https://player.vimeo.com/video/${numeric}?${params}`;
    }
    case 'file':
      return null;
  }
}

/** Le lien enregistré, s'il faut l'intégrer (iframe) ; null pour une vidéo Cloudinary ou un fichier vidéo : le lecteur du navigateur s'en charge. */
export function embeddedVideo(url: string | null | undefined, context: VideoContext = 'usage'): VideoLink | null {
  if (!url) return null;
  const parsed = parseVideoLink(url, context);
  return parsed.ok && parsed.link.provider !== 'file' ? parsed.link : null;
}

/** Identifiant unique d'un lien dans la liste des médias de l'accueil (la colonne `publicId` est unique et réservée aux fichiers Cloudinary). */
export const LINK_PUBLIC_ID_PREFIX = 'link:';
export const linkPublicId = (link: VideoLink): string => `${LINK_PUBLIC_ID_PREFIX}${link.provider}:${link.id}`.slice(0, 200);
export const isLinkPublicId = (publicId: string | null | undefined): boolean => !!publicId && publicId.startsWith(LINK_PUBLIC_ID_PREFIX);
