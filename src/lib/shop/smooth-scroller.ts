import type Lenis from 'lenis';

// Défilement doux (Lenis) de la vitrine : une seule instance, créée par `SmoothScroll` (src/components/shop/SmoothScroll.tsx).
// Ce petit registre permet aux autres composants (le logo du pied de page) de savoir si Lenis lisse déjà le défilement, pour ne pas
// lisser une seconde fois par-dessus. Aucun accès à `window` ici : le module peut être importé côté serveur.
let instance: Lenis | null = null;

export function setSmoothScroller(next: Lenis | null): void {
  instance = next;
}

export function getSmoothScroller(): Lenis | null {
  return instance;
}
