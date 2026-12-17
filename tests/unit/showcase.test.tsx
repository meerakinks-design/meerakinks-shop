import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CartProvider } from '@/components/shop/CartProvider';
import { FichePrice } from '@/components/shop/FichePrice';
import { ProductFiche, type FicheProduct } from '@/components/shop/ProductFiche';
import { ShowcaseGrid } from '@/components/shop/ShowcaseGrid';
import { ShowcaseAdd } from '@/components/shop/ShowcaseAdd';
import { ShowcaseGroups } from '@/components/shop/ShowcaseGroups';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { CATALOGUE, CATALOGUE_CATEGORIES, COMMON } from '@/content/catalogue';
import { formatFcfa } from '@/lib/money';
import { COMPLETE_RANGE_SLUG, SEED_ROWS, SHOP_ORDER, findEntry, groupShowcase, relatedOfferSlugs, type FicheCardRow, type ShowcaseRow } from '@/lib/shop/catalogue';

// Le catalogue tel que le seed l'enregistre en base, avec des photos Cloudinary : ce que la vitrine lit réellement.
const cloud = (slug: string, n = 1) => `https://res.cloudinary.com/demo/image/upload/v1700000000/boutique/products/${slug}-${n}.webp`;
const categories = Object.fromEntries(CATALOGUE_CATEGORIES.map((category) => [category.slug, { id: `cat-${category.slug}`, name: category.name, slug: category.slug, description: category.description, position: category.position }]));
const seedRow = (slug: string) => SEED_ROWS.find((row) => row.slug === slug)!;
const cardRow = (slug: string): FicheCardRow => {
  const row = seedRow(slug);
  return { id: `id-${slug}`, slug, name: row.name, price: row.price, salePrice: row.salePrice, characteristics: row.characteristics, image: { url: cloud(slug), alt: row.images[0]!.alt } };
};
const SHOWCASE_ROWS: ShowcaseRow[] = SHOP_ORDER.map((entry) => ({ ...cardRow(entry.slug), category: categories[entry.category]! }));
const product = (slug: string): FicheProduct => {
  const row = seedRow(slug);
  return { slug, name: row.name, description: row.description, price: row.price, salePrice: row.salePrice, characteristics: row.characteristics, usageAdvice: row.usageAdvice, images: row.images.map((image, index) => ({ url: cloud(slug, index + 1), alt: image.alt })) };
};
const soon = <p className="fiche-soon">Commande bientôt disponible. <a href="/#contact">Une question ? Écrivez-nous</a></p>;
const fiche = (slug: string) => {
  const entry = findEntry(slug)!;
  const components = 'contains' in entry ? entry.contains.map(cardRow) : [];
  return renderToStaticMarkup(<ProductFiche product={product(slug)} components={components} offers={relatedOfferSlugs(entry).map(cardRow)} order={soon} />);
};
const count = (html: string, pattern: RegExp) => html.match(pattern)?.length ?? 0;
// Les cartes portent un bouton « + » (panier) : elles se rendent dans un <CartProvider>, comme dans le layout du site.
const withCart = (node: React.ReactNode) => renderToStaticMarkup(<CartProvider>{node}</CartProvider>);
const css = (file: string) => readFileSync(path.join(process.cwd(), 'src/styles', file), 'utf8');
const esc = (text: string) => text.replace(/&/g, '&amp;'); // le « & » des textes est échappé dans le HTML

