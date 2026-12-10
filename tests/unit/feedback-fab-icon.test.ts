import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('bouton flottant des avis', () => {
  const source = readFileSync('src/components/shop/FeedbackFab.tsx', 'utf8');

  it('montre une bulle avec une étoile (donner son avis), plus la bulle à trois points qu’on prenait pour Messenger', () => {
    expect(source).toContain('<polygon points=');
    expect(source).not.toContain('M8 11.5h.01M12 11.5h.01M16 11.5h.01');
  });

  it('reste un vrai bouton nommé « Donner mon avis », l’icône étant décorative', () => {
    expect(source).toContain('aria-label={T.fabLabel}');
    expect(source).toContain('aria-hidden="true"');
  });
});
