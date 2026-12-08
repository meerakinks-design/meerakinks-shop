import { VOICES_POSTER, type ClientFeedback } from '@/content/retours';
import { avatarTone, sortFeedback } from '@/lib/shop/feedback';
import { splitLanes } from '@/lib/shop/kinetic-loop';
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
 * Retours clientes écrits (section Témoignages) : trois pistes en boucle. Ordinateur : trois colonnes verticales, celles de gauche et de droite vont dans un sens,
 * celle du milieu dans l'autre, et l'affiche des soins passe dans la colonne du milieu ; téléphone : trois lignes horizontales, mêmes sens, sans l'affiche.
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
  const lanes = splitLanes(cards);
  // L'affiche prend place AU MILIEU de la boucle de la colonne du milieu : après ses deux premiers retours (elle passe donc dans le cadre à chaque tour).
  const middle = lanes[1]!;
  middle.splice(Math.min(2, middle.length), 0, (
    <li key="affiche" className="voice voice-poster">
      <figure className="voice-poster-frame">
        {/* eslint-disable-next-line @next/next/no-img-element -- affiche aux dimensions connues, servie par le site comme la photo du CTA */}
        <img src={VOICES_POSTER.src} alt={VOICES_POSTER.alt} width={VOICES_POSTER.width} height={VOICES_POSTER.height} loading="lazy" decoding="async" draggable={false} />
      </figure>
    </li>
  ));
  return <VoicesRegion label={label} lanes={lanes} controls={controls} />;
}
