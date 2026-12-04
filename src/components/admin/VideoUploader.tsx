'use client';

import { useState } from 'react';
import { adminApi } from '@/lib/admin-api';
import { uploadMediaWithProgress } from '@/lib/cloudinary-client';
import { ALLOWED_VIDEO_TYPES, MAX_VIDEO_BYTES, type UploadKind } from '@/lib/constants/images';
import { VideoDropZone } from './VideoDropZone';
import { VideoLinkField, type CheckedVideoLink } from './VideoLinkField';
import { VideoPreview, videoSourceLabel } from './VideoPreview';

/** `publicId` : l'identifiant Cloudinary d'un fichier envoyé ; null pour un lien collé (YouTube, TikTok, Facebook…), qui n'est hébergé nulle part chez nous. */
export interface UploadedVideo {
  url: string;
  publicId: string | null;
}

interface VideoUploaderProps {
  value: UploadedVideo | null;
  onChange: (value: UploadedVideo | null) => void;
  /** Dossier Cloudinary : « video » (vidéos d'utilisation) ou « hero-video » (héro). */
  kind?: Extract<UploadKind, 'video' | 'hero-video'>;
  legend?: string;
  help?: string;
}

type Status = { kind: 'idle' } | { kind: 'uploading'; percent: number; name: string } | { kind: 'success'; name: string } | { kind: 'linked'; label: string } | { kind: 'error'; message: string };

const isAllowed = (type: string) => (ALLOWED_VIDEO_TYPES as readonly string[]).includes(type);
const megabytes = (bytes: number) => `${Math.max(1, Math.round(bytes / (1024 * 1024)))} Mo`;

/**
 * Vidéo d'un produit, de deux façons : (1) glisser-déposer un fichier (ou le choisir), envoyé directement chez Cloudinary avec trois états bien visibles :
 * envoi en cours (pourcentage), « envoyée » (succès) et erreur (format, taille, réseau, service) avec la possibilité de réessayer ; (2) coller le lien d'une
 * vidéo YouTube, TikTok, Facebook, Instagram, Vimeo ou d'un fichier direct, lue sur le site dans un cadre. L'enregistrement se fait avec le formulaire
 * qui contient ce champ.
 */
export function VideoUploader({ value, onChange, kind = 'video', legend = 'Vidéo d’utilisation', help }: VideoUploaderProps) {
  const context = kind === 'hero-video' ? 'hero' : 'usage';
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const [incoming, setIncoming] = useState<{ text: string; nonce: number } | null>(null);
  const uploading = status.kind === 'uploading';

  async function handleFile(file: File) {
    if (!isAllowed(file.type)) {
      setStatus({ kind: 'error', message: `« ${file.name} » : format refusé (MP4, WebM ou MOV uniquement).` });
      return;
    }
    if (file.size > MAX_VIDEO_BYTES) {
      setStatus({ kind: 'error', message: `« ${file.name} » fait ${megabytes(file.size)} : 100 Mo maximum. Raccourcis la vidéo ou réduis sa qualité.` });
      return;
    }
    setStatus({ kind: 'uploading', percent: 0, name: file.name });
    const signature = await adminApi.uploads.sign(kind);
    if (!signature.ok) {
      setStatus({ kind: 'error', message: signature.error.message });
      return;
    }
    const uploaded = await uploadMediaWithProgress(file, signature.data, (percent) => setStatus({ kind: 'uploading', percent, name: file.name }));
    if (!uploaded.ok) {
      setStatus({ kind: 'error', message: uploaded.error.message });
      return;
    }
    onChange(uploaded.data);
    setStatus({ kind: 'success', name: file.name });
  }

  function handleLink(link: CheckedVideoLink) {
    onChange({ url: link.url, publicId: null });
    setStatus({ kind: 'linked', label: link.providerLabel });
  }

  return (
    <fieldset className="field video-uploader">
      <legend>{legend}</legend>
      <p className="help-text">{help ?? 'Dépose un fichier (MP4, WebM ou MOV, 100 Mo maximum, quelques secondes suffisent) ou colle le lien d’une vidéo TikTok, YouTube, Facebook…'}</p>

      {value && (
        <div className="video-preview">
          <span className="badge badge-muted">{videoSourceLabel(value.url, context)}</span>
          <VideoPreview url={value.url} />
          <button type="button" className="btn btn-quiet" disabled={uploading} onClick={() => { onChange(null); setStatus({ kind: 'idle' }); }}>
            Retirer la vidéo
          </button>
        </div>
      )}

      <VideoDropZone
        accept={ALLOWED_VIDEO_TYPES.join(',')}
        disabled={uploading}
        onFile={(file) => void handleFile(file)}
        onText={(text) => setIncoming({ text, nonce: Date.now() })}
        title={uploading ? 'Envoi en cours…' : value ? 'Remplacer par une autre vidéo' : 'Déposer une vidéo'}
        hint="MP4, WebM ou MOV · 100 Mo maximum"
      />
      <VideoLinkField context={context} disabled={uploading} onLink={handleLink} incoming={incoming} />

      <div aria-live="polite">
        {status.kind === 'uploading' && (
          <div className="upload-progress" role="status">
            <progress max={100} value={status.percent} aria-label={`Envoi de ${status.name}`} />
            <span>{status.percent} % — ne ferme pas la page.</span>
          </div>
        )}
        {status.kind === 'success' && (
          <p className="help-text upload-success" role="status">
            ✓ Vidéo envoyée : « {status.name} ». Pense à enregistrer pour la publier sur le site.
          </p>
        )}
        {status.kind === 'linked' && (
          <p className="help-text upload-success" role="status">
            ✓ Lien {status.label} ajouté : la vidéo sera lue sur le site. Pense à enregistrer.
          </p>
        )}
        {status.kind === 'error' && (
          <p className="field-error" role="alert">
            {status.message} Réessaie.
          </p>
        )}
      </div>
    </fieldset>
  );
}
