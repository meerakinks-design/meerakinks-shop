import type { ClientFeedback } from '@/content/retours';
import { formatFeedbackDate, initialsOf, type AvatarTone } from '@/lib/shop/feedback';

/** Une carte de retour cliente : avatar à initiales, prénom, date, message en bulle(s), comme reçu. Sans état : utilisable côté serveur comme côté navigateur. */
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
