'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { shopHomeHref } from '@/lib/constants/admin-host';

/**
 * Navigation du back-office. Deux présentations du même menu (la feuille de style en affiche une seule selon l'écran) :
 * - « side » : barre latérale (ordinateur, ≥ 900 px), entrées regroupées sous de petits titres, repliable en rail d'icônes ;
 * - « tabs » : barre flottante en bas (téléphone et tablette) : TROIS onglets (Vente, Catalogue, Boutique). Un appui ouvre au-dessus une seconde barre avec les
 *   écrans de la section ; un second appui sur le même onglet la referme ; un appui sur un autre onglet passe à sa section.
 */
type Variant = 'side' | 'tabs';

const ICON_PROPS = {
  className: 'admin-nav-icon',
  width: 24,
  height: 24,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.9,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
  focusable: false,
};

const ICONS: Record<string, ReactNode> = {
  dashboard: (
    <svg {...ICON_PROPS}>
      <rect x="3.5" y="3.5" width="7" height="7" rx="2" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="2" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="2" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="2" />
    </svg>
  ),
  orders: (
    <svg {...ICON_PROPS}>
      <path d="M5.5 8h13l1 12.5h-15L5.5 8Z" />
      <path d="M9 8V6.5a3 3 0 0 1 6 0V8" />
    </svg>
  ),
  customers: (
    <svg {...ICON_PROPS}>
      <circle cx="12" cy="8" r="3.75" />
      <path d="M4.5 20.5c.6-3.8 3.7-6 7.5-6s6.9 2.2 7.5 6" />
    </svg>
  ),
  products: (
    <svg {...ICON_PROPS}>
      <path d="M3.5 12.2V4.5h7.7l9.3 9.3-7.7 7.7-9.3-9.3Z" />
      <circle cx="7.9" cy="8.9" r="1.1" />
    </svg>
  ),
  analytics: (
    <svg {...ICON_PROPS}>
      <path d="M4.5 20V11" />
      <path d="M10 20V5" />
      <path d="M15.5 20v-6.5" />
      <path d="M21 20H3" />
    </svg>
  ),
  infrastructure: (
    <svg {...ICON_PROPS}>
      <rect x="3.5" y="4.5" width="17" height="6" rx="1.6" />
      <rect x="3.5" y="13.5" width="17" height="6" rx="1.6" />
      <path d="M7 7.5h.01M7 16.5h.01M11 7.5h6M11 16.5h6" />
    </svg>
  ),
  settings: (
    <svg {...ICON_PROPS}>
      <circle cx="12" cy="12" r="3.1" />
      <path d="M12 3.2v2.1M12 18.7v2.1M3.2 12h2.1M18.7 12h2.1M5.8 5.8l1.5 1.5M16.7 16.7l1.5 1.5M18.2 5.8l-1.5 1.5M7.3 16.7l-1.5 1.5" />
    </svg>
  ),
  testimonials: (
    <svg {...ICON_PROPS}>
      <path d="M4 5.5h16v10.5H9.5L5.5 19.5V16H4V5.5Z" />
      <path d="M9 9.5h6M9 12.5h3.5" />
    </svg>
  ),
  feedback: (
    <svg {...ICON_PROPS}>
      <path d="m12 3.8 2.5 5.1 5.6.8-4.05 3.95.95 5.6L12 16.6 7 19.25l.95-5.6L3.9 9.7l5.6-.8L12 3.8Z" />
    </svg>
  ),
  game: (
    <svg {...ICON_PROPS}>
      <path d="M8 4.5h8v4.2a4 4 0 0 1-8 0V4.5Z" />
      <path d="M8 6H5.5v1.2a2.5 2.5 0 0 0 2.5 2.5M16 6h2.5v1.2a2.5 2.5 0 0 1-2.5 2.5" />
      <path d="M12 12.7V16M9 19.5h6M10 16h4l.5 3.5h-5l.5-3.5Z" />
    </svg>
  ),
  hero: (
    <svg {...ICON_PROPS}>
      <rect x="3.5" y="5" width="17" height="14" rx="2.2" />
      <path d="m10 9.5 4.5 2.5-4.5 2.5V9.5Z" />
    </svg>
  ),
  subscribers: (
    <svg {...ICON_PROPS}>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3 7 9 6 9-6" />
    </svg>
  ),
  campaigns: (
    <svg {...ICON_PROPS}>
      <path d="m22 2-7 20-4-9-9-4z" />
      <path d="M22 2 11 13" />
    </svg>
  ),
  promotions: (
    <svg {...ICON_PROPS}>
      <path d="M19 5 5 19" />
      <circle cx="7.5" cy="7.5" r="2.5" />
      <circle cx="16.5" cy="16.5" r="2.5" />
    </svg>
  ),
  receipt: (
    <svg {...ICON_PROPS}>
      <path d="M6 3.5h12v17l-2.4-1.6-2.3 1.6-2.3-1.6-2.3 1.6L6 20.5v-17Z" />
      <path d="M9.5 8h5M9.5 11.5h5M9.5 15h2.5" />
    </svg>
  ),
  shop: (
    <svg {...ICON_PROPS}>
      <path d="M4 9.5 5.5 4.5h13L20 9.5" />
      <path d="M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0" />
      <path d="M5.5 12.5v7h13v-7M10 19.5v-4h4v4" />
    </svg>
  ),
  categories: (
    <svg {...ICON_PROPS}>
      <path d="m12 3.5 8.5 4.6-8.5 4.6-8.5-4.6L12 3.5Z" />
      <path d="m3.5 12.2 8.5 4.6 8.5-4.6" />
      <path d="m3.5 16.3 8.5 4.6 8.5-4.6" />
    </svg>
  ),
};

