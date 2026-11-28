import { GAMME_KEYS, GAMMES } from '@/content/catalogue';
import { SHOWCASE } from '@/content/vitrine';
import type { ShowcaseGroup } from '@/lib/shop/catalogue';
import { GammeDot } from './ShowcaseCard';
import { ShowcaseGrid } from './ShowcaseGrid';

/** Code couleur du dossier : jaune = lavage et pousse, orange = hydratation, marron = nutrition. */
export function GammeLegend() {
  return (
    <ul className="gamme-legend" aria-label={SHOWCASE.legendLabel}>
      {GAMME_KEYS.map((key) => (
        <li key={key}>
          <GammeDot gamme={key} />
          <span>
            <strong>{GAMMES[key].label}</strong> · {GAMMES[key].need}
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * La boutique de la landing : la légende des couleurs, puis un groupe par catégorie — chaque soin, puis les duos, puis la gamme
 * complète. Les titres de groupe sont des h3 (le h2 est le titre de la section, dans la landing) et les cartes des h4.
 * Les groupes viennent de la base (catégories et ordre du back-office) ; sans produit publié, un message l'annonce.
 */
export function ShowcaseGroups({ groups }: { groups: readonly ShowcaseGroup[] }) {
  if (groups.length === 0) return <p className="empty-state showcase-empty">{SHOWCASE.empty}</p>;
  const hasColors = groups.some((group) => group.cards.some((card) => card.gamme !== null));
  return (
    <div className="showcase-groups">
      {hasColors && <GammeLegend />}
      {groups.map((group, index) => (
        <section key={group.key} id={`boutique-${group.key}`} className="showcase-group" aria-labelledby={`vitrine-${group.key}`}>
          <header className="showcase-group-head">
            <h3 id={`vitrine-${group.key}`} className="showcase-group-title">
              {group.name}
            </h3>
            {group.description && <p>{group.description}</p>}
          </header>
          <ShowcaseGrid cards={group.cards} priorityCount={index === 0 ? 2 : 0} />
        </section>
      ))}
    </div>
  );
}
