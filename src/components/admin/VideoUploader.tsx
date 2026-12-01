'use client';

import { useId, useState, type ChangeEvent } from 'react';
import { adminApi } from '@/lib/admin-api';
import { uploadMediaWithProgress } from '@/lib/cloudinary-client';
import { cloudinaryVideoPoster, cloudinaryVideoSrc } from '@/lib/cloudinary-url';
import { ALLOWED_VIDEO_TYPES, MAX_VIDEO_BYTES, type UploadKind } from '@/lib/constants/images';

export interface UploadedVideo {
  url: string;
  publicId: string;
}

interface VideoUploaderProps {
  value: UploadedVideo | null;
  onChange: (value: UploadedVideo | null) => void;
  /** Dossier Cloudinary : « video » (vidéos d'utilisation) ou « hero-video » (héro). */
  kind?: Extract<UploadKind, 'video' | 'hero-video'>;
  legend?: string;
  help?: string;
}

type Status = { kind: 'idle' } | { kind: 'uploading'; percent: number; name: string } | { kind: 'success'; name: string } | { kind: 'error'; message: string };

const isAllowed = (type: string) => (ALLOWED_VIDEO_TYPES as readonly string[]).includes(type);
const megabytes = (bytes: number) => `${Math.max(1, Math.round(bytes / (1024 * 1024)))} Mo`;

/**
 * Envoi d'une vidéo courte directement chez Cloudinary, avec trois états bien visibles : envoi en cours (pourcentage), « envoyée » (succès) et
 * erreur (format, taille, réseau, service) avec la possibilité de réessayer. L'enregistrement se fait avec le formulaire qui contient ce champ.
 */
export function VideoUploader({ value, onChange, kind = 'video', legend = 'Vidéo d’utilisation', help }: VideoUploaderProps) {
  const inputId = useId();
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const uploading = status.kind === 'uploading';

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = ''; // permet de re-choisir le même fichier
    if (!file) return;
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

  return (
    <fieldset className="field video-uploader">
      <legend>{legend}</legend>
      <p className="help-text">{help ?? 'MP4, WebM ou MOV, 100 Mo maximum. Une vidéo courte (quelques secondes) suffit. Elle est envoyée directement chez Cloudinary.'}</p>

      {value && (
        <div className="video-preview">
          {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
          <video controls playsInline preload="metadata" poster={cloudinaryVideoPoster(value.url, 480)} src={cloudinaryVideoSrc(value.url, 480)} />
          <button type="button" className="btn btn-quiet" disabled={uploading} onClick={() => { onChange(null); setStatus({ kind: 'idle' }); }}>
            Retirer la vidéo
          </button>
        </div>
      )}

      <div>
        <label className={`btn btn-quiet file-button${uploading ? ' is-busy' : ''}`} htmlFor={inputId}>
          {uploading ? 'Envoi en cours…' : value ? 'Remplacer la vidéo' : 'Ajouter une vidéo'}
        </label>
        <input id={inputId} className="visually-hidden" type="file" accept={ALLOWED_VIDEO_TYPES.join(',')} disabled={uploading} onChange={handleFile} />
      </div>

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
        {status.kind === 'error' && (
          <p className="field-error" role="alert">
            {status.message} Réessaie.
          </p>
        )}
      </div>
    </fieldset>
  );
}