describe('vitrine : la boutique en trois groupes (lue en base)', () => {
  const html = withCart(<ShowcaseGroups groups={groupShowcase(SHOWCASE_ROWS)} />);

  it('affiche chaque soin, puis les duos, puis la gamme complète, avec leur titre de groupe', () => {
    expect(count(html, /<section /g)).toBe(3);
    expect([...html.matchAll(/class="showcase-group-title">([^<]+)</g)].map((match) => match[1])).toEqual(['Nos soins', 'Nos duos', 'La gamme complète']);
    expect(count(html, /class="showcase-cell"/g)).toBe(10);
  });

  it('range les dix cartes dans l’ordre de la base : jaune, orange, marron, puis les duos, puis la gamme complète', () => {
    const names = [...html.matchAll(/<h4 class="showcase-name">([^<]+)</g)].map((match) => match[1]);
    expect(names).toEqual(['Mousse Kinky', 'Elixir Wunter', 'SLIK', 'Brume', 'Fluffy Kinks', 'Velvet', 'Duo jaune', 'Duo orange', 'Duo marron', 'Gamme Kinks complète']);
  });

  it('répartit les dispositions par groupe : six pour les soins, trois pour les duos, une seule en grand pour la gamme', () => {
    const groups = html.split('<section ').slice(1);
    expect([0, 1, 2, 3, 4, 5].every((slot) => groups[0]!.includes(`data-slot="${slot}"`))).toBe(true);
    expect(count(groups[1]!, /class="showcase-cell"/g)).toBe(3);
    expect(groups[2]).toContain('data-single="true"');
  });

  it('chaque carte mène à sa fiche /produit/<id>, avec une photo Cloudinary et un bouton « + » pour le panier', () => {
    expect(count(html, /class="showcase-link"/g)).toBe(10);
    for (const entry of CATALOGUE) expect(html).toContain(`href="/produit/${entry.slug}"`);
    expect(count(html, /<img /g)).toBe(10);
    expect(html).toContain('res.cloudinary.com');
    expect(count(html, /class="showcase-add-btn"/g)).toBe(10);
  });

  it('affiche le PRIX réel sous le sous-titre, à la place de la contenance : prix du soin ; pour une offre, l’ancien prix barré puis le prix réel et l’économie ; jamais de poids', () => {
    const lines = [...html.matchAll(/class="showcase-size showcase-price">(.*?)<\/a>/g)].map((match) => match[1]!.replace(/<[^>]+>/g, '').trim());
    expect(lines).toHaveLength(10);
    for (const line of lines) {
      expect(line).toMatch(/FCFA/);
      expect(line).not.toMatch(/\d\s?(ml|g)\b/i);
    }
    // Un soin seul : un seul prix, rien de barré.
    for (const slug of ['fluffy-kinks', 'slik', 'velvet']) expect(lines).toContain(formatFcfa(seedRow(slug).price));
    // Une offre (3 duos + la gamme complète) : ancien prix (somme des soins), prix réel, économie, dans cet ordre.
    for (const slug of ['duo-jaune', 'duo-orange', 'duo-marron', COMPLETE_RANGE_SLUG]) {
      const row = seedRow(slug);
      const sale = row.salePrice!;
      expect(lines).toContain(`${formatFcfa(row.price)} ${formatFcfa(sale)}Économie : ${formatFcfa(row.price - sale)}`);
    }
    expect(count(html, /<s /g)).toBe(4);
    expect(html).toContain('aria-label="Ancien prix ' + formatFcfa(seedRow('duo-jaune').price) + '"');
  });

  it('ne met aucun bouton à l’intérieur du lien de la carte (un bouton dans un lien est invalide)', () => {
    expect(html).not.toMatch(/<a [^>]*class="showcase-link"[^>]*>(?:(?!<\/a>).)*<button/s);
    expect(html).toContain('aria-label="Ajouter Fluffy Kinks au panier"');
  });

  it('pas de sélecteur − 1 + sur les cartes : il est sur la fiche et dans le panier', () => {
    expect(html).not.toContain('class="stepper');
    expect(html).not.toContain('Diminuer la quantité');
  });

  it('colore chaque carte selon sa gamme (jaune, orange, marron), avec un défaut pour la gamme complète', () => {
    for (const gamme of ['jaune', 'orange', 'marron']) expect(html).toContain(`data-gamme="${gamme}"`);
    expect(html).toContain('data-gamme="none"');
  });

  it('une carte épuisée n’a pas de bouton « + », un produit au stock non suivi en a un', () => {
    const soldOut = withCart(<ShowcaseGroups groups={groupShowcase([{ ...SHOWCASE_ROWS[0]!, stock: 0 }, { ...SHOWCASE_ROWS[1]!, stock: 3 }])} />);
    expect(count(soldOut, /class="showcase-add-btn"/g)).toBe(1);
    expect(withCart(<ShowcaseAdd product={{ id: 'x', name: 'Slik', price: 6000, salePrice: null, stock: null }} />)).toContain('class="showcase-add-btn"');
    const grey = withCart(<ShowcaseAdd product={{ id: 'x', name: 'Slik', price: 6000, salePrice: null, stock: 0 }} />);
    expect(grey).toContain('showcase-add-btn is-disabled');
    expect(grey).toMatch(/<button[^>]*disabled/);
    expect(soldOut).toContain('sold-out-mark');
  });

  it('le CSS : « + » au survol sur ordinateur, toujours visible au toucher, posé sur la photo (même rapport que la photo)', () => {
    const showcase = css('showcase.css');
    expect(showcase).toMatch(/@media \(hover: hover\) and \(pointer: fine\)[^}]*\.showcase-add-btn \{ opacity: 0;/s);
    expect(showcase).toContain('aspect-ratio: var(--ratio, 3 / 4)');
    expect(showcase).toContain("[data-gamme='marron']");
    expect(showcase).toContain('var(--radius-blob)');
  });

  it('adapte la photo à la largeur d’écran (Cloudinary : format et qualité automatiques)', () => {
    expect(html).toContain('f_auto,q_auto,w_320');
    expect(html).toContain('f_auto,q_auto,w_864');
  });

  it('marque les quatre offres d’une pastille « Offre » (trois duos et la gamme complète)', () => {
    expect(count(html, /class="showcase-offer"/g)).toBe(4);
  });

  it('décrit chaque carte par son sous-titre d’étiquette, lu dans les champs de l’admin (la contenance et le besoin sont sur la fiche)', () => {
    expect(html).toContain(esc('Shampoing ambunu & shikakai'));
    expect(html).toContain(esc('Mousse Kinky + Elixir Wunter'));
  });

  it('rappelle le code couleur : jaune = lavage et pousse, orange = hydratation, marron = nutrition', () => {
    const legend = html.slice(html.indexOf('gamme-legend'), html.indexOf('</ul>'));
    for (const text of ['Jaune', 'lavage et pousse', 'hydratation', 'nutrition']) expect(legend).toContain(text);
    expect(count(legend, /class="gamme-dot"/g)).toBe(3);
  });

  it('charge tout de suite les deux premières photos du premier groupe, et laisse les autres en chargement différé', () => {
    expect(count(html, /loading="eager"/g)).toBe(2);
    expect(count(html, /loading="lazy"/g)).toBe(8);
  });

  it('est identique à chaque rendu (pas d’erreur d’hydratation)', () => {
    expect(withCart(<ShowcaseGroups groups={groupShowcase(SHOWCASE_ROWS)} />)).toBe(html);
  });

  it('une base sans produit publié affiche un message, pas une grille vide', () => {
    const empty = withCart(<ShowcaseGroups groups={[]} />);
    expect(empty).toContain('Les produits arrivent bientôt.');
    expect(empty).not.toContain('showcase-grid');
    expect(renderToStaticMarkup(<ShowcaseGrid cards={[]} />)).toBe('<ul class="showcase-grid" data-single="false"></ul>');
  });

  it('reprend les noms et la description des catégories saisis dans l’admin', () => {
    const renamed = groupShowcase(SHOWCASE_ROWS.map((row) => (row.category?.slug === 'duos' ? { ...row, category: { ...row.category, name: 'Les duos', description: 'Deux soins, un prix.' } } : row)));
    const out = withCart(<ShowcaseGroups groups={renamed} />);
    expect(out).toContain('>Les duos<');
    expect(out).toContain('Deux soins, un prix.');
  });

  it('affiche une carte sans photo avec un repère, sans casser la grille', () => {
    const out = withCart(<ShowcaseGroups groups={groupShowcase([{ ...SHOWCASE_ROWS[0]!, image: null }])} />);
    expect(out).toContain('Photo à venir');
  });
});

