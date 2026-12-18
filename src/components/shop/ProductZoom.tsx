'use client';

import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { cloudinaryThumbnail, cloudinaryTransform } from '@/lib/cloudinary-url';
import { ZOOM_DOUBLE, ZOOM_MAX, ZOOM_MIN, ZOOM_REST, ZOOM_STEP, clampView, neighbour, swipeDirection, zoomAround, type ZoomView } from '@/lib/shop/zoom-math';

interface ProductZoomProps {
  images: ReadonlyArray<{ url: string; alt: string }>;
  /** Nom du produit : nom accessible de la boîte de dialogue. */
  name: string;
  open: boolean;
  /** Photo affichée (position dans `images`). */
  index: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
}

/** Photo agrandie : grande (2000 px), sans recadrage (la galerie, elle, recadre en 4:5). Une photo qui ne vient pas de Cloudinary est rendue telle quelle. */
const sharp = (url: string) => cloudinaryTransform(url, 'f_auto,q_auto,c_limit,w_2000');

function Icon({ path }: { path: string }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={path} />
    </svg>
  );
}
const ICONS = {
  close: 'M6 6l12 12M18 6L6 18',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  prev: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  reset: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
};

/**
 * Zoom de la fiche produit (« voir le produit de près ») : une boîte de dialogue native (<dialog>, focus piégé, Échap, fond inerte) qui montre la photo
 * en grand sur tout l'écran.
 *  - Téléphone : pincer pour zoomer, glisser pour déplacer, double-toucher pour zoomer / revenir, glisser vers le côté (non zoomé) pour changer de photo.
 *  - Ordinateur : molette pour zoomer vers le curseur, glisser pour déplacer, double-clic, boutons + − ⤢, flèches ← → du clavier, touches + − 0.
 *  - Miniatures en bas pour changer de photo ; Échap, ✕ ou un toucher sur le fond referment.
 * Le contenu (donc la grande photo) n'est monté qu'à l'ouverture : rien n'est téléchargé tant que personne ne zoome. Calculs : lib/shop/zoom-math.ts.
 */
