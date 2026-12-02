'use client';

import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { SHOP_SEARCH_EVENT, cleanShopQuery, shopSearchHref } from '@/lib/shop/search';
import { GooFilter } from './GooFilter';
import { useSpringVar } from './useSpringVar';

/** Largeur maximale de la barre déployée (en px) : sur ordinateur elle ne mange pas l'en-tête, sur téléphone elle prend toute la place à gauche de la loupe. */
const BAR_MAX_WIDTH = 416;

function SearchIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" focusable="false">
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m15.5 15.5 5 5" />
    </svg>
  );
}

/** Les deux couches (bordure marron, puis fond clair 2 px plus petit) donnent un contour au « gooey » : le filtre ne peut pas dessiner une bordure. */
function GooLayer({ kind }: { kind: 'edge' | 'fill' }) {
  return (
    <div className={`hs-goo hs-goo-${kind}`} aria-hidden="true">
      <span className="hs-blob hs-blob-bar" />
      <span className="hs-blob hs-blob-dot" />
    </div>
  );
}

/**
 * Loupe de l'en-tête (remplace l'ancien bouton « Commander ») : au clic, la barre de recherche sort de la loupe vers la gauche avec l'effet
 * « gooey » (formes qui se rejoignent par un pont liquide, ressort repris de rabbit-shop). Entrée ou la loupe : lance la recherche dans le catalogue
 * (filtrage immédiat sur la landing, sinon on y retourne avec la recherche). Échap, un clic ailleurs ou la loupe sans texte : la barre se referme.
 */
export function HeaderSearch() {
  const { ref: rootRef, to, snap } = useSpringVar<HTMLDivElement>('--p');
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  useEffect(() => {
    snap(0);
  }, [snap]);

  function openBar() {
    const root = rootRef.current;
    if (!root) return;
    // La barre part de la loupe et s'étend jusqu'au bord gauche de la page (au plus BAR_MAX_WIDTH) : sur téléphone elle passe sur le logo.
    const inner = root.closest('.header-inner');
    const left = inner ? inner.getBoundingClientRect().left + (parseFloat(getComputedStyle(inner).paddingLeft) || 0) : 0;
    const available = root.getBoundingClientRect().right - left;
    root.style.setProperty('--hs-w', `${Math.round(Math.min(available, BAR_MAX_WIDTH))}px`);
    setOpen(true);
    to(1);
    inputRef.current?.focus();
  }

  function closeBar() {
    setOpen(false);
    to(0);
    inputRef.current?.blur();
  }

  function submit(event?: FormEvent) {
    event?.preventDefault();
    const text = cleanShopQuery(query);
    if (!text) {
      closeBar();
      return;
    }
    if (window.location.pathname === '/') {
      window.dispatchEvent(new CustomEvent(SHOP_SEARCH_EVENT, { detail: { query: text } }));
      document.getElementById('boutique')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      closeBar();
    } else {
      window.location.assign(shopSearchHref(text));
    }
  }

  function onToggle() {
    if (!open) openBar();
    else if (cleanShopQuery(query)) submit();
    else closeBar();
  }

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) closeBar();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeBar();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
    // closeBar ne dépend que de refs stables : on ne réabonne pas à chaque frappe.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <div className="hs" ref={rootRef} data-open={open ? 'true' : 'false'}>
      <GooFilter id="goo-search" blur={5} />
      <GooLayer kind="edge" />
      <GooLayer kind="fill" />
      <form className="hs-field" role="search" onSubmit={submit} aria-hidden={!open}>
        <label className="visually-hidden" htmlFor="header-search-q">
          Rechercher un produit
        </label>
        <input
          ref={inputRef}
          id="header-search-q"
          name="q"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value.slice(0, 80))}
          placeholder="Rechercher un produit"
          maxLength={80}
          autoComplete="off"
          enterKeyHint="search"
          tabIndex={open ? 0 : -1}
        />
      </form>
      <button type="button" className="hs-toggle" onClick={onToggle} aria-expanded={open} aria-label={open && cleanShopQuery(query) ? 'Lancer la recherche' : open ? 'Fermer la recherche' : 'Rechercher un produit'}>
        <SearchIcon />
      </button>
    </div>
  );
}
