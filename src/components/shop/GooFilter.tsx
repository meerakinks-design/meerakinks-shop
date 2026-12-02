/**
 * Filtre SVG « gooey » : flou puis seuil sur la transparence. Deux formes de même couleur qui se rapprochent se rejoignent par un pont
 * liquide, puis se détachent. À poser sur une couche de formes pleines (jamais sur du texte : il serait flouté).
 * Un identifiant par usage (`goo-search`, `goo-buy`) : un id SVG doit être unique dans la page.
 */
export function GooFilter({ id, blur }: { id: string; blur: number }) {
  return (
    <svg className="goo-defs" width="0" height="0" aria-hidden="true" focusable="false">
      <defs>
        <filter id={id} x="-25%" y="-60%" width="150%" height="220%" colorInterpolationFilters="sRGB">
          <feGaussianBlur in="SourceGraphic" stdDeviation={blur} result="blur" />
          <feColorMatrix in="blur" mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 19 -9" />
        </filter>
      </defs>
    </svg>
  );
}