export function ProductZoom({ images, name, open, index, onIndexChange, onClose }: ProductZoomProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const [view, setView] = useState<ZoomView>(ZOOM_REST);
  const viewRef = useRef<ZoomView>(ZOOM_REST);
  const [animated, setAnimated] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const count = images.length;
  const current = images[index];

  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{ startX: number; startY: number; viewX: number; viewY: number; moved: boolean; onBackground: boolean } | null>(null);
  const pinch = useRef<{ distance: number; scale: number } | null>(null);
  const lastTap = useRef({ time: 0, x: 0, y: 0 });

  /**
   * Mesures du moment : la fenêtre, et la taille à l'écran de la photo ENTIÈRE à l'échelle 1 (elle tient dans la fenêtre sans être rognée :
   * object-fit: contain). On la calcule depuis les dimensions naturelles, car la boîte de l'image est, elle, aussi grande que la fenêtre.
   */
  const box = useCallback(() => {
    const viewport = viewportRef.current;
    const image = imageRef.current;
    const viewWidth = viewport?.clientWidth ?? 0;
    const viewHeight = viewport?.clientHeight ?? 0;
    const naturalWidth = image?.naturalWidth ?? 0;
    const naturalHeight = image?.naturalHeight ?? 0;
    const fit = naturalWidth > 0 && naturalHeight > 0 ? Math.min(viewWidth / naturalWidth, viewHeight / naturalHeight) : 0;
    return { imageWidth: naturalWidth * fit, imageHeight: naturalHeight * fit, viewWidth, viewHeight };
  }, []);

  const apply = useCallback((next: ZoomView, animate: boolean) => {
    const clamped = clampView(next, box());
    viewRef.current = clamped;
    setAnimated(animate);
    setView(clamped);
  }, [box]);

  /** Grossit en gardant fixe le point (clientX, clientY) de l'écran ; sans point, le centre de la fenêtre. */
  const zoomTo = useCallback(
    (scale: number, animate: boolean, clientX?: number, clientY?: number) => {
      const viewport = viewportRef.current;
      if (!viewport) return;
      const rect = viewport.getBoundingClientRect();
      const px = clientX === undefined ? 0 : clientX - (rect.left + rect.width / 2);
      const py = clientY === undefined ? 0 : clientY - (rect.top + rect.height / 2);
      const next = zoomAround(viewRef.current, scale, px, py, box());
      viewRef.current = next;
      setAnimated(animate);
      setView(next);
    },
    [box],
  );

  const go = useCallback((delta: number) => onIndexChange(neighbour(index, count, delta)), [count, index, onIndexChange]);

  // Ouverture / fermeture du <dialog> ; le focus va sur ✕ (le premier bouton serait « Réduire »).
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      dialog.querySelector<HTMLElement>('.zoom-close')?.focus({ preventScroll: true });
    } else if (!open && dialog.open) dialog.close();
  }, [open]);

  // Page figée derrière (la molette ne la fait pas défiler).
  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => {
      root.style.overflow = before;
    };
  }, [open]);

  // Nouvelle photo (ou nouvelle ouverture) : retour à l'échelle 1, sans animation.
  useEffect(() => {
    viewRef.current = ZOOM_REST;
    setView(ZOOM_REST);
    setAnimated(false);
    setLoaded(false);
  }, [index, open]);

  // Les deux photos voisines se chargent en avance : le changement de photo est immédiat.
  useEffect(() => {
    if (!open || count < 2) return;
    for (const delta of [1, -1]) {
      const neighbourImage = images[neighbour(index, count, delta)];
      if (neighbourImage) new Image().src = sharp(neighbourImage.url);
    }
  }, [open, index, count, images]);

  // Molette : zoom vers le curseur. Écouteur « non passif » (React n'en pose que des passifs : preventDefault y serait ignoré).
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!open || !viewport) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const speed = event.ctrlKey ? 0.01 : 0.0018; // pincement du pavé tactile (ctrl) : plus vif
      zoomTo(viewRef.current.scale * Math.exp(-event.deltaY * speed), false, event.clientX, event.clientY);
    };
    viewport.addEventListener('wheel', onWheel, { passive: false });
    return () => viewport.removeEventListener('wheel', onWheel);
  }, [open, zoomTo, index]);

  // Mesures refaites quand la fenêtre change de taille (rotation du téléphone) : l'image reste dans ses limites.
  useEffect(() => {
    if (!open) return;
    const onResize = () => apply(viewRef.current, false);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [open, apply]);

  /** Le toucher tombe-t-il sur le fond noir, hors de la photo (entière, à l'échelle 1) ? La boîte de l'image couvre toute la fenêtre : on compare aux dimensions de la photo. */
  const outsidePhoto = (clientX: number, clientY: number) => {
    const viewport = viewportRef.current;
    if (!viewport) return false;
    const rect = viewport.getBoundingClientRect();
    const { imageWidth, imageHeight } = box();
    return Math.abs(clientX - (rect.left + rect.width / 2)) > imageWidth / 2 || Math.abs(clientY - (rect.top + rect.height / 2)) > imageHeight / 2;
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 1) {
      drag.current = { startX: event.clientX, startY: event.clientY, viewX: viewRef.current.x, viewY: viewRef.current.y, moved: false, onBackground: outsidePhoto(event.clientX, event.clientY) };
    } else if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()] as [{ x: number; y: number }, { x: number; y: number }];
      pinch.current = { distance: Math.hypot(a.x - b.x, a.y - b.y) || 1, scale: viewRef.current.scale };
      if (drag.current) drag.current.moved = true;
    }
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size >= 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()] as [{ x: number; y: number }, { x: number; y: number }];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      zoomTo((pinch.current.scale * distance) / pinch.current.distance, false, (a.x + b.x) / 2, (a.y + b.y) / 2);
      return;
    }
    const gesture = drag.current;
    if (!gesture) return;
    const dx = event.clientX - gesture.startX;
    const dy = event.clientY - gesture.startY;
    if (Math.hypot(dx, dy) > 8) gesture.moved = true;
    if (viewRef.current.scale > ZOOM_MIN && gesture.moved) apply({ scale: viewRef.current.scale, x: gesture.viewX + dx, y: gesture.viewY + dy }, false);
  };

  const onPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.delete(event.pointerId);
    if (pinch.current) {
      // Un doigt se lève : fin du pincement ; le doigt restant repart de sa position (pas de saut de l'image).
      if (pointers.current.size < 2) pinch.current = null;
      const rest = [...pointers.current.values()][0];
      drag.current = rest ? { startX: rest.x, startY: rest.y, viewX: viewRef.current.x, viewY: viewRef.current.y, moved: true, onBackground: false } : null;
      return;
    }
    const gesture = drag.current;
    if (!gesture || pointers.current.size > 0) return;
    drag.current = null;
    if (event.type === 'pointercancel') return;
    const dx = event.clientX - gesture.startX;
    const dy = event.clientY - gesture.startY;
    if (gesture.moved) {
      const direction = swipeDirection(dx, dy, viewRef.current.scale);
      if (direction !== 0 && count > 1) go(direction);
      return;
    }
    // Simple toucher : deux touchers rapprochés = double-toucher (zoom / retour) ; un toucher sur le fond noir referme.
    const now = Date.now();
    const previous = lastTap.current;
    if (now - previous.time < 320 && Math.hypot(event.clientX - previous.x, event.clientY - previous.y) < 30) {
      lastTap.current = { time: 0, x: 0, y: 0 };
      zoomTo(viewRef.current.scale > ZOOM_MIN ? ZOOM_MIN : ZOOM_DOUBLE, true, event.clientX, event.clientY);
      return;
    }
    lastTap.current = { time: now, x: event.clientX, y: event.clientY };
    if (gesture.onBackground && viewRef.current.scale === ZOOM_MIN) dialogRef.current?.close();
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDialogElement>) => {
    if (event.key === 'ArrowLeft' && count > 1) go(-1);
    else if (event.key === 'ArrowRight' && count > 1) go(1);
    else if (event.key === '+' || event.key === '=') zoomTo(viewRef.current.scale * ZOOM_STEP, true);
    else if (event.key === '-' || event.key === '_') zoomTo(viewRef.current.scale / ZOOM_STEP, true);
    else if (event.key === '0') zoomTo(ZOOM_MIN, true);
    else return;
    event.preventDefault();
  };

  const zoomed = view.scale > ZOOM_MIN;

  return (
    <dialog ref={dialogRef} className="zoom-dialog" aria-label={`Photos de ${name} en grand`} data-lenis-prevent="" onClose={onClose} onKeyDown={onKeyDown}>
      {open && current && (
        <div className="zoom-shell">
          <header className="zoom-head">
            <p className="zoom-count" aria-live="polite">
              {count > 1 ? `${index + 1} / ${count}` : name}
            </p>
            <div className="zoom-tools">
              <button type="button" className="zoom-btn" onClick={() => zoomTo(viewRef.current.scale / ZOOM_STEP, true)} disabled={!zoomed} aria-label="Réduire">
                <Icon path={ICONS.minus} />
              </button>
              <button type="button" className="zoom-btn" onClick={() => zoomTo(viewRef.current.scale * ZOOM_STEP, true)} disabled={view.scale >= ZOOM_MAX} aria-label="Agrandir">
                <Icon path={ICONS.plus} />
              </button>
              <button type="button" className="zoom-btn" onClick={() => zoomTo(ZOOM_MIN, true)} disabled={!zoomed} aria-label="Photo entière">
                <Icon path={ICONS.reset} />
              </button>
              <button type="button" className="zoom-btn zoom-close" onClick={() => dialogRef.current?.close()} aria-label="Fermer le zoom">
                <Icon path={ICONS.close} />
              </button>
            </div>
          </header>

          <div
            ref={viewportRef}
            className={`zoom-viewport${zoomed ? ' is-zoomed' : ''}${loaded ? '' : ' is-loading'}`}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerEnd}
            onPointerCancel={onPointerEnd}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              key={current.url}
              ref={imageRef}
              className={`zoom-image${animated ? ' is-animated' : ''}`}
              src={sharp(current.url)}
              alt={current.alt}
              draggable={false}
              decoding="async"
              onLoad={() => {
                setLoaded(true);
                apply(viewRef.current, false); // les mesures de la photo sont connues : on recadre
              }}
              style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
            />
            {count > 1 && (
              <>
                <button type="button" className="zoom-btn zoom-side zoom-side-prev" onPointerDown={(event) => event.stopPropagation()} onClick={() => go(-1)} aria-label="Photo précédente">
                  <Icon path={ICONS.prev} />
                </button>
                <button type="button" className="zoom-btn zoom-side zoom-side-next" onPointerDown={(event) => event.stopPropagation()} onClick={() => go(1)} aria-label="Photo suivante">
                  <Icon path={ICONS.next} />
                </button>
              </>
            )}
          </div>

          <footer className="zoom-foot">
            {count > 1 && (
              <ul className="zoom-thumbs">
                {images.map((image, position) => (
                  <li key={image.url}>
                    <button type="button" className="zoom-thumb" aria-label={`Voir la photo ${position + 1} sur ${count}`} aria-current={position === index ? 'true' : undefined} onClick={() => onIndexChange(position)}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={cloudinaryThumbnail(image.url, 120)} alt="" width={56} height={56} loading="lazy" decoding="async" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <p className="zoom-hint">Pincez, double-touchez ou utilisez la molette pour voir le produit de près.</p>
          </footer>
        </div>
      )}
    </dialog>
  );
}
