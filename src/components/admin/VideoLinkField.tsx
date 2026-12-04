'use client';

import { useEffect, useId, useState } from 'react';
import { adminApi } from '@/lib/admin-api';
import { parseVideoLink, VIDEO_LINK_HELP, type VideoContext, type VideoProvider } from '@/lib/video-link';

export interface CheckedVideoLink {
  /** Adresse définitive (nettoyée), celle qui sera enregistrée. */
  url: string;
  provider: VideoProvider;
  providerLabel: string;
}

interface VideoLinkFieldProps {
  context: VideoContext;
  disabled?: boolean;
  /** Le lien est bon : l'appelant l'enregistre ou le garde dans le formulaire. */
  onLink: (link: CheckedVideoLink) => void | Promise<void>;
  label?: string;
  buttonLabel?: string;
  /** Un texte (lien) venu de l'extérieur, p. ex. déposé sur la zone : il remplit le champ et est vérifié tout de suite. */
  incoming?: { text: string; nonce: number } | null;
}

/**
 * Champ « colle le lien de la vidéo » (YouTube, TikTok, Facebook, Instagram, Vimeo, fichier direct). La forme du lien est vérifiée tout de suite dans
 * le navigateur ; le serveur confirme (et suit les liens courts TikTok) avant que le lien soit gardé.
 */
export function VideoLinkField({ context, disabled = false, onLink, label = 'Ou colle le lien d’une vidéo', buttonLabel = 'Utiliser ce lien', incoming = null }: VideoLinkFieldProps) {
  const inputId = useId();
  const helpId = useId();
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(raw: string) {
    const text = raw.trim();
    const local = parseVideoLink(text, context);
    if (!local.ok && local.error !== 'short') {
      setError(local.message);
      return;
    }
    setBusy(true);
    setError(null);
    const checked = await adminApi.videoLinks.check(text, context);
    if (!checked.ok) {
      setBusy(false);
      setError(checked.error.message);
      return;
    }
    await onLink({ url: checked.data.url, provider: checked.data.provider, providerLabel: checked.data.providerLabel });
    setBusy(false);
    setValue('');
  }

  // Un lien déposé sur la zone : on le met dans le champ et on le vérifie.
  const nonce = incoming?.nonce;
  useEffect(() => {
    if (!incoming) return;
    setValue(incoming.text);
    void submit(incoming.text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nonce]);

  function onSubmit(event: { preventDefault: () => void; stopPropagation: () => void }) {
    event.preventDefault();
    event.stopPropagation();
    void submit(value);
  }

  return (
    <div className="field video-link" role="group" aria-labelledby={`${inputId}-l`}>
      <label id={`${inputId}-l`} htmlFor={inputId}>{label}</label>
      <div className="video-link-row">
        <input
          id={inputId}
          type="url"
          inputMode="url"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="https://www.tiktok.com/@…/video/…"
          value={value}
          disabled={disabled || busy}
          aria-describedby={helpId}
          aria-invalid={error ? true : undefined}
          onChange={(event) => { setValue(event.target.value); setError(null); }}
          onKeyDown={(event) => {
            // Entrée valide le lien, sans envoyer le formulaire du produit qui contient ce champ.
            if (event.key === 'Enter') onSubmit(event);
          }}
        />
        <button type="button" className="btn btn-quiet" disabled={disabled || busy || !value.trim()} onClick={() => void submit(value)}>
          {busy ? 'Vérification…' : buttonLabel}
        </button>
      </div>
      <p id={helpId} className="help-text">{VIDEO_LINK_HELP}</p>
      <div aria-live="polite">
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