describe('prix : règle du dossier produit, montants de la base', () => {
  it('un soin seul : un seul prix, sans ancien prix ni économie', () => {
    const html = renderToStaticMarkup(<FichePrice price={8000} salePrice={null} />);
    expect(html).toContain(formatFcfa(8000));
    expect(html).not.toMatch(/<s[ >]/);
    expect(html).not.toContain('Économie');
  });

  it('une offre : l’ancien prix barré d’un seul trait, puis le prix réel en évidence, puis l’économie', () => {
    const html = renderToStaticMarkup(<FichePrice price={10500} salePrice={10000} />);
    const old = html.indexOf(`<s aria-label="Ancien prix ${formatFcfa(10500)}">${formatFcfa(10500)}</s>`);
    const real = html.indexOf(`<strong class="fiche-price-now">${formatFcfa(10000)}</strong>`);
    const saving = html.indexOf(`Économie : ${formatFcfa(500)}`);
    expect(old).toBeGreaterThanOrEqual(0);
    expect(real).toBeGreaterThan(old);
    expect(saving).toBeGreaterThan(real);
    expect(count(html, /<s[ >]/g)).toBe(1);
    expect(html).not.toContain('<del');
  });

  it.each([
    ['duo-orange', 12000, 11500, 500],
    ['duo-marron', 12000, 11500, 500],
    [COMPLETE_RANGE_SLUG, 34500, 32500, 2000],
  ])('%s enregistré par le seed : %i FCFA barré, %i FCFA, économie %i FCFA', (slug, regular, price, saving) => {
    const row = seedRow(slug);
    const html = renderToStaticMarkup(<FichePrice price={row.price} salePrice={row.salePrice} />);
    expect(html).toContain(`>${formatFcfa(regular)}</s>`);
    expect(html).toContain(`>${formatFcfa(price)}</strong>`);
    expect(html).toContain(`Économie : ${formatFcfa(saving)}`);
  });

  it('suit le prix modifié dans l’admin : rien n’est figé dans le code', () => {
    const html = renderToStaticMarkup(<FichePrice price={9000} salePrice={null} />);
    expect(html).toContain(formatFcfa(9000));
    expect(html).not.toContain(formatFcfa(8000));
  });
});

