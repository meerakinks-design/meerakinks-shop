import type { ClientFeedback } from '@/content/retours';
import { avatarTone, formatFeedbackDate, initialsOf, sortFeedback, type AvatarTone } from '@/lib/shop/feedback';
import { VoicesRegion } from './VoicesRegion';

interface ClientFeedbackWallProps {
  items: readonly ClientFeedback[];
  /** Nom accessible de la zone défilante (lu par les lecteurs d'écran). */
  label: string;
}

/** Une carte de retour cliente : avatar à initiales, prénom, date, message en bulle(s), comme reçu. Sans état : sert aussi au mur épinglé (ordinateur). */
export function VoiceCard({ entry, tone }: { entry: ClientFeedback; tone: AvatarTone }) {
  return (
    <article className="voice-card">
      <header className="voice-head">
        <span className="voice-avatar" data-tone={tone} aria-hidden="true">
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
  );
}

/**
 * Retours clientes écrits (section Témoignages), version « à plat » : téléphone = cartes balayées au doigt et qui avancent seules toutes les 4 s
 * (VoicesRegion) ; ordinateur sans animation = colonnes. Le texte est dans le HTML envoyé par le serveur, sans JavaScript. Sur ordinateur avec
 * animations, le mur épinglé (TestimonialsPin) prend le relais. Aucune note ni étoile : aucune n'a été collectée.
 */
export function ClientFeedbackWall({ items, label }: ClientFeedbackWallProps) {
  if (items.length === 0) return null;
  const sorted = sortFeedback(items);
  return (
    <VoicesRegion label={label}>
      <ul className="voices-list">
        {sorted.map((entry, index) => (
          <li key={`${entry.name}-${entry.date}`} className="voice">
            <VoiceCard entry={entry} tone={avatarTone(index)} />
          </li>
        ))}
      </ul>
    </VoicesRegion>
  );
}
