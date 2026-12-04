'use client';

import { useEffect, useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import { adminApi } from '@/lib/admin-api';
import { uploadMediaWithProgress } from '@/lib/cloudinary-client';
import { cloudinaryResponsive } from '@/lib/cloudinary-url';
import { ALLOWED_IMAGE_TYPES, ALLOWED_VIDEO_TYPES, MAX_HERO_MEDIA, MAX_IMAGE_BYTES, MAX_VIDEO_BYTES } from '@/lib/constants/images';
import { VideoDropZone } from './VideoDropZone';
import { VideoLinkField, type CheckedVideoLink } from './VideoLinkField';
import { VideoPreview, videoSourceLabel } from './VideoPreview';
import { DEFAULT_HERO_POSTER, HERO_STATUS_LABELS, heroMediaStatus, type HeroMediaKindValue, type HeroMediaStatus } from '@/lib/shop/hero-media';

export interface HeroMediaItem {
  id: string;
  kind: HeroMediaKindValue;
  url: string;
  alt: string;
  label: string;
  isActive: boolean;
  /** « AAAA-MM-JJ » ou vide. */
  startsOn: string;
  endsOn: string;
  startsOnIso: string | null;
  endsOnIso: string | null;
}

const ACCEPT = [...ALLOWED_IMAGE_TYPES, ...ALLOWED_VIDEO_TYPES].join(',');
const isVideo = (type: string) => (ALLOWED_VIDEO_TYPES as readonly string[]).includes(type);
const isImage = (type: string) => (ALLOWED_IMAGE_TYPES as readonly string[]).includes(type);
const BADGE: Record<HeroMediaStatus, string> = { live: 'badge-ok', scheduled: 'badge-warn', ended: 'badge-muted', off: 'badge-muted' };

type UploadState = { kind: 'idle' } | { kind: 'uploading'; percent: number; name: string } | { kind: 'success'; text: string } | { kind: 'error'; text: string };

/**
 * Écran « Héro (accueil) » : la vendeuse dépose une image, un GIF ou une courte vidéo pour un événement (Noël, Saint-Valentin, Nouvel An…),
 * choisit les dates et l'affiche. L'affiche d'origine reste toujours là : elle s'affiche quand aucun média n'est en cours.
 */
export function HeroManager({ items }: { items: HeroMediaItem[] }) {
  const router = useRouter();
  const labelId = useId();
  const [eventName, setEventName] = useState('');
  const [state, setState] = useState<UploadState>({ kind: 'idle' });
  const uploading = state.kind === 'uploading';
  const full = items.length >= MAX_HERO_MEDIA;

  const [incoming, setIncoming] = useState<{ text: string; nonce: number } | null>(null);

  async function handleLink(link: CheckedVideoLink) {
    const label = eventName.trim() || `Vidéo ${link.providerLabel}`;
    setState({ kind: 'uploading', percent: 100, name: link.providerLabel });
    const saved = await adminApi.hero.create({ kind: 'VIDEO', url: link.url, label });
    if (!saved.ok) {
      const fields = saved.error.fields ? Object.values(saved.error.fields).flat().join(' ') : '';
      setState({ kind: 'error', text: fields || saved.error.message });
      return;
    }
    setEventName('');
    setState({ kind: 'success', text: `✓ Le lien ${link.providerLabel} est ajouté (« ${label} »). Règle ses dates puis coche « Afficher » pour le lire sur l’accueil.` });
    router.refresh();
  }

  async function handleFile(file: File) {
    const video = isVideo(file.type);
    if (!video && !isImage(file.type)) {
      setState({ kind: 'error', text: `« ${file.name} » : format refusé (image JPG, PNG, WebP, GIF, AVIF ; vidéo MP4, WebM, MOV).` });
      return;
    }
    if (video ? file.size > MAX_VIDEO_BYTES : file.size > MAX_IMAGE_BYTES) {
      setState({ kind: 'error', text: `« ${file.name} » est trop lourd (${video ? '100' : '8'} Mo maximum).` });
      return;
    }
    const label = eventName.trim() || file.name.replace(/\.[^.]+$/, '').slice(0, 60);
    setState({ kind: 'uploading', percent: 0, name: file.name });
    const signature = await adminApi.uploads.sign(video ? 'hero-video' : 'hero');
    if (!signature.ok) {
      setState({ kind: 'error', text: signature.error.message });
      return;
    }
    const uploaded = await uploadMediaWithProgress(file, signature.data, (percent) => setState({ kind: 'uploading', percent, name: file.name }));
    if (!uploaded.ok) {
      setState({ kind: 'error', text: uploaded.error.message });
      return;
    }
    const saved = await adminApi.hero.create({ kind: video ? 'VIDEO' : 'IMAGE', url: uploaded.data.url, publicId: uploaded.data.publicId, label });
    if (!saved.ok) {
      setState({ kind: 'error', text: saved.error.message });
      return;
    }
    setEventName('');
    setState({ kind: 'success', text: `✓ « ${label} » est envoyé. Règle ses dates puis coche « Afficher » pour le publier sur l’accueil.` });
    router.refresh();
  }

  return (
    <div className="stack">
      <p className="help-text">
        Ajoute une image, un GIF ou une courte vidéo pour un événement (Noël, Saint-Valentin, Nouvel An…). Il remplace l’affiche de l’accueil le temps voulu, puis l’affiche d’origine
        revient toute seule : elle n’est jamais supprimée. Plusieurs médias peuvent être programmés ; le plus récent parmi ceux qui sont en cours s’affiche. La page se met à jour dans l’heure
        qui suit.
      </p>

      <div className="card hero-upload">
        <div className="field">
          <label htmlFor={labelId}>Nom de l’événement</label>
          <input id={labelId} value={eventName} onChange={(event) => setEventName(event.target.value)} maxLength={60} placeholder="Noël 2026" disabled={uploading} />
        </div>
        {full ? (
          <p className="help-text">{MAX_HERO_MEDIA} médias au maximum : supprime-en un pour en ajouter.</p>
        ) : (
          <>
            <VideoDropZone
              accept={ACCEPT}
              disabled={uploading}
              onFile={(file) => void handleFile(file)}
              onText={(text) => setIncoming({ text, nonce: Date.now() })}
              title={uploading ? 'Envoi en cours…' : 'Déposer une image, un GIF ou une vidéo'}
              hint="Image ou GIF : 8 Mo max · Vidéo MP4, WebM ou MOV : 100 Mo max"
            />
            <VideoLinkField
              context="hero"
              disabled={uploading}
              onLink={handleLink}
              incoming={incoming}
              label="Ou colle le lien d’une vidéo (TikTok, YouTube, Facebook, Vimeo…)"
              buttonLabel="Ajouter ce lien"
            />
            <p className="help-text">Une vidéo collée par lien démarre toute seule, sans son, en boucle, comme un fichier. Format portrait (3 × 4) conseillé, comme l’affiche actuelle.</p>
          </>
        )}
        <div aria-live="polite">
          {state.kind === 'uploading' && (
            <div className="upload-progress" role="status">
              <progress max={100} value={state.percent} aria-label={`Envoi de ${state.name}`} />
              <span>{state.percent} % — ne ferme pas la page.</span>
            </div>
          )}
          {state.kind === 'success' && (
            <p className="help-text upload-success" role="status">
              {state.text}
            </p>
          )}
          {state.kind === 'error' && (
            <p className="field-error" role="alert">
              {state.text} Réessaie.
            </p>
          )}
        </div>
      </div>

      <ul className="plain-list hero-list">
        <li className="card hero-row hero-row-default">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={DEFAULT_HERO_POSTER.src} alt="" width={120} height={160} />
          <div>
            <strong>Affiche d’origine</strong> <span className="badge badge-muted">Toujours là</span>
            <p className="help-text" style={{ margin: '0.25rem 0 0' }}>Elle s’affiche quand aucun des médias ci-dessous n’est en cours.</p>
          </div>
        </li>
        {items.map((item) => (
          <li key={item.id} className="card hero-row">
            <HeroRow item={item} />
          </li>
        ))}
      </ul>
      {items.length === 0 && <p className="help-text">Aucun média pour le moment : l’affiche d’origine est affichée.</p>}
    </div>
  );
}

function HeroRow({ item }: { item: HeroMediaItem }) {
  const router = useRouter();
  const [label, setLabel] = useState(item.label);
  const [alt, setAlt] = useState(item.alt);
  const [isActive, setIsActive] = useState(item.isActive);
  const [startsOn, setStartsOn] = useState(item.startsOn);
  const [endsOn, setEndsOn] = useState(item.endsOn);
  const [busy, setBusy] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  useEffect(() => {
    setLabel(item.label);
    setAlt(item.alt);
    setIsActive(item.isActive);
    setStartsOn(item.startsOn);
    setEndsOn(item.endsOn);
  }, [item]);

  const status = heroMediaStatus(
    { isActive: item.isActive, startsOn: item.startsOnIso ? new Date(item.startsOnIso) : null, endsOn: item.endsOnIso ? new Date(item.endsOnIso) : null },
    new Date(),
  );

  async function save() {
    setBusy(true);
    setMessage(null);
    const result = await adminApi.hero.update(item.id, { label, alt, isActive, startsOn: startsOn || null, endsOn: endsOn || null });
    setBusy(false);
    if (!result.ok) {
      const fields = result.error.fields ? Object.values(result.error.fields).flat().join(' ') : '';
      setMessage({ kind: 'error', text: fields || result.error.message });
      return;
    }
    setMessage({ kind: 'ok', text: '✓ Enregistré.' });
    router.refresh();
  }

  async function remove() {
    setBusy(true);
    const result = await adminApi.hero.remove(item.id);
    setBusy(false);
    if (!result.ok) {
      setConfirmingDelete(false);
      setMessage({ kind: 'error', text: result.error.message });
      return;
    }
    router.refresh();
  }

  return (
    <>
      <div className="hero-row-media">
        {item.kind === 'VIDEO' ? (
          <VideoPreview url={item.url} width={240} muted title={`Aperçu : ${item.label}`} />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img {...cloudinaryResponsive(item.url, [240, 480])} sizes="120px" alt={item.alt} width={120} loading="lazy" />
        )}
      </div>
      <div className="hero-row-body">
        <div className="badge-row">
          <span className={`badge ${BADGE[status]}`}>{HERO_STATUS_LABELS[status]}</span>
          <span className="badge badge-muted">{item.kind === 'VIDEO' ? `Vidéo · ${videoSourceLabel(item.url, 'hero')}` : /\.gif($|\?)/i.test(item.url) ? 'GIF' : 'Image'}</span>
        </div>
        <div className="field">
          <label htmlFor={`${item.id}-label`}>Nom de l’événement</label>
          <input id={`${item.id}-label`} value={label} onChange={(event) => setLabel(event.target.value)} maxLength={60} />
        </div>
        <div className="field">
          <label htmlFor={`${item.id}-alt`}>Description (lue par les lecteurs d’écran)</label>
          <input id={`${item.id}-alt`} value={alt} onChange={(event) => setAlt(event.target.value)} maxLength={125} />
        </div>
        <div className="hero-dates">
          <div className="field">
            <label htmlFor={`${item.id}-start`}>Du (facultatif)</label>
            <input id={`${item.id}-start`} type="date" value={startsOn} onChange={(event) => setStartsOn(event.target.value)} />
          </div>
          <div className="field">
            <label htmlFor={`${item.id}-end`}>Au, inclus (facultatif)</label>
            <input id={`${item.id}-end`} type="date" value={endsOn} onChange={(event) => setEndsOn(event.target.value)} />
          </div>
        </div>
        <label className="check-row">
          <input type="checkbox" checked={isActive} onChange={(event) => setIsActive(event.target.checked)} />
          <span>Afficher sur l’accueil (aux dates choisies)</span>
        </label>

        {confirmingDelete ? (
          <div className="confirm-box">
            <p style={{ margin: 0 }}>Supprimer « {item.label} » ? {/^https:\/\/res\.cloudinary\.com\//.test(item.url) ? 'Le fichier est effacé' : 'Le lien est retiré'} ; l’affiche d’origine n’est pas touchée.</p>
            <div className="form-actions">
              <button type="button" className="btn" disabled={busy} onClick={() => void remove()}>
                {busy ? 'Suppression…' : 'Oui, supprimer'}
              </button>
              <button type="button" className="btn btn-quiet" disabled={busy} onClick={() => setConfirmingDelete(false)}>
                Garder
              </button>
            </div>
          </div>
        ) : (
          <div className="form-actions">
            <button type="button" className="btn" disabled={busy} onClick={() => void save()}>
              {busy ? 'Enregistrement…' : 'Enregistrer'}
            </button>
            <button type="button" className="btn btn-quiet" disabled={busy} onClick={() => setConfirmingDelete(true)}>
              Supprimer
            </button>
          </div>
        )}
        <div aria-live="polite">
          {message && (
            <p className={message.kind === 'ok' ? 'help-text upload-success' : 'field-error'} role={message.kind === 'ok' ? 'status' : 'alert'}>
              {message.text}
            </p>
          )}
        </div>
      </div>
    </>
  );
}