describe('fiche d’un soin (champs de l’admin)', () => {
  it('affiche un seul titre h1, la couleur, le sous-titre, le prix et la fiche express', () => {
    const page = fiche('mousse-kinky');
    expect(count(page, /<h1[ >]/g)).toBe(1);
    expect(page).toContain('>Mousse Kinky</h1>');
    expect(page).toContain('Gamme jaune · lavage et pousse');
    expect(page).toContain(esc('Shampoing ambunu & shikakai'));
    expect(page).toContain(formatFcfa(6000));
    for (const text of ['Contenance', '300 ml', 'Type', 'Shampoing', 'Bienfaits', 'Nettoyant et démêlant']) expect(page).toContain(text);
  });

  it('montre l’emplacement de commande qu’on lui donne : « bientôt disponible » ici, un bouton d’achat quand la commande ouvre', () => {
    expect(fiche('slik')).toContain('Commande bientôt disponible.');
    const open = renderToStaticMarkup(<ProductFiche product={product('slik')} order={<button type="button">Ajouter au panier</button>} />);
    expect(open).toContain('Ajouter au panier');
    expect(open).not.toContain('Commande bientôt disponible.');
  });

  it('détaille le mode d’emploi en étapes numérotées, les précautions et les ingrédients de l’étiquette', () => {
    const page = fiche('elixir-wunter');
    const steps = page.slice(page.indexOf('class="fiche-steps"'), page.indexOf('</ol>'));
    expect(count(steps, /<li>/g)).toBe(5);
    expect(page).toContain('Masser du bout des doigts pendant 2 à 5 minutes.');
    expect(page).toContain('Faire un test sur le poignet avant la première utilisation.');
    expect(page).toContain('Simmondsia Chinensis Seed Oil, Olea Europaea Fruit Oil');
    expect(page).toContain('Eugenol.');
  });

  it('reprend les mentions de l’étiquette : PAO de 12 mois, fabrication en Côte d’Ivoire, contact en lien', () => {
    const page = fiche('brume');
    expect(page).toContain(`PAO : ${COMMON.shelfLife}.`);
    expect(page).toContain(esc(COMMON.madeIn));
    expect(page).toContain(`href="mailto:${COMMON.contactEmail}"`);
  });

  it('affiche les photos en slide quand le soin en a plusieurs, une seule sans flèches sinon', () => {
    const two = fiche('fluffy-kinks');
    expect(count(two, /class="gallery-slide"/g)).toBe(2);
    expect(two).toContain('gallery-arrow');
    const one = fiche('slik');
    expect(count(one, /class="gallery-slide"/g)).toBe(1);
    expect(one).not.toContain('gallery-arrow');
  });

  it('propose le duo de sa couleur et la gamme complète, avec leur prix et leur économie (montants de la base)', () => {
    const page = fiche('velvet');
    const offers = page.slice(page.indexOf('fiche-offers'));
    expect(offers).toContain('href="/produit/duo-marron"');
    expect(offers).toContain(`Économie : ${formatFcfa(500)}`);
    expect(offers).toContain(`>${formatFcfa(11500)}</strong>`);
    expect(offers).toContain('href="/produit/gamme-kinks-complete"');
    expect(offers).toContain(`Économie : ${formatFcfa(2000)}`);
  });

  it('ne barre rien dans le bloc de prix principal d’un soin', () => {
    const page = fiche('velvet');
    expect(page.slice(0, page.indexOf('fiche-about'))).not.toMatch(/<s[ >]/);
  });

  it('une ligne modifiée dans l’admin change la fiche : le sous-titre, la contenance, les étapes', () => {
    const edited = { ...product('brume'), characteristics: product('brume').characteristics.map((line) => (line.startsWith('Contenance') ? 'Contenance : 250 ml' : line)), usageAdvice: 'Agiter.\nVaporiser.' };
    const page = renderToStaticMarkup(<ProductFiche product={edited} order={soon} />);
    expect(page).toContain('250 ml');
    expect(count(page.slice(page.indexOf('class="fiche-steps"'), page.indexOf('</ol>')), /<li>/g)).toBe(2);
  });

  it('un produit ajouté depuis l’admin, sans ligne de fiche, s’affiche sans section vide', () => {
    const page = renderToStaticMarkup(
      <ProductFiche product={{ slug: 'nouveau', name: 'Nouveau soin', description: 'Un soin.', price: 3000, salePrice: null, characteristics: ['Matière : coton bio'], usageAdvice: null, images: [] }} order={soon} />,
    );
    expect(count(page, /<h1[ >]/g)).toBe(1);
    expect(page).toContain('Matière : coton bio');
    for (const absent of ['fiche-steps', 'fiche-inci', 'fiche-facts', 'fiche-tag', 'fiche-offers']) expect(page).not.toContain(absent);
  });
});

