'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import type { AdminLiveResult } from '@/lib/admin-search';
import { cleanShopQuery } from '@/lib/shop/search';
import { GAMME_DOT_COLOR, SEARCH_SHORTCUTS, type ProductSearchHit, type ProductSearchResponse } from '@/lib/shop/search-hit';
import { productPath } from '@/lib/constants/routes';
import { GooFilter } from './GooFilter';
import { Price, OldPrice } from './Price';
import { SearchPanel, type PanelGroup, type PanelItem, type PanelShortcut } from './SearchPanel';
import { useLiveSearch } from './useLiveSearch';
import { useSpringVar } from './useSpringVar';

/** Largeur maximale de la barre déployée (en px) : sur ordinateur elle ne mange pas l'en-tête, sur téléphone elle prend toute la place à gauche de la loupe. */
const BAR_MAX_WIDTH = 416;
/** Largeur maximale de la liste de résultats (en px). */
const PANEL_MAX_WIDTH = 440;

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
 * « gooey » (formes qui se rejoignent par un pont liquide, ressort repris de rabbit-shop).
 *
 * Boutique : pendant qu'on tape, une liste de produits s'ouvre sous la barre. Elle vient de la BASE (route /api/v1/search) : le nom, mais aussi
 * la couleur (« jaune », « orange », « marron »), la catégorie ou un mot de la description. Un clic ouvre la fiche du produit (/produit/<identifiant>) ;
 * sans résultat, la liste le dit (« Aucun produit »). Flèches ↑ ↓ pour choisir, Entrée pour ouvrir (le premier si rien n'est choisi).
 *
 * Back-office : même barre, mais la liste montre des commandes, des clients et des produits (route /api/v1/admin/search) ; Entrée sans choix
 * ouvre la page « Recherche » complète.
 *
 * Échap, un clic ailleurs ou la loupe sans texte : la barre se referme.
 */
export interface HeaderSearchProps {
  /** `admin` : même barre gooey dans l'en-tête du back-office ; elle cherche partout (commandes, clients, produits, montants) dans /admin/recherche. */
  variant?: 'shop' | 'admin';
}

const ADMIN_SEARCH_PATH = '/admin/recherche';
const ENDPOINTS = { shop: '/api/v1/search', admin: '/api/v1/admin/search' } as const;
const TEXTS = {
  shop: {
    placeholder: 'Rechercher un produit',
    open: 'Rechercher un produit',
    inputId: 'header-search-q',
    prompt: 'Un produit, ou une couleur :',
    empty: (text: string) => `Aucun produit ne correspond à « ${text} ».`,
    emptyHint: 'Essayez un nom, ou une couleur.',
    error: 'La recherche est indisponible pour le moment. Réessayez dans un instant.',
  },
  admin: {
    placeholder: 'Commande, client, téléphone, e-mail…',
    open: 'Rechercher dans le back-office',
    inputId: 'admin-search-q',
    prompt: 'Une référence, un nom, un numéro, un e-mail, une ville, un produit ou un montant.',
    empty: (text: string) => `Aucun résultat pour « ${text} ».`,
    emptyHint: 'Essayez une autre orthographe, quelques chiffres du numéro, ou un montant sans l’unité.',
    error: 'La recherche est indisponible pour le moment. Réessayez dans un instant.',
  },
} as const;

const SHORTCUTS: readonly PanelShortcut[] = SEARCH_SHORTCUTS.map(({ key, label, need }) => ({ key, label, hint: need, dot: GAMME_DOT_COLOR[key] }));

/** Prix d'un produit dans la devise choisie par le visiteur ; une offre garde son ancien prix barré. */
function HitPrice({ hit }: { hit: ProductSearchHit }) {
  const promo = hit.salePrice !== null && hit.salePrice < hit.price;
  return (
    <>
      {promo && <OldPrice amount={hit.price} />}
      <Price amount={promo ? (hit.salePrice as number) : hit.price} />
    </>
  );
}

function shopGroups(data: ProductSearchResponse | null): PanelGroup[] {
  if (!data || data.hits.length === 0) return [];
  const items: PanelItem[] = data.hits.map((hit) => ({
    key: hit.slug,
    href: productPath(hit.slug),
    title: hit.name,
    subtitle: hit.gamme ? `${hit.gamme.label} · ${hit.gamme.need}` : (hit.kind ?? hit.category ?? undefined),
    dot: hit.gamme ? GAMME_DOT_COLOR[hit.gamme.key] : undefined,
    meta: <HitPrice hit={hit} />,
    image: hit.image,
    note: hit.soldOut ? 'Épuisé' : null,
  }));
  const rest = data.total - data.hits.length;
  return [{ key: 'products', items, more: rest > 0 ? { label: `+ ${rest} autre${rest > 1 ? 's' : ''} produit${rest > 1 ? 's' : ''} : précisez votre recherche.`, href: null } : undefined }];
}

function adminGroups(data: AdminLiveResult | null): PanelGroup[] {
  if (!data) return [];
  return data.groups.map((group) => {
    const rest = group.total - group.hits.length;
    return {
      key: group.key,
      title: `${group.title} (${group.total})`,
      items: group.hits.map((hit) => ({ key: hit.id, href: hit.href, title: hit.title, subtitle: hit.subtitle, meta: hit.meta, note: hit.badge })),
      more: rest > 0 ? { label: `+ ${rest} autre${rest > 1 ? 's' : ''}${group.moreHref ? ' : voir la liste' : ' : précisez la recherche'}`, href: group.moreHref } : undefined,
    };
  });
}

export function HeaderSearch({ variant = 'shop' }: HeaderSearchProps) {
  const copy = TEXTS[variant];
  const { ref: rootRef, to, snap } = useSpringVar<HTMLDivElement>('--p');
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(-1);
  const waitingForEnter = useRef(false);

  const text = cleanShopQuery(query);
  const live = useLiveSearch<ProductSearchResponse | AdminLiveResult>(ENDPOINTS[variant], text, open);
  const fresh = live.status === 'ready' && live.text === text;
  const groups = useMemo(() => (variant === 'shop' ? shopGroups(live.data as ProductSearchResponse | null) : adminGroups(live.data as AdminLiveResult | null)), [variant, live.data]);
  const items = useMemo(() => groups.flatMap((group) => group.items), [groups]);
  const listId = `${copy.inputId}-list`;
  const optionId = (index: number) => `${copy.inputId}-opt-${index}`;
  const panelVisible = open && (variant === 'shop' || text !== '');
  const allHref = variant === 'admin' ? ((live.data as AdminLiveResult | null)?.allHref ?? null) : null;

  useEffect(() => {
    snap(0);
  }, [snap]);

  // Une nouvelle réponse ou un nouveau texte : on repart du début de la liste.
  useEffect(() => {
    setActive(-1);
  }, [live.data, text]);

  function openBar() {
    const root = rootRef.current;
    if (!root) return;
    // La barre part de la loupe et s'étend jusqu'au bord gauche de la page (au plus BAR_MAX_WIDTH) : sur téléphone elle passe sur le logo.
    const inner = root.closest('.header-inner, .admin-header-inner');
    const left = inner ? inner.getBoundingClientRect().left + (parseFloat(getComputedStyle(inner).paddingLeft) || 0) : 0;
    const rootRight = root.getBoundingClientRect().right;
    const available = rootRight - left;
    root.style.setProperty('--hs-w', `${Math.round(Math.min(available, BAR_MAX_WIDTH))}px`);
    // La liste de résultats est plus large que la barre quand la barre est étroite (téléphone) : elle va du bord gauche de l'en-tête vers la droite,
    // sous les boutons panier et menu, pour que les noms de produits ne soient pas coupés. Sur ordinateur elle reste calée sur la loupe.
    const innerRight = inner ? inner.getBoundingClientRect().right - (parseFloat(getComputedStyle(inner).paddingRight) || 0) : rootRight;
    const panelWidth = Math.min(Math.max(innerRight - left, available), PANEL_MAX_WIDTH);
    root.style.setProperty('--hs-panel-w', `${Math.round(panelWidth)}px`);
    root.style.setProperty('--hs-panel-shift', `${Math.round(Math.max(0, panelWidth - available))}px`);
    setOpen(true);
    to(1);
  }

  // Le champ n'est focalisable qu'une fois la barre ouverte (tabIndex 0) : on le focalise APRÈS le rendu, pas dans le clic.
  useEffect(() => {
    if (open) inputRef.current?.focus({ preventScroll: true });
  }, [open]);

  function closeBar() {
    waitingForEnter.current = false;
    setOpen(false);
    to(0);
    inputRef.current?.blur();
  }

  /** Une ligne a été ouverte (clic ou Entrée) : la barre se referme et se vide, la fiche s'ouvre. */
  function afterNavigate() {
    setQuery('');
    closeBar();
  }

  /** Ouvre la ligne `index` comme un clic : c'est un vrai lien, la navigation reste celle de Next (sans rechargement). */
  function openItem(index: number): boolean {
    const link = document.getElementById(optionId(index));
    if (!(link instanceof HTMLElement)) return false;
    link.click();
    return true;
  }

  function submit(event?: FormEvent) {
    event?.preventDefault();
    if (!text) {
      closeBar();
      return;
    }
    if (active >= 0 && openItem(active)) return;
    if (variant === 'admin') {
      window.location.assign(`${ADMIN_SEARCH_PATH}?q=${encodeURIComponent(text)}`);
      return;
    }
    // Boutique : Entrée sans choix ouvre le premier produit trouvé ; la réponse n'est pas encore là : on l'attend.
    if (fresh) {
      if (items.length > 0) openItem(0);
    } else {
      waitingForEnter.current = true;
    }
  }

  useEffect(() => {
    if (waitingForEnter.current && fresh) {
      waitingForEnter.current = false;
      if (items.length > 0) openItem(0);
    }
    // openItem ne dépend que du DOM : on ne réagit qu'à l'arrivée d'une réponse.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fresh, items.length]);

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!panelVisible || items.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((current) => (current + 1) % items.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((current) => (current <= 0 ? items.length - 1 : current - 1));
    }
  }

  // La ligne choisie au clavier reste visible dans la liste.
  useEffect(() => {
    if (active >= 0) document.getElementById(optionId(active))?.scrollIntoView({ block: 'nearest' });
    // optionId ne dépend que de l'identifiant du champ.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  function onToggle() {
    if (!open) openBar();
    else if (text) submit();
    else closeBar();
  }

  function onShortcut(shortcut: PanelShortcut) {
    setQuery(shortcut.label);
    inputRef.current?.focus({ preventScroll: true });
  }

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) closeBar();
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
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
        <label className="visually-hidden" htmlFor={copy.inputId}>
          {copy.open}
        </label>
        <input
          ref={inputRef}
          id={copy.inputId}
          name="q"
          type="search"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={panelVisible}
          {...(panelVisible ? { 'aria-controls': listId } : {})}
          {...(panelVisible && active >= 0 ? { 'aria-activedescendant': optionId(active) } : {})}
          value={query}
          onChange={(event) => {
            waitingForEnter.current = false;
            setQuery(event.target.value.slice(0, 80));
          }}
          onKeyDown={onKeyDown}
          placeholder={copy.placeholder}
          maxLength={80}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="search"
          tabIndex={open ? 0 : -1}
        />
      </form>
      <button type="button" className="hs-toggle" onClick={onToggle} aria-expanded={open} aria-label={open && text ? 'Lancer la recherche' : open ? 'Fermer la recherche' : copy.open}>
        <SearchIcon />
      </button>

      {panelVisible && (
        <SearchPanel
          id={listId}
          groups={groups}
          status={live.status}
          fresh={fresh}
          text={text}
          activeIndex={active}
          optionId={optionId}
          copy={copy}
          shortcuts={variant === 'shop' ? SHORTCUTS : []}
          onShortcut={onShortcut}
          onNavigate={afterNavigate}
          allHref={allHref}
        />
      )}
    </div>
  );
}
