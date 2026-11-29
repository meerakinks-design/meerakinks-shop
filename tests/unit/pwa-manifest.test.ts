import { describe, expect, it } from 'vitest';
import manifest from '@/app/manifest';
import { PWA_BACKGROUND_COLOR, PWA_NAME, PWA_THEME_COLOR } from '@/lib/constants/pwa';

describe('appli installable (PWA)', () => {
  const data = manifest();

  it('le nom sous l’icône est « meerakinks » (nom court et nom complet)', () => {
    expect(PWA_NAME).toBe('meerakinks');
    expect(data.name).toBe('meerakinks');
    expect(data.short_name).toBe('meerakinks');
  });

  it('s’ouvre sur l’accueil, comme une appli, en français', () => {
    expect(data.start_url).toBe('/');
    expect(data.display).toBe('standalone');
    expect(data.lang).toBe('fr');
  });

  it('couleurs de la charte et icônes locales déclarées', () => {
    expect(data.theme_color).toBe(PWA_THEME_COLOR);
    expect(data.background_color).toBe(PWA_BACKGROUND_COLOR);
    for (const color of [PWA_THEME_COLOR, PWA_BACKGROUND_COLOR]) expect(color).toMatch(/^#[0-9A-F]{6}$/);
    expect((data.icons ?? []).length).toBeGreaterThan(0);
    for (const icon of data.icons ?? []) expect(icon.src).toMatch(/^\/brand\/.+\.png$/);
  });
});
