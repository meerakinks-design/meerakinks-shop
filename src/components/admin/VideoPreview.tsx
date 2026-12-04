import { cloudinaryVideoPoster, cloudinaryVideoSrc } from '@/lib/cloudinary-url';
import { EmbedFrame } from '@/components/shop/EmbedFrame';
import { embeddedVideo, parseVideoLink, VIDEO_PROVIDER_LABELS, type VideoContext } from '@/lib/video-link';

/** D'où vient la vidéo, en mot simple : « YouTube », « TikTok »… ou « Fichier envoyé » pour une vidéo déposée chez Cloudinary. */
export function videoSourceLabel(url: string, context: VideoContext = 'usage'): string {
  const parsed = parseVideoLink(url, context);
  if (parsed.ok) return VIDEO_PROVIDER_LABELS[parsed.link.provider];
  return url.includes('/video/upload/') ? 'Fichier envoyé' : 'Vidéo';
}

/** Aperçu d'une vidéo dans le back-office : cadre de la plateforme (lien collé) ou lecteur du navigateur (fichier envoyé ou lien direct). */
export function VideoPreview({ url, width = 480, muted = false, title = 'Aperçu de la vidéo' }: { url: string; width?: number; muted?: boolean; title?: string }) {
  const link = embeddedVideo(url);
  if (link) return <EmbedFrame link={link} title={title} />;
  const ours = url.includes('/video/upload/');
  return (
    // eslint-disable-next-line jsx-a11y/media-has-caption
    <video controls playsInline preload="metadata" muted={muted} poster={ours ? cloudinaryVideoPoster(url, width) : undefined} src={cloudinaryVideoSrc(url, width)} />
  );
}
