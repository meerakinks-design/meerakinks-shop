'use client';

import { useId } from 'react';
import { SWITCH_OFF, SWITCH_ON } from '@/content/cookies';

/**
 * Une catégorie de cookies avec son interrupteur : bannière (« Personnaliser ») et page « Gérer mes cookies ». Un vrai champ à cocher
 * (role="switch"), donc le clavier, le lecteur d'écran et le focus fonctionnent sans code en plus. L'état est écrit en toutes lettres
 * à côté (« Activé » / « Désactivé ») : jamais la couleur seule. Zone tactile ≥ 44 px. `locked` : catégorie toujours active (nécessaires).
 */
export function ConsentRow({
  title,
  description,
  badge,
  checked,
  disabled = false,
  locked = false,
  status,
  onChange,
}: {
  title: string;
  description: string;
  badge?: string;
  checked: boolean;
  disabled?: boolean;
  locked?: boolean;
  /** Phrase d'état (page /cookies) : annoncée poliment quand elle change. */
  status?: string;
  onChange?: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="consent-row">
      <div className="consent-row-text">
        <p className="consent-row-title" id={`${id}-title`}>
          {title}
          {badge && <span className="consent-row-badge">{badge}</span>}
        </p>
        <p className="consent-row-description" id={`${id}-description`}>
          {description}
        </p>
        {status && (
          <p className="consent-row-status" role="status">
            {status}
          </p>
        )}
      </div>
      <label className={`consent-switch${locked ? ' consent-switch-locked' : ''}`}>
        <input
          type="checkbox"
          role="switch"
          checked={checked}
          disabled={disabled || locked}
          onChange={(event) => onChange?.(event.target.checked)}
          aria-labelledby={`${id}-title`}
          aria-describedby={`${id}-description`}
        />
        <span className="consent-switch-track" aria-hidden="true">
          <span className="consent-switch-thumb" />
        </span>
        <span className="consent-switch-state">{checked ? SWITCH_ON : SWITCH_OFF}</span>
      </label>
    </div>
  );
}