interface NavItem {
  href: string;
  label: string;
  short: string;
  exact: boolean;
  icon: string;
  ownerOnly: boolean;
  /** Titre de groupe dans la barre latérale ; c'est aussi la section de la barre du bas. */
  group: 'Ventes' | 'Catalogue' | 'Boutique';
  /** Seulement dans la barre du bas du téléphone : l'ordinateur garde sa barre latérale telle quelle. */
  mobileOnly?: boolean;
  /** Ouvre un autre site dans un nouvel onglet (pas de page « courante »). */
  external?: boolean;
}

/** `group` : petit titre affiché au-dessus de la première entrée de chaque groupe dans la barre latérale. */
const ITEMS: readonly NavItem[] = [
  { href: '/admin', label: 'Tableau de bord', short: 'Accueil', exact: true, icon: 'dashboard', ownerOnly: false, group: 'Ventes' },
  { href: '/admin/commandes', label: 'Commandes', short: 'Commandes', exact: false, icon: 'orders', ownerOnly: false, group: 'Ventes' },
  { href: '/admin/clients', label: 'Clients', short: 'Clients', exact: false, icon: 'customers', ownerOnly: false, group: 'Ventes' },
  // Avis des clientes sur le site et le service ; la pastille compte les retours encore « Nouveau ».
  { href: '/admin/retours', label: 'Retours clients', short: 'Retours', exact: false, icon: 'feedback', ownerOnly: false, group: 'Ventes' },
  { href: '/admin/produits', label: 'Produits', short: 'Produits', exact: false, icon: 'products', ownerOnly: false, group: 'Catalogue' },
  // Vente sur place : la vendeuse compose un reçu pour une personne présente (src/components/admin/WalkInReceipt.tsx).
  { href: '/admin/recu', label: 'Reçu', short: 'Reçu', exact: false, icon: 'receipt', ownerOnly: false, group: 'Catalogue' },
  { href: '/admin/categories', label: 'Catégories', short: 'Catégories', exact: false, icon: 'categories', ownerOnly: false, group: 'Catalogue' },
  { href: '/admin/hero', label: 'Héro (accueil)', short: 'Héro', exact: false, icon: 'hero', ownerOnly: false, group: 'Catalogue' },
  { href: '/admin/promotions', label: 'Promotions', short: 'Promos', exact: false, icon: 'promotions', ownerOnly: false, group: 'Catalogue' },
  { href: '/admin/abonnes', label: 'Abonnées', short: 'Abonnées', exact: false, icon: 'subscribers', ownerOnly: false, group: 'Catalogue' },
  { href: '/admin/campagnes', label: 'Campagnes', short: 'Annonces', exact: false, icon: 'campaigns', ownerOnly: false, group: 'Catalogue' },
  { href: '/admin/temoignages', label: 'Témoignages', short: 'Avis', exact: false, icon: 'testimonials', ownerOnly: false, group: 'Catalogue' },
  // Modération du classement du mini-jeu : masquer un tricheur, supprimer un pseudo sur demande.
  { href: '/admin/classement', label: 'Classement du jeu', short: 'Jeu', exact: false, icon: 'game', ownerOnly: false, group: 'Catalogue' },
  // Statistiques de visites : réservées à la propriétaire (cahier §7.6).
  { href: '/admin/analytics', label: 'Analytics', short: 'Stats', exact: false, icon: 'analytics', ownerOnly: true, group: 'Boutique' },
  // Consommation des services (Neon, Cloudinary, Vercel, Resend) et alertes de seuil : réservée à la propriétaire.
  { href: '/admin/infrastructure', label: 'Infrastructure', short: 'Infra', exact: false, icon: 'infrastructure', ownerOnly: true, group: 'Boutique' },
  // Téléphone seulement : ouvre le site de la boutique (sur ordinateur, la barre latérale a déjà son propre accès).
  { href: '/', label: 'Voir la boutique', short: 'Boutique', exact: false, icon: 'shop', ownerOnly: false, group: 'Boutique', mobileOnly: true, external: true },
];

