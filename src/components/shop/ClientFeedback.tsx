import { VOICES_POSTER, type ClientFeedback } from '@/content/retours';
import { avatarTone, sortFeedback } from '@/lib/shop/feedback';
import { VoiceCard } from './VoiceCard';
import { VoicesRegion } from './VoicesRegion';

export { VoiceCard };

interface ClientFeedbackWallProps {
  items: readonly ClientFeedback[];
  /** Nom accessible de la zone (lu par les lecteurs d'écran). */
  label: string;
  /** Textes du bouton qui arrête et relance la boucle (arrêter un mouvement automatique doit toujours être possible). */
  controls?: { pause: string; play: string };
}

/**
 * Retours clientes écrits (section Témoignages), en boucle. Ordinateur : DEUX colonnes verticales (gauche et droite, en sens contraires) autour de l'affiche des soins, qui reste
 * FIXE au milieu ; téléphone : trois lignes horizontales (celle du milieu dans l'autre sens), sans l'affiche. Le nombre de pistes est décidé par VoicesRegion.
 * Le sens suit le défilement de la page (voir VoicesRegion). Le texte est dans le HTML envoyé par le serveur, sans JavaScript, une seule fois chacun :
 * sans JavaScript ou avec « moins d'animations », c'est la même mise en page à l'arrêt (colonnes visibles en entier, ou lignes balayées au doigt).
 * Aucune note ni étoile : aucune n'a été collectée.
 */
export function ClientFeedbackWall({ items, label, controls }: ClientFeedbackWallProps) {
  if (items.length === 0) return null;
  const sorted = sortFeedback(items);
  const cards = sorted.map((entry, index) => (
    <li key={`${entry.name}-${entry.date}`} className="voice">
      <VoiceCard entry={entry} tone={avatarTone(index)} />
    </li>
  ));
  // L'affiche ne tourne pas : elle est posée FIXE entre les deux colonnes (ordinateur) ; sur téléphone elle n'est pas affichée.
  const poster = (
    <figure className="voice-poster-frame">
      {/* eslint-disable-next-line @next/next/no-img-element -- affiche aux dimensions connues, servie par le site comme la photo du CTA */}
      <img src={VOICES_POSTER.src} alt={VOICES_POSTER.alt} width={VOICES_POSTER.width} height={VOICES_POSTER.height} loading="lazy" decoding="async" draggable={false} />
    </figure>
  );
  return <VoicesRegion label={label} cards={cards} poster={poster} controls={controls} />;
}
