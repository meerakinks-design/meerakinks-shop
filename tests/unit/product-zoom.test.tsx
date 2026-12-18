import { readFileSync } from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ProductGallery } from '@/components/shop/ProductGallery';

const root = path.resolve(__dirname, '../..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
const images = [1, 2, 3].map((n) => ({ url: `https://res.cloudinary.com/demo/image/upload/boutique/products/p${n}.webp`, alt: `Photo ${n}` }));

describe('fiche produit : zoom photo', () => {
  const html = renderToStaticMarkup(<ProductGallery images={images} name="Mousse Kinky" />);

  it('la galerie propose la loupe et rend chaque photo touchable ; la boîte de dialogue est là mais fermée, sans grande photo téléchargée', () => {
    expect(html).toContain('gallery-zoom-badge');
    expect(html).toContain('aria-label="Agrandir la photo pour voir le produit de près"');
    expect(html.match(/class="gallery-zoom-hit"/g)).toHaveLength(3);
    expect(html).toContain('class="zoom-dialog"');
    expect(html).not.toContain('zoom-shell'); // contenu monté seulement à l'ouverture
    expect(html).not.toContain('c_limit,w_2000'); // aucune grande photo avant le zoom
  });

  it('les diapositives, flèches et pastilles de la galerie sont inchangées', () => {
    expect(html.match(/class="gallery-slide"/g)).toHaveLength(3);
    expect(html.match(/class="gallery-dot"/g)).toHaveLength(3);
    expect(html).toContain('gallery-arrow');
  });

  it('une seule photo : loupe présente, ni flèches ni pastilles ; aucune photo : pas de loupe ni de zoom', () => {
    const one = renderToStaticMarkup(<ProductGallery images={images.slice(0, 1)} name="Duo" />);
    expect(one).toContain('gallery-zoom-badge');
    expect(one).not.toContain('gallery-arrow');
    const none = renderToStaticMarkup(<ProductGallery images={[]} name="Bientôt" />);
    expect(none).not.toContain('gallery-zoom-badge');
    expect(none).not.toContain('zoom-dialog');
  });

  it('le composant utilise un <dialog> natif, les gestes tactiles et clavier, et la feuille de style est importée par la vitrine', () => {
    const zoom = read('src/components/shop/ProductZoom.tsx');
    for (const needle of ['showModal()', 'onPointerDown', 'passive: false', "'ArrowLeft'", 'data-lenis-prevent', 'c_limit,w_2000']) expect(zoom, needle).toContain(needle);
    expect(read('src/app/(boutique)/layout.tsx')).toContain("import '@/styles/zoom.css';");
    expect(read('src/styles/zoom.css')).toMatch(/\.zoom-viewport\s*\{[^}]*touch-action:\s*none/);
  });
});
