import { renderToStaticMarkup, renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { PRODUCT_BADGES } from '@/content/product-page';
import { formatFcfa } from '@/lib/money';
import type { OrderCreated } from '@/lib/shop/order-types';

// Rendu serveur de la fiche produit (galerie, achat, pastilles), du panier et du reçu, sans base ni navigateur.
vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode } & Record<string, unknown>) => (
    <a href={href} {...(rest as object)}>
      {children}
    </a>
  ),
}));

const { CartProvider } = await import('@/components/shop/CartProvider');
const { CartModal } = await import('@/components/shop/CartModal');
const { Header } = await import('@/components/shop/Header');
const { ProductGallery } = await import('@/components/shop/ProductGallery');
const { ProductPurchase } = await import('@/components/shop/ProductPurchase');
const { ProductBadges } = await import('@/components/shop/ProductBadges');
const { OrderConfirmation } = await import('@/components/shop/OrderConfirmation');

const image = (id: string) => ({ url: `https://res.cloudinary.com/demo/image/upload/v1/boutique/products/${id}.jpg`, alt: `Photo ${id}` });
const wrap = (node: React.ReactNode) => renderToString(<CartProvider>{node}</CartProvider>);

describe('galerie de la fiche produit', () => {
  it('plusieurs photos : carrousel balayable, flèches et pastilles de position', () => {
    const html = renderToStaticMarkup(<ProductGallery images={[image('a'), image('b'), image('c')]} name="Sérum éclat" />);
    expect(html).toContain('aria-roledescription="carrousel"');
    expect(html.match(/class="gallery-slide"/g)).toHaveLength(3);
    expect(html).toContain('aria-label="Photo précédente"');
    expect(html).toContain('aria-label="Photo suivante"');
    expect(html.match(/class="gallery-dot"/g)).toHaveLength(3);
    expect(html.match(/aria-current="true"/g)).toHaveLength(1);
  });

  it('la première photo est chargée en priorité, les autres en différé', () => {
    const html = renderToStaticMarkup(<ProductGallery images={[image('a'), image('b')]} name="Sérum éclat" />);
    expect(html.match(/loading="eager"/g)).toHaveLength(1);
    expect(html.match(/loading="lazy"/g)).toHaveLength(1);
  });

  it('une seule photo : ni flèches ni pastilles ; aucune photo : emplacement « Photo à venir »', () => {
    const one = renderToStaticMarkup(<ProductGallery images={[image('a')]} name="Sérum éclat" />);
    expect(one).not.toContain('gallery-arrow');
    expect(one).not.toContain('gallery-dot');
    expect(renderToStaticMarkup(<ProductGallery images={[]} name="Sérum éclat" />)).toContain('Photo à venir');
  });
});

