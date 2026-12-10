import { FEEDBACK_TEXT } from '@/content/feedback';

/**
 * Étoiles dynamiques : la moyenne remplit les étoiles AU PROPORTIONNEL (4,6 = quatre étoiles pleines et une à 60 %). Deux couches
 * superposées : étoiles vides dessous, étoiles pleines dessus, rognées à la largeur de la moyenne. Lu « Note moyenne : 4,6 sur 5 ».
 */
export function StarsSummary({ average, count }: { average: number; count: number }) {
  const bounded = Math.min(5, Math.max(0, average));
  const text = bounded.toFixed(1).replace('.', ',');
  return (
    <p className="stars-summary">
      <span className="stars-fill" role="img" aria-label={FEEDBACK_TEXT.summary.aria(text)}>
        <span className="stars-fill-base" aria-hidden="true">★★★★★</span>
        <span className="stars-fill-top" aria-hidden="true" style={{ width: `${(bounded / 5) * 100}%` }}>★★★★★</span>
      </span>
      <span className="stars-summary-text">
        <strong>{text}</strong> / 5 · {FEEDBACK_TEXT.summary.count(count)}
      </span>
    </p>
  );
}
