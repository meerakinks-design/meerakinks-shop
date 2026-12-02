// Les cinq soins du loader d'entrée (WebP détourés dans public/loader). Fichier sans « use client » : le layout serveur le lit aussi.

/**
 * Les cinq soins du loader : sans tache de couleur derrière (retirée le 1er déc. 2026). `ratio` = largeur / hauteur du WebP
 * (sert à réserver la place, donc aucun saut) ; `lift` = hauteur du flacon par rapport à la tache (un pot large reste plus bas).
 */
export const LOADER_PRODUCTS = [
  { name: 'elixir-wunter', alt: '', width: 225, height: 720, x: '-27vw', y: '-27vh', rotation: -12, lift: 1.5 },
  { name: 'mousse-kinky', alt: '', width: 238, height: 720, x: '27vw', y: '-19vh', rotation: 10, lift: 1.5 },
  { name: 'velvet', alt: '', width: 647, height: 720, x: '-27vw', y: '26vh', rotation: 8, lift: 1 },
  { name: 'slik', alt: '', width: 218, height: 720, x: '24vw', y: '28vh', rotation: -9, lift: 1.5 },
  { name: 'brume', alt: '', width: 193, height: 720, x: '2vw', y: '-37vh', rotation: 6, lift: 1.45 },
] as const;
