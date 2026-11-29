import type { ClientFeedback } from '@/content/retours';
import { avatarTone, formatFeedbackDate, initialsOf, sortFeedback } from '@/lib/shop/feedback';

interface ClientFeedbackWallProps {
  items: readonly ClientFeedback[];
  /** Nom accessible de la zone défilante (lu par les lecteurs d'écran). */
  label: string;
}

/**
 * Retours clientes écrits (section Témoignages) : une carte par cliente — avatar à initiales, prénom, date, message en bulle(s),
 * comme reçu. Composant SERVEUR : tout le texte est dans le HTML, sans JavaScript. Sur téléphone, les cartes se balaient au doigt
 * (défilement par accroche) ; à partir de 900 px, elles s'étalent en colonnes. Aucune note ni étoile : aucune n'a été collectée.
 */
export function ClientFeedbackWall({ items, label }: ClientFeedbackWallProps) {
  if (items.length === 0) return null;
  const sorted = sortFeedback(items);
  return (
    <div className="voices" role="region" aria-label={label} tabIndex={0}>
      <ul className="voices-list">
        {sorted.map((entry, index) => (
          <li key={`${entry.name}-${entry.date}`} className="voice">
            <article className="voice-card">
              <header className="voice-head">
                <span className="voice-avatar" data-tone={avatarTone(index)} aria-hidden="true">
                  {initialsOf(entry.name)}
                </span>
                <div className="voice-who">
                  <strong className="voice-name">{entry.name}</strong>
                  <time className="voice-date" dateTime={entry.date}>
                    {formatFeedbackDate(entry.date, entry.dateKind)}
                  </time>
                </div>
              </header>
              <blockquote className="voice-quote">
                {entry.messages.map((message) => (
                  <p key={message} className="voice-bubble">
                    {message}
                  </p>
                ))}
              </blockquote>
            </article>
          </li>
        ))}
      </ul>
    </div>
  );
}
