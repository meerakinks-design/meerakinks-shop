import { embedUrl, type VideoContext, type VideoLink } from '@/lib/video-link';

interface EmbedFrameProps {
  link: VideoLink;
  title: string;
  mode?: VideoContext;
}

/**
 * Vidéo d'une plateforme (YouTube, TikTok, Facebook, Instagram, Vimeo) lue dans un cadre. Le format suit celui de la vidéo : large (16/9) ou vertical
 * (9/16, TikTok, Reels, Shorts). Le cadre est isolé (`sandbox`) : il peut lire la vidéo et ouvrir un lien dans un nouvel onglet, rien d'autre.
 * Il ne se charge que lorsqu'il approche de l'écran (`loading="lazy"`).
 */
export function EmbedFrame({ link, title, mode = 'usage' }: EmbedFrameProps) {
  const src = embedUrl(link, mode);
  if (!src) return null;
  return (
    <div className={`embed-frame embed-${link.orientation}`}>
      <iframe
        src={src}
        title={title}
        loading="lazy"
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen; clipboard-write"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox"
      />
    </div>
  );
}
