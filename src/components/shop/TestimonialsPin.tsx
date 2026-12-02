'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { cloudinaryResponsive } from '@/lib/cloudinary-url';
import { distributeColumns, wallExtra, wallProgress, type WallItem } from '@/lib/shop/testimonial-wall';
import { VoiceCard } from './ClientFeedback';

interface TestimonialsPinProps {
  /** Titre et texte d'introduction de la section (rendus côté serveur). Dans le mur épinglé, ils restent en haut de l'écran. */
  head: ReactNode;
  /** Version « à plat » (téléphone, ou animations réduites) : retours écrits puis slide des captures, rendus côté serveur. */
  children: ReactNode;
  /** Retours écrits puis captures, dans l'ordre. Les futures captures publiées dans le back-office s'ajoutent à la suite. */
  items: readonly WallItem[];
  region: string;
  /** Modèle avec {position} et {total}. */
  slide: string;
}

const PIN_QUERY = '(min-width: 900px) and (prefers-reduced-motion: no-preference)';
const SHOT_WIDTHS = [360, 540] as const;
const SHOT_SIZES = '15rem';

/**
 * Section témoignages sur ordinateur : un écran entier épinglé (position: sticky) pendant que les retours écrits, puis les captures d'écran,
 * montent dans trois colonnes au rythme du défilement (celui de Lenis : il déclenche les mêmes événements de défilement). Quand le dernier
 * témoignage est passé, la page reprend son cours. Le défilement vers le bas fait monter le mur, le défilement vers le haut le redescend.
 * Téléphone, tablette étroite ou « mouvement réduit » : la version à plat (children), inchangée, est affichée à la place.
 * Le mur n'est monté qu'après l'affichage (aucun texte en double dans le HTML du serveur).
 */
export function TestimonialsPin({ head, children, items, region, slide }: TestimonialsPinProps) {
  const [pinned, setPinned] = useState(false);

  useEffect(() => {
    const query = window.matchMedia(PIN_QUERY);
    const update = () => setPinned(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  if (!pinned || items.length === 0) {
    return (
      <>
        {head}
        {children}
      </>
    );
  }
  return <PinnedWall head={head} items={items} region={region} slide={slide} />;
}

function PinnedWall({ head, items, region, slide }: Omit<TestimonialsPinProps, 'children'>) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLDivElement>(null);
  const columns = useMemo(() => distributeColumns(items), [items]);
  const total = items.length;
  let position = 0;

  useEffect(() => {
    const wrap = wrapRef.current;
    const field = fieldRef.current;
    if (!wrap || !field) return undefined;
    const cols = Array.from(wrap.querySelectorAll<HTMLElement>('.tpin-col'));
    let extra = 1;
    let frame = 0;

    const update = () => {
      frame = 0;
      wrap.style.setProperty('--tp', wallProgress(-wrap.getBoundingClientRect().top, extra).toFixed(4));
    };
    const measure = () => {
      const visible = field.clientHeight;
      const travels = cols.map((col) => Math.max(0, col.offsetHeight - visible));
      cols.forEach((col, index) => col.style.setProperty('--travel', `${Math.round(travels[index] ?? 0)}px`));
      extra = Math.round(wallExtra(travels, window.innerHeight));
      wrap.style.setProperty('--tpin-extra', `${extra}px`);
      update();
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    measure();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', measure);
    const observer = new ResizeObserver(measure);
    cols.forEach((col) => observer.observe(col));
    observer.observe(field);
    void document.fonts?.ready.then(measure);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', measure);
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [columns]);

  return (
    <div ref={wrapRef} className="tpin" role="region" aria-label={region}>
      <div className="tpin-stage">
        {head}
        <div ref={fieldRef} className="tpin-field">
          <div className="tpin-cols">
            {columns.map((column, columnIndex) => (
              <ul key={columnIndex} className="tpin-col">
                {column.map((item) => {
                  position += 1;
                  return item.kind === 'voice' ? (
                    <li key={item.key} className="tpin-item tpin-voice" data-tilt={position % 2 === 0 ? 'right' : 'left'}>
                      <VoiceCard entry={item.entry} tone={item.tone} />
                    </li>
                  ) : (
                    <li key={item.key} className="tpin-item tpin-shot" data-tilt={position % 2 === 0 ? 'right' : 'left'} aria-label={slide.replace('{position}', String(position)).replace('{total}', String(total))}>
                      <div className="testi-frame">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img {...cloudinaryResponsive(item.shot.url, SHOT_WIDTHS)} sizes={SHOT_SIZES} alt={item.shot.alt} width={405} height={720} decoding="async" draggable={false} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            ))}
          </div>
        </div>
        <div className="tpin-progress" aria-hidden="true">
          <span />
        </div>
      </div>
    </div>
  );
}