/** Les trois onglets de la barre du bas (téléphone). */
const TAB_GROUPS: readonly { group: NavItem['group']; label: string; icon: string }[] = [
  { group: 'Ventes', label: 'Vente', icon: 'orders' },
  { group: 'Catalogue', label: 'Catalogue', icon: 'products' },
  { group: 'Boutique', label: 'Boutique', icon: 'shop' },
];

const isCurrentItem = (item: NavItem, pathname: string): boolean => !item.external && (item.exact ? pathname === item.href : pathname.startsWith(item.href));
const badgeText = (count: number): string => (count > 99 ? '99+' : String(count));

export function AdminNav({ variant = 'side', isOwner = false, badges = {} }: { variant?: Variant; isOwner?: boolean; /** Pastille de comptage par adresse (ex. retours à lire). */ badges?: Record<string, number> }) {
  const pathname = usePathname();
  return variant === 'tabs' ? <TabsNav pathname={pathname} isOwner={isOwner} badges={badges} /> : <SideNav pathname={pathname} isOwner={isOwner} badges={badges} />;
}

interface NavProps {
  pathname: string;
  isOwner: boolean;
  badges: Record<string, number>;
}

function SideNav({ pathname, isOwner, badges }: NavProps) {
  const items = ITEMS.filter((item) => !item.mobileOnly && (isOwner || !item.ownerOnly));
  return (
    <nav aria-label="Navigation du back-office" className="admin-nav admin-nav-side">
      <ul>
        {items.map((item, index) => {
          const isCurrent = isCurrentItem(item, pathname);
          const badge = badges[item.href] ?? 0;
          const startsGroup = items[index - 1]?.group !== item.group;
          return (
            <li key={item.href}>
              {startsGroup && (
                <span className="admin-nav-group" aria-hidden="true">
                  {item.group}
                </span>
              )}
              <Link href={item.href} aria-current={isCurrent ? 'page' : undefined} aria-label={badge > 0 ? `${item.label} : ${badge} à lire` : item.label} title={item.label}>
                {ICONS[item.icon]}
                <span>{item.label}</span>
                {badge > 0 && (
                  <span className="admin-nav-badge" aria-hidden="true">
                    {badgeText(badge)}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function TabsNav({ pathname, isOwner, badges }: NavProps) {
  const [open, setOpen] = useState<NavItem['group'] | null>(null);
  const root = useRef<HTMLElement>(null);
  const items = ITEMS.filter((item) => isOwner || !item.ownerOnly);
  const groups = TAB_GROUPS.filter((tab) => items.some((item) => item.group === tab.group));

  // Un appui en dehors de la barre, ou la touche Échap, referme la seconde barre.
  useEffect(() => {
    if (open === null) return undefined;
    const close = (event: Event) => {
      if (event.type === 'keydown' && (event as KeyboardEvent).key !== 'Escape') return;
      if (event.type === 'pointerdown' && root.current?.contains(event.target as Node)) return;
      setOpen(null);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  const openItems = open ? items.filter((item) => item.group === open) : [];
  return (
    <nav ref={root} aria-label="Navigation du back-office" className="admin-nav admin-nav-tabs">
      {open && (
        <div className="admin-subnav" id="admin-subnav" role="group" aria-label={TAB_GROUPS.find((tab) => tab.group === open)?.label}>
          <ul>
            {openItems.map((item) => {
              const isCurrent = isCurrentItem(item, pathname);
              const badge = badges[item.href] ?? 0;
              return (
                <li key={item.href}>
                  <Link
                    href={item.external ? shopHomeHref(process.env.NEXT_PUBLIC_SITE_URL) : item.href}
                    aria-current={isCurrent ? 'page' : undefined}
                    aria-label={badge > 0 ? `${item.label} : ${badge} à lire` : item.label}
                    title={item.label}
                    {...(item.external ? { target: '_blank', rel: 'noopener' } : {})}
                  >
                    {ICONS[item.icon]}
                    <span>{item.short}</span>
                    {badge > 0 && (
                      <span className="admin-nav-badge" aria-hidden="true">
                        {badgeText(badge)}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <ul className="admin-tabs" style={{ gridTemplateColumns: `repeat(${groups.length}, minmax(0, 1fr))` }}>
        {groups.map((tab) => {
          const here = items.some((item) => item.group === tab.group && isCurrentItem(item, pathname));
          const badge = items.filter((item) => item.group === tab.group).reduce((sum, item) => sum + (badges[item.href] ?? 0), 0);
          const expanded = open === tab.group;
          return (
            <li key={tab.group}>
              <button
                type="button"
                className="admin-tab"
                aria-expanded={expanded}
                aria-controls={expanded ? 'admin-subnav' : undefined}
                data-current={here ? 'true' : undefined}
                onClick={() => setOpen(expanded ? null : tab.group)}
              >
                {ICONS[tab.icon]}
                <span>{tab.label}</span>
                {badge > 0 && (
                  <span className="admin-nav-badge" aria-hidden="true">
                    {badgeText(badge)}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