describe('fiche d’une offre', () => {
  it('le duo jaune affiche l’ancien prix barré, le prix réel et l’économie du dossier', () => {
    const page = fiche('duo-jaune');
    const main = page.slice(0, page.indexOf('fiche-about'));
    expect(main).toContain(`>${formatFcfa(10500)}</s>`);
    expect(main).toContain(`>${formatFcfa(10000)}</strong>`);
    expect(main).toContain(`Économie : ${formatFcfa(500)}`);
    expect(main).toContain('Offre duo');
    expect(main).toContain(esc('Lavage & pousse'));
  });

  it('liste les deux produits du duo, chacun avec son lien, sa contenance et son prix', () => {
    const page = fiche('duo-orange');
    const contents = page.slice(page.indexOf('fiche-contents'), page.indexOf('fiche-matrix'));
    expect(count(contents, /class="fiche-content"/g)).toBe(2);
    expect(contents).toContain('href="/produit/slik"');
    expect(contents).toContain('href="/produit/brume"');
    expect(contents).toContain(formatFcfa(6000));
    expect(page).toContain('Dans ce duo');
  });

  it('résume les précautions des soins du duo dans la matrice du dossier', () => {
    const page = fiche('duo-jaune');
    expect(page).toContain(COMMON.commonPrecaution);
    const rows = page.slice(page.indexOf('<tbody>')).split('<tr>').slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain('Mousse Kinky');
    expect(count(rows[0]!, /data-on="true"/g)).toBe(0);
    expect(rows[1]).toContain('Elixir Wunter');
    expect(count(rows[1]!, /data-on="true"/g)).toBe(4);
  });

  it('un duo propose la gamme complète ; la gamme complète ne propose rien d’autre', () => {
    const duo = fiche('duo-marron');
    expect(duo.slice(duo.indexOf('fiche-offers'))).toContain('href="/produit/gamme-kinks-complete"');
    expect(duo.slice(duo.indexOf('fiche-offers'))).not.toContain('href="/produit/duo-');
    expect(fiche(COMPLETE_RANGE_SLUG)).not.toContain('fiche-offers');
  });

  it('la gamme complète réunit les six soins, avec 34 500 FCFA barrés, 32 500 FCFA et 2 000 FCFA d’économie', () => {
    const page = fiche(COMPLETE_RANGE_SLUG);
    expect(page).toContain('Dans cette gamme');
    expect(count(page.slice(page.indexOf('fiche-contents')), /class="fiche-content"/g)).toBe(6);
    expect(page).toContain(`>${formatFcfa(34500)}</s>`);
    expect(page).toContain(`>${formatFcfa(32500)}</strong>`);
    expect(page).toContain(`Économie : ${formatFcfa(2000)}`);
  });

  it('une offre dont un produit n’est pas publié affiche seulement ceux qui le sont', () => {
    const entry = findEntry('duo-jaune')!;
    const page = renderToStaticMarkup(<ProductFiche product={product('duo-jaune')} components={[cardRow('mousse-kinky')]} offers={relatedOfferSlugs(entry).map(cardRow)} order={soon} />);
    const contents = page.slice(page.indexOf('fiche-contents'), page.indexOf('fiche-matrix'));
    expect(count(contents, /class="fiche-content"/g)).toBe(1);
  });
});

describe('les dix fiches', () => {
  it.each(CATALOGUE.map((entry) => [entry.slug]))('%s : un seul h1, une description, des photos, un prix', (slug) => {
    const entry = findEntry(slug)!;
    const page = fiche(slug);
    expect(count(page, /<h1[ >]/g)).toBe(1);
    expect(page).toContain(`>${entry.name}</h1>`);
    expect(page).toContain(esc(entry.description.split('\n\n')[0]!));
    expect(count(page, /class="gallery-slide"/g)).toBe(entry.images.length);
    expect(page).toContain('fiche-price-now');
  });
});
