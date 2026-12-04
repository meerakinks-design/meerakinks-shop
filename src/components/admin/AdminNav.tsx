'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { CSSProperties, ReactNode } from 'react';

/**
 * Navigation du back-office. Deux présentations du même menu (la feuille de style en affiche une seule selon l'écran) :
 * - « side » : barre latérale (ordinateur, ≥ 900 px), entrées regroupées sous de petits titres, repliable en rail d'icônes ;
 * - « tabs » : barre flottante en bas (téléphone et tablette) : une seule rangée, icônes seules sur petit écran.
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
  categories: (
    <svg {...ICON_PROPS}>
      <path d="m12 3.5 8.5 4.6-8.5 4.6-8.5-4.6L12 3.5Z" />
      <path d="m3.5 12.2 8.5 4.6 8.5-4.6" />
      <path d="m3.5 16.3 8.5 4.6 8.5-4.6" />
    </svg>
  ),
};

/** `group` : petit titre affiché au-dessus de la première entrée de chaque groupe dans la barre latérale. */
const ITEMS = [
  { href: '/admin', label: 'Tableau de bord', short: 'Accueil', exact: true, icon: 'dashboard', ownerOnly: false, group: 'Ventes' },
  { href: '/admin/commandes', label: 'Commandes', short: 'Commandes', exact: false, icon: 'orders', ownerOnly: false, group: 'Ventes' },
  { href: '/admin/clients', label: 'Clients', short: 'Clients', exact: false, icon: 'customers', ownerOnly: false, group: 'Ventes' },
  { href: '/admin/produits', label: 'Produits', short: 'Produits', exact: false, icon: 'products', ownerOnly: false, group: 'Catalogue' },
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
] as const;

export function AdminNav({ variant = 'side', isOwner = false }: { variant?: Variant; isOwner?: boolean }) {
  const pathname = usePathname();
  const items = ITEMS.filter((item) => isOwner || !item.ownerOnly);
  return (
    <nav aria-label="Navigation du back-office" className={`admin-nav admin-nav-${variant}`}>
      <ul style={variant === 'tabs' ? ({ '--tabs-count': items.length } as CSSProperties) : undefined}>
        {items.map((item, index) => {
          const isCurrent = item.exact ? pathname === item.href : pathname.startsWith(item.href);
          const startsGroup = variant === 'side' && items[index - 1]?.group !== item.group;
          return (
            <li key={item.href}>
              {startsGroup && (
                <span className="admin-nav-group" aria-hidden="true">
                  {item.group}
                </span>
              )}
              {/* Sur petit écran la barre du bas n'affiche que les icônes : le nom complet reste lu et visible au survol. */}
              <Link href={item.href} aria-current={isCurrent ? 'page' : undefined} aria-label={item.label} title={item.label}>
                {ICONS[item.icon]}
                <span>{variant === 'tabs' ? item.short : item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
