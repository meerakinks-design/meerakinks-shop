'use client';

import { useId } from 'react';
import { FEEDBACK_TEXT as T } from '@/content/feedback';
import { FEEDBACK_RATING } from '@/lib/constants/feedback';

interface StarRatingProps {
  legend: string;
  hint?: string;
  value: number | null;
  onChange: (value: number | null) => void;
  /** Note facultative : un bouton permet de la retirer. */
  clearable?: boolean;
  error?: string | undefined;
}

/** Choix d'une note de 1 à 5 : de vrais boutons radio (clavier : flèches), habillés en étoiles. Une étoile cochée allume aussi celles d'avant. */
export function StarRating({ legend, hint, value, onChange, clearable = false, error }: StarRatingProps) {
  const name = useId();
  const hintId = `${name}-hint`;
  const errorId = `${name}-error`;
  const values = Array.from({ length: FEEDBACK_RATING.max }, (_, index) => index + 1);
  return (
    <fieldset className="rating-field" aria-describedby={[hint ? hintId : '', error ? errorId : ''].filter(Boolean).join(' ') || undefined}>
      <legend>{legend}</legend>
      {hint && (
        <p id={hintId} className="rating-hint">
          {hint}
        </p>
      )}
      <div className="rating-stars">
        {values.map((star) => (
          <label key={star} className={`rating-star${value !== null && star <= value ? ' is-on' : ''}`}>
            <input type="radio" name={name} value={star} checked={value === star} onChange={() => onChange(star)} aria-label={T.starsOf(star)} />
            <span aria-hidden="true">★</span>
          </label>
        ))}
        <span className="rating-name" aria-live="polite">
          {value !== null ? T.ratingNames[value - 1] : ''}
        </span>
        {clearable && value !== null && (
          <button type="button" className="rating-clear" onClick={() => onChange(null)}>
            Retirer ma note
          </button>
        )}
      </div>
      {error && (
        <p id={errorId} className="field-error" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}
