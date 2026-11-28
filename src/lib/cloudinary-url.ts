/** Insère une transformation Cloudinary dans une URL déjà stockée (miniature, recadrage…). */
export function cloudinaryTransform(url: string, transformation: string): string {
  const marker = '/image/upload/';
  const index = url.indexOf(marker);
  if (index === -1) return url;
  const cut = index + marker.length;
  return `${url.slice(0, cut)}${transformation}/${url.slice(cut)}`;
}

/** Miniature carrée, format et qualité choisis automatiquement par Cloudinary. */
export function cloudinaryThumbnail(url: string, size = 240): string {
  return cloudinaryTransform(url, `c_fill,w_${size},h_${size},f_auto,q_auto`);
}

/**
 * Photo adaptée à la largeur d'affichage : une adresse par largeur demandée (format et qualité automatiques, sans recadrage :
 * le cadrage reste l'affaire du CSS). Une photo qui ne vient pas de Cloudinary (fichier local du site) est rendue telle quelle,
 * sans `srcSet` : on ne fabrique jamais une transformation que le serveur d'images ne sait pas faire.
 */
export function cloudinaryResponsive(url: string, widths: readonly number[]): { src: string; srcSet?: string } {
  if (!url.includes('/image/upload/') || widths.length === 0) return { src: url };
  const at = (width: number) => cloudinaryTransform(url, `f_auto,q_auto,w_${width}`);
  const sorted = [...widths].sort((a, b) => a - b);
  return { src: at(sorted[Math.min(1, sorted.length - 1)]!), srcSet: sorted.map((width) => `${at(width)} ${width}w`).join(', ') };
}
