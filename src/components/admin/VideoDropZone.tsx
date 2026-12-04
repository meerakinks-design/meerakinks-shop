'use client';

import { useId, useState, type ChangeEvent, type DragEvent } from 'react';

interface VideoDropZoneProps {
  /** Types de fichiers acceptés (attribut `accept`). */
  accept: string;
  disabled?: boolean;
  /** Fichier choisi ou déposé. */
  onFile: (file: File) => void;
  /** Un lien (ou du texte) déposé à la place d'un fichier, p. ex. glissé depuis la barre d'adresse. */
  onText?: (text: string) => void;
  title: string;
  hint?: string;
}

/**
 * Zone « glisse ta vidéo ici » : dépôt d'un fichier par glisser-déposer, ou clic / appui pour le choisir (téléphone compris). Le champ fichier reste
 * atteignable au clavier. Un lien glissé depuis le navigateur est transmis à `onText`.
 */
export function VideoDropZone({ accept, disabled = false, onFile, onText, title, hint }: VideoDropZoneProps) {
  const inputId = useId();
  const [over, setOver] = useState(false);

  function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = ''; // permet de re-choisir le même fichier
    if (file) onFile(file);
  }

  function drop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setOver(false);
    if (disabled) return;
    const file = event.dataTransfer.files?.[0];
    if (file) {
      onFile(file);
      return;
    }
    const text = (event.dataTransfer.getData('text/uri-list') || event.dataTransfer.getData('text/plain')).split(/\r?\n/).find((line) => line.trim() && !line.startsWith('#'));
    if (text && onText) onText(text.trim());
  }

  return (
    <label
      htmlFor={inputId}
      className={`video-drop${over ? ' is-over' : ''}${disabled ? ' is-disabled' : ''}`}
      onDragEnter={(event) => { event.preventDefault(); if (!disabled) setOver(true); }}
      onDragOver={(event) => { event.preventDefault(); if (!disabled) setOver(true); }}
      onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false); }}
      onDrop={drop}
    >
      <span className="video-drop-icon" aria-hidden="true">⬆</span>
      <strong>{title}</strong>
      <span className="video-drop-sub">Glisse le fichier ici, ou appuie pour le choisir.</span>
      {hint && <span className="video-drop-hint">{hint}</span>}
      <input id={inputId} className="visually-hidden" type="file" accept={accept} disabled={disabled} onChange={pick} />
    </label>
  );
}
