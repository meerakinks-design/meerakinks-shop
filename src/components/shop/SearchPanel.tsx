'use client';

import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';
import { cloudinaryThumbnail } from '@/lib/cloudinary-url';
import type { LiveSearchStatus } from './useLiveSearch';

/** Une ligne cliquable de la liste : un produit (boutique) ou une commande, un client, un produit (back-office). */
export interface PanelItem {
  key: string;
  href: string;
  title: string;
  subtitle?: ReactNode;
  /** À droite : le prix, le montant, le nombre de commandes. */
  meta?: ReactNode;
  image?: { url: string; alt: string } | null;
  /** Pastille de couleur devant le sous-titre (variable CSS ou couleur). */
  dot?: string;
  /** Petite mention sous le titre (« Épuisé », statuts d'une commande). */
  note?: string | null;
}

export interface PanelGroup {
  key: string;
  title?: string;
  items: PanelItem[];
  /** Ligne sous le groupe : « + 3 autres », avec un lien si une page les montre. */
  more?: { label: string; href: string | null };
}

export interface PanelShortcut {
  key: string;
  label: string;
  hint: string;
  dot: string;
}

interface SearchPanelProps {
  id: string;
  groups: PanelGroup[];
  status: LiveSearchStatus;
  /** Une réponse existe pour le texte tapé (sinon la liste montrée est celle de la lettre d'avant). */
  fresh: boolean;
  /** Texte tapé, nettoyé : vide = la barre vient de s'ouvrir. */
  text: string;
  activeIndex: number;
  optionId: (index: number) => string;
  /** Phrases propres à la boutique ou au back-office. */
  copy: { prompt: string; empty: (text: string) => string; emptyHint: string | null; error: string };
  shortcuts?: readonly PanelShortcut[];
  onShortcut?: (shortcut: PanelShortcut) => void;
  onNavigate: () => void;
  /** Lien « Voir tous les résultats » en bas (back-office). */
  allHref?: string | null;
}

/**
 * Liste qui s'ouvre sous la loupe. Les lignes sont de vrais liens (clic, appui long, ouverture dans un nouvel onglet) ; les flèches du
 * clavier déplacent la sélection (`activeIndex`, annoncée par `aria-activedescendant` sur le champ) et Entrée ouvre la ligne choisie.
 * Les trois cas sans ligne sont dits en toutes lettres : recherche en cours, aucun résultat, recherche indisponible.
 */
export function SearchPanel({ id, groups, status, fresh, text, activeIndex, optionId, copy, shortcuts = [], onShortcut, onNavigate, allHref }: SearchPanelProps) {
  const count = groups.reduce((sum, group) => sum + group.items.length, 0);
  const waiting = text !== '' && (status === 'loading' || status === 'idle') && count === 0;
  const empty = text !== '' && status === 'ready' && fresh && count === 0;
  const failed = text !== '' && status === 'error';
  let index = -1;

  return (
    <div className="hs-panel" id={id} role="listbox" aria-label="Résultats de la recherche" data-busy={status === 'loading' ? 'true' : 'false'}>
      {text === '' && <p className="hs-note">{copy.prompt}</p>}
      {waiting && (
        <p className="hs-note" role="status">
          Recherche…
        </p>
      )}
      {failed && (
        <p className="hs-note" role="status">
          {copy.error}
        </p>
      )}
      {empty && (
        <p className="hs-note" role="status">
          {copy.empty(text)}
          {copy.emptyHint && <small>{copy.emptyHint}</small>}
        </p>
      )}

      {groups.map((group) => (
        <div key={group.key} className="hs-group" role="presentation">
          {group.title && <p className="hs-group-title">{group.title}</p>}
          <ul className="hs-list" role="presentation">
            {group.items.map((item) => {
              index += 1;
              const selected = index === activeIndex;
              return (
                <li key={item.key} role="presentation">
                  <Link href={item.href} id={optionId(index)} role="option" aria-selected={selected} className="hs-item" data-active={selected ? 'true' : 'false'} onClick={onNavigate} prefetch={false}>
                    {item.image !== undefined && (
                      item.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img className="hs-thumb" src={cloudinaryThumbnail(item.image.url, 112)} alt="" width={48} height={48} loading="lazy" decoding="async" />
                      ) : (
                        <span className="hs-thumb hs-thumb-empty" aria-hidden="true" />
                      )
                    )}
                    <span className="hs-text">
                      <span className="hs-title">{item.title}</span>
                      {(item.subtitle || item.dot) && (
                        <span className="hs-sub">
                          {item.dot && <span className="hs-dot" style={{ '--dot': item.dot } as CSSProperties} aria-hidden="true" />}
                          {item.subtitle}
                        </span>
                      )}
                      {item.note && <span className="hs-note-line">{item.note}</span>}
                    </span>
                    {item.meta && <span className="hs-meta">{item.meta}</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
          {group.more &&
            (group.more.href ? (
              <Link href={group.more.href} className="hs-more" onClick={onNavigate} prefetch={false}>
                {group.more.label}
              </Link>
            ) : (
              <p className="hs-more">{group.more.label}</p>
            ))}
        </div>
      ))}

      {shortcuts.length > 0 && (text === '' || empty) && (
        <div className="hs-chips" role="group" aria-label="Chercher par couleur">
          {shortcuts.map((shortcut) => (
            <button key={shortcut.key} type="button" className="hs-chip" onClick={() => onShortcut?.(shortcut)}>
              <span className="hs-dot" style={{ '--dot': shortcut.dot } as CSSProperties} aria-hidden="true" />
              <strong>{shortcut.label}</strong>
              <span>· {shortcut.hint}</span>
            </button>
          ))}
        </div>
      )}

      {allHref && count > 0 && (
        <Link href={allHref} className="hs-all" onClick={onNavigate} prefetch={false}>
          Voir tous les résultats
        </Link>
      )}
    </div>
  );
}
