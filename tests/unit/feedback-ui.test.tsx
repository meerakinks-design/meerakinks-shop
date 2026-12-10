import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { StarRating } from '@/components/shop/StarRating';
import { StarsSummary } from '@/components/shop/StarsSummary';
import { Testimonials } from '@/components/shop/LandingSections';

describe('StarsSummary (étoiles dynamiques)', () => {
  it('remplit les étoiles au proportionnel de la moyenne et se lit « Note moyenne : 4,6 sur 5 »', () => {
    const html = renderToString(<StarsSummary average={4.6} count={12} />);
    expect(html).toContain('width:92%');
    expect(html).toContain('aria-label="Note moyenne : 4,6 sur 5"');
    expect(html).toContain('12 avis');
    expect(html.match(/aria-hidden="true"/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it('borne la largeur entre 0 et 100 %', () => {
    expect(renderToString(<StarsSummary average={7} count={5} />)).toContain('width:100%');
    expect(renderToString(<StarsSummary average={-1} count={5} />)).toContain('width:0%');
  });
});

describe('StarRating (saisie)', () => {
  it('cinq vrais boutons radio nommés « n étoile(s) sur 5 », dans un groupe avec légende', () => {
    const html = renderToString(<StarRating legend="Votre note pour le site" value={3} onChange={() => {}} />);
    expect(html).toContain('<legend>Votre note pour le site</legend>');
    expect(html.match(/type="radio"/g)).toHaveLength(5);
    expect(html).toContain('aria-label="1 étoile sur 5"');
    expect(html).toContain('aria-label="5 étoiles sur 5"');
    expect(html.match(/rating-star is-on/g)).toHaveLength(3);
    expect(html).toContain('Correct');
  });

  it('note facultative : « Retirer ma note » seulement quand une note est choisie ; erreur annoncée', () => {
    expect(renderToString(<StarRating legend="x" value={null} onChange={() => {}} clearable />)).not.toContain('Retirer ma note');
    expect(renderToString(<StarRating legend="x" value={2} onChange={() => {}} clearable />)).toContain('Retirer ma note');
    expect(renderToString(<StarRating legend="x" value={null} onChange={() => {}} error="Choisissez une note pour le site." />)).toContain('role="alert"');
  });
});

describe('section Témoignages et étoiles', () => {
  it('sous le seuil, aucune étoile ; au seuil, la moyenne apparaît même sans capture', () => {
    const below = renderToString(<Testimonials items={[]} feedback={[]} ratings={{ showStars: false, average: null, count: 3 }} />);
    expect(below).toBe('');
    const at = renderToString(<Testimonials items={[]} feedback={[]} ratings={{ showStars: true, average: 4.4, count: 6 }} />);
    expect(at).toContain('Note moyenne : 4,4 sur 5');
  });
});
