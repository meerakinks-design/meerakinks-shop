'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { LANDING } from '@/content/landing';
import { PUBLIC_ROUTES } from '@/lib/constants/routes';
import { SMASH_PSEUDO } from '@/lib/constants/smash-board';
import { checkPseudo } from '@/lib/smash/pseudo';

const text = LANDING.smash.board;

interface Props {
  mode: 'create' | 'rename';
  /** Pseudo actuel (changement de pseudo). */
  initial?: string;
  /** Après validation, la partie démarre (premier « Jouer ») : le bouton le dit. */
  playAfter: boolean;
  busy: boolean;
  /** Erreur venue du serveur (« pseudo déjà pris »…). */
  serverError: string | null;
  onSubmit: (pseudo: string) => void;
  onGuest?: () => void;
  onCancel?: () => void;
}

/** Saisie du pseudo. Les règles sont contrôlées ICI à la frappe (même code que le serveur) ; l'unicité, elle, ne se sait que côté serveur. */
export function SmashPseudoForm({ mode, initial = '', playAfter, busy, serverError, onSubmit, onGuest, onCancel }: Props) {
  const inputId = useId();
  const helpId = useId();
  const errorId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(initial);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
  }, []);

  const check = checkPseudo(value);
  // Pas d'erreur tant que la personne n'a rien tapé ni validé : on ne gronde pas un champ vide.
  const localError = touched && !check.ok ? check.message : null;
  const error = localError ?? serverError;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (check.ok) onSubmit(check.pseudo);
  };

  return (
    <form className="smash-pseudo" onSubmit={submit} noValidate aria-labelledby={`${inputId}-title`}>
      <h3 id={`${inputId}-title`} className="smash-panel-title">
        {mode === 'rename' ? text.renameTitle : text.pseudoTitle}
      </h3>
      <p className="smash-panel-text">{text.pseudoIntro}</p>
      <label htmlFor={inputId} className="smash-pseudo-label">
        {text.pseudoLabel}
      </label>
      <input
        ref={inputRef}
        id={inputId}
        className="smash-pseudo-input"
        type="text"
        name="pseudo"
        value={value}
        maxLength={SMASH_PSEUDO.maxLength + 4}
        autoComplete="nickname"
        autoCapitalize="words"
        spellCheck={false}
        enterKeyHint="go"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${helpId} ${errorId}` : helpId}
        disabled={busy}
        onChange={(event) => {
          setValue(event.target.value);
          setTouched(true);
        }}
      />
      <p id={helpId} className="smash-pseudo-help">
        {text.pseudoHelp}
      </p>
      <p id={errorId} className="smash-pseudo-error" role="alert">
        {error}
      </p>
      <div className="smash-panel-actions">
        <button type="submit" className="btn" disabled={busy}>
          {busy ? text.pseudoChecking : playAfter ? text.pseudoSubmitPlay : text.pseudoSubmit}
        </button>
        {onGuest && (
          <button type="button" className="btn smash-btn-ghost" onClick={onGuest} disabled={busy}>
            {text.pseudoGuest}
          </button>
        )}
        {onCancel && (
          <button type="button" className="btn smash-btn-ghost" onClick={onCancel} disabled={busy}>
            {text.cancel}
          </button>
        )}
      </div>
      <p className="smash-panel-note">
        {text.pseudoNote}{' '}
        <Link href={PUBLIC_ROUTES.privacy} className="smash-link">
          {text.privacy}
        </Link>
      </p>
    </form>
  );
}