describe('achat sur la fiche produit', () => {
  const html = wrap(<ProductPurchase product={{ id: 'p1', name: 'Sérum éclat', price: 10000, stock: null }} />);

  it('gooey : un seul grand bouton avec le prix dessus ; le sélecteur « − 1 + » est caché derrière (il sort quand le produit est au panier)', () => {
    expect(html).toContain('class="buy-goo"');
    expect(html).toContain('data-open="false"');
    expect(html).toContain('Ajouter au panier');
    expect(html).toContain('buy-goo-price');
    expect(html).toContain(formatFcfa(10000));
    expect(html).toContain('buy-goo-step');
    expect(html).toContain('id="goo-buy"');
    expect(html).not.toContain('purchase-row"><span class="purchase-row-label">Quantité');
  });

  it('barre collée en bas : masquée au départ (inaccessible au clavier et aux lecteurs d’écran)', () => {
    expect(html).toContain('class="sticky-buy"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('tabindex="-1"');
  });

  it('une offre : l’ancien total est barré à côté du total réel (bouton et barre collée) ; un soin seul n’a rien de barré', () => {
    const offer = wrap(<ProductPurchase product={{ id: 'o1', name: 'Duo jaune', price: 10000, regularPrice: 10500, salePrice: 10000, stock: null }} />);
    expect(offer).toContain('class="purchase-add-old"');
    expect(offer).toContain('class="sticky-buy-old"');
    expect(offer).toContain(`aria-label="Ancien prix ${formatFcfa(10500)}"`);
    expect(offer).toContain(formatFcfa(10000));
    expect(html).not.toMatch(/<s[ >]/);
  });

  it('barre collée désactivée (produit mis en avant de la landing) : le bouton principal reste, la barre n’existe pas', () => {
    const out = wrap(<ProductPurchase product={{ id: 'p3', name: 'Crème', price: 6900, stock: 5 }} stickyBar={false} />);
    expect(out).toContain('buy-goo-main');
    expect(out).not.toContain('sticky-buy');
  });

  it('produit épuisé : pastille rouge « Produit épuisé », bouton grisé et désactivé, ni quantité ni barre collée', () => {
    const out = wrap(<ProductPurchase product={{ id: 'p2', name: 'Savon noir', price: 4000, stock: 0 }} />);
    expect(out).toContain('data-level="out"');
    expect(out).toContain('Produit épuisé');
    expect(out).toMatch(/<button[^>]*class="purchase-add is-disabled"[^>]*disabled/);
    expect(out).not.toContain('Ajouter au panier');
    expect(out).not.toContain('sticky-buy');
  });

  it('affiche l’état du stock avec sa couleur, sans jamais montrer le nombre : rouge sous 5, vert sinon, rien si non suivi', () => {
    const level = (stock: number | null) => wrap(<ProductPurchase product={{ id: 'p9', name: 'Soin', price: 4000, stock }} />);
    expect(level(3)).toContain('data-level="low"');
    expect(level(3)).toContain('Presque épuisé');
    expect(level(3)).not.toContain('disponibles');
    expect(level(10)).toContain('data-level="high"');
    expect(level(10)).toContain('Disponible');
    expect(level(30)).not.toMatch(/30 disponibles|stock-count/);
    expect(level(null)).not.toContain('stock-notice');
  });
});

describe('pastilles de réassurance', () => {
  it('une pastille par règle validée, sans promesse inventée', () => {
    const html = renderToStaticMarkup(<ProductBadges />);
    expect(html.match(/<li>/g)).toHaveLength(PRODUCT_BADGES.length);
    expect(html).toContain('Confirmation sur WhatsApp');
    const text = html.toLowerCase();
    for (const invented of ['garantie', 'sous 24', 'gratuit', 'remboursé', 'satisfait']) expect(text).not.toContain(invented);
  });
});

describe('en-tête mobile', () => {
  const html = wrap(<Header storeName="Awa Beauty" />);
  it('logo à gauche ; loupe, panier (icône) et menu (icône) à droite', () => {
    expect(html.indexOf('class="brand"')).toBeLessThan(html.indexOf('class="hs"'));
    expect(html.indexOf('class="hs"')).toBeLessThan(html.indexOf('cart-button'));
    expect(html.indexOf('cart-button')).toBeLessThan(html.indexOf('menu-toggle'));
    expect(html).toContain('M4 9h16M4 15h16'); // hamburger
    expect(html).not.toContain('☰');
  });
});

describe('panier (feuille)', () => {
  it('panier vide : message et lien vers la boutique, pas de pied de commande', () => {
    const html = wrap(<CartModal depositAmount={2000} />);
    expect(html).toContain('modal-cart');
    expect(html).toContain('Votre panier attend ses premiers essentiels.');
    expect(html).toContain('curtain-dialog'); // même mécanisme que le menu : rideaux qui glissent depuis la droite
    expect(html).toContain('curtain-layer');
    expect(html).not.toContain('cart-checkout');
  });
});

describe('page de confirmation : reçu façon ticket', () => {
  const created = (overrides: Partial<OrderCreated> = {}): OrderCreated => ({
    reference: 'CMD-7K3M9QXP',
    zoneType: 'ABIDJAN',
    placeLabel: 'Cocody (Abidjan)',
    lines: [{ name: 'Sérum éclat', quantity: 2, unitPrice: 10000, lineTotal: 20000 }],
    subtotal: 20000,
    deliveryFee: null,
    total: null,
    upfrontAmount: 2000,
    whatsappUrl: 'https://wa.me/2250102030405?text=Bonjour',
    ...overrides,
  });

  it('affiche l’imprimante, le statut et le bouton de téléchargement du reçu (désactivé tant que l’image n’est pas prête)', () => {
    const html = renderToStaticMarkup(<OrderConfirmation order={created()} depositAmount={2000} storeName="Awa Beauty" />);
    expect(html).toContain('aria-label="Votre reçu de commande"');
    expect(html).toContain('data-stage="processing"');
    expect(html).toContain('Préparation de votre reçu');
    expect(html).toContain('Télécharger mon reçu (PNG)');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Télécharger mon reçu \(PNG\)/);
  });

  it('le lien WhatsApp (nom, téléphone) n’est pas transmis au composant du reçu et le bouton WhatsApp reste le seul CTA principal', () => {
    const html = renderToStaticMarkup(<OrderConfirmation order={created()} depositAmount={2000} />);
    expect(html.match(/wa\.me/g)).toHaveLength(1);
    expect(html.match(/class="btn btn-block"/g)).toHaveLength(1);
  });

  it('commande sans ligne (leurre anti-robot) : pas de reçu', () => {
    const html = renderToStaticMarkup(<OrderConfirmation order={created({ lines: [] })} depositAmount={2000} />);
    expect(html).not.toContain('receipt-printer');
  });

  it('ne présente jamais un paiement comme reçu (RM-10)', () => {
    const html = renderToStaticMarkup(<OrderConfirmation order={created()} depositAmount={2000} />).toLowerCase();
    for (const forbidden of ['payée', 'paiement reçu', 'paiement confirmé']) expect(html).not.toContain(forbidden);
  });
});
