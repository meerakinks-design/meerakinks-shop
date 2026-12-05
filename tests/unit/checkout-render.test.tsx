import { renderToStaticMarkup, renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { formatFcfa } from '@/lib/money';
import { emptyCheckoutValues, type CheckoutValues } from '@/lib/shop/checkout-form';
import type { OrderCreated } from '@/lib/shop/order-types';
import { emptyZones, type PublicZones } from '@/lib/shop/zones';

// Rendu serveur RÉEL du formulaire de commande et de la confirmation, sans base ni navigateur.
vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode } & Record<string, unknown>) => (
    <a href={href} {...(rest as object)}>
      {children}
    </a>
  ),
}));

const { CartProvider } = await import('@/components/shop/CartProvider');
const { CheckoutForm } = await import('@/components/shop/CheckoutForm');
const { CheckoutModal } = await import('@/components/shop/CheckoutModal');
const { OrderConfirmation } = await import('@/components/shop/OrderConfirmation');

const noop = () => undefined;
type FormProps = Parameters<typeof CheckoutForm>[0];
const form = (overrides: Partial<FormProps> = {}, values: Partial<CheckoutValues> = {}) =>
  renderToStaticMarkup(
    <CheckoutForm
      idPrefix="t"
      values={{ ...emptyCheckoutValues(), ...values }}
      errors={{}}
      zones={emptyZones()}
      depositAmount={2000}
      recap={{ lines: [{ productId: 'prod_a', name: 'Sérum éclat', quantity: 2, lineTotal: 20000 }], subtotal: 20000 }}
      amounts={{ deliveryFee: 1000, total: 21000, upfrontAmount: 2000 }}
      alert={null}
      status="idle"
      canSubmit
      onChange={noop}
      onZoneTypeChange={noop}
      onSubmit={noop}
      onEditCart={noop}
      {...overrides}
    />,
  );

const zonesWithCommunes = (): PublicZones => ({
  ...emptyZones(),
  ABIDJAN: [
    { id: 'zone_cocody', name: 'Cocody' },
    { id: 'zone_yop', name: 'Yopougon' },
  ],
});

describe('formulaire de commande — champs', () => {
  const html = form();

  it('affiche les champs du cahier §6.2, chacun avec son libellé', () => {
    for (const label of ['Nom complet', 'Comment vous contacter ?', 'Adresse précise', 'Précisions', 'Note pour notre équipe']) {
      expect(html).toContain(label);
    }
    expect(html).toContain('(facultatif)');
    expect(html).toContain('Où livrer ?');
    expect(html).toContain('Une commune d’Abidjan');
    expect(html).toContain('Une autre ville de Côte d’Ivoire');
    expect(html).toContain('Un autre pays');
  });

  it('le client DOIT choisir WhatsApp ou e-mail : aucun choix présélectionné, ni numéro ni e-mail tant qu’il n’a pas choisi', () => {
    expect(html).toContain('Choisir : WhatsApp ou e-mail');
    expect(html).toContain('name="contactChannel"');
    expect(html).not.toContain('type="tel"');
    expect(html).not.toContain('type="email"');
  });

  it('WhatsApp choisi : seul le numéro est demandé ; e-mail choisi : seule l’adresse est demandée', () => {
    const whatsapp = form({}, { contactChannel: 'WHATSAPP' });
    expect(whatsapp).toContain('notre équipe vous contactera sur WhatsApp');
    expect(whatsapp).not.toContain('type="email"');
    const email = form({}, { contactChannel: 'EMAIL' });
    expect(email).toContain('type="email"');
    expect(email).toContain('Pas de WhatsApp');
    expect(email).not.toContain('type="tel"');
  });

  it('un seul champ « Nom complet » (plus de prénom ni de nom séparés)', () => {
    expect(html).not.toContain('t-firstName');
    expect(html).not.toContain('t-lastName');
    expect(html).not.toContain('given-name');
  });

  it('la case « J’ai vérifié les informations de ma commande » est là, décochée, reliée à son libellé', () => {
    expect(html).toContain('J’ai vérifié les informations de ma commande.');
    expect(html).toContain('for="t-infoConfirmed"');
    expect(html).toMatch(/<input[^>]*type="checkbox"[^>]*name="infoConfirmed"/);
    expect(html).not.toMatch(/name="infoConfirmed"[^>]*checked/);
    expect(html.indexOf('t-infoConfirmed')).toBeGreaterThan(html.indexOf('t-customerNote')); // en dernier, juste avant le bouton
    expect(form({}, { infoConfirmed: true })).toMatch(/name="infoConfirmed"[^>]*checked/);
  });

  it('associe chaque libellé à son champ (htmlFor ↔ id) et aide les claviers mobiles', () => {
    expect(html).toContain('for="t-fullName"');
    expect(html).toContain('id="t-fullName"');
    expect(html).toContain('autoComplete="name"');
    expect(html).toContain('placeholder="Votre nom et prénom"');
    expect(html).toContain('autoComplete="tel-national"');
    expect(html).toContain('inputMode="tel"');
    expect(html).toContain('type="email"');
  });

  it('laisse le client TAPER son indicatif (225 par défaut), sans liste fermée', () => {
    expect(html).toContain('aria-label="Indicatif de votre pays, chiffres seulement"');
    expect(html).toMatch(/class="dial-input"[^>]*value="225"/);
    expect(html).toContain('Pays : Côte d’Ivoire');
    expect(html).not.toContain('Autre pays');
    expect(html).not.toContain('<option value="225"');
  });

  it('accepte un indicatif absent de la liste', () => {
    const other = form({}, { dialCode: '971' });
    expect(other).toMatch(/class="dial-input"[^>]*value="971"/);
    expect(other).toContain('Pays non listé');
  });

  it('cache le champ piège aux humains et aux lecteurs d’écran, hors du parcours clavier', () => {
    expect(html).toMatch(/class="hp-field" aria-hidden="true"/);
    // Nom neutre : ni « société », ni « fax », ni « téléphone », pour que le remplissage automatique ne le remplisse pas.
    expect(html).toContain('name="hp_trap"');
    expect(html).not.toContain('name="companyFax"');
    expect(html).toContain('tabindex="-1"');
  });

  it('empêche l’envoi pendant l’envoi et quand le panier n’est pas prêt', () => {
    expect(form()).not.toMatch(/<button type="submit"[^>]*disabled/);
    expect(form({ canSubmit: false })).toMatch(/<button type="submit"[^>]*disabled/);
    const sending = form({ status: 'sending' });
    expect(sending).toMatch(/<button type="submit"[^>]*disabled/);
    expect(sending).toContain('Enregistrement de votre commande…');
    expect(sending).toContain('aria-busy="true"');
  });
});

describe('formulaire de commande — destination', () => {
  it('sans zone configurée : champ libre « Commune »', () => {
    const html = form();
    expect(html).toContain('for="t-destination">Commune</label>');
    expect(html).toMatch(/<input type="text"[^>]*id="t-destination"/);
    expect(html).not.toContain('Choisir…');
  });

  it('avec des zones configurées : liste déroulante des communes desservies', () => {
    const html = form({ zones: zonesWithCommunes() });
    expect(html).toMatch(/<select[^>]*id="t-destination"/);
    expect(html).toContain('Choisir…');
    expect(html).toContain('>Cocody</option>');
    expect(html).toContain('>Yopougon</option>');
  });

  it('intérieur : « Ville » ; étranger : « Pays » et « Ville »', () => {
    expect(form({}, { zoneType: 'INTERIOR' })).toContain('for="t-destination">Ville</label>');
    const international = form({}, { zoneType: 'INTERNATIONAL' });
    expect(international).toContain('for="t-destination">Pays</label>');
    expect(international).toContain('for="t-city">Ville</label>');
    expect(form({}, { zoneType: 'ABIDJAN' })).not.toContain('for="t-city"');
  });

  it('coche la zone choisie', () => {
    expect(form({}, { zoneType: 'INTERIOR' })).toMatch(/checked="" value="INTERIOR"/);
  });
});

describe('formulaire de commande — prix de la livraison et accordéon', () => {
  it('affiche le prix de chaque zone à côté de son choix : à partir de 1 000, 2 500 + commande, 6 000 + commande', () => {
    const html = form();
    expect(html).toContain(`à partir de ${formatFcfa(1000)}</span>`);
    expect(html).toContain(`${formatFcfa(2500)} + commande`);
    expect(html).toContain(`${formatFcfa(6000)} + commande`);
  });

  it('remplace l’ancienne note par l’accordéon « Infos livraison et expéditions », ouvert, qui suit la zone choisie', () => {
    const abidjan = form();
    expect(abidjan).toContain('<details open="">');
    expect(abidjan).toContain('Infos livraison et expéditions');
    expect(abidjan).toContain('Paiement demandé');
    expect(abidjan).toContain(`${formatFcfa(2000)} d’acompte`);
    expect(abidjan).toContain('Total intégral + livraison');
    expect(abidjan).toContain('Total intégral + expédition');
    expect(abidjan).not.toContain('class="cart-zone-pills"'); // la zone vient du formulaire : pas de pastilles
    expect(abidjan).not.toContain('En savoir plus');
    expect(abidjan).toMatch(/<tr class="is-selected" aria-current="true"><th scope="row">Abidjan</);
    const interior = form({}, { zoneType: 'INTERIOR' });
    expect(interior).toMatch(/<tr class="is-selected" aria-current="true"><th scope="row">Intérieur du pays</);
    expect(interior).toContain('Pour les commandes provenant de l’intérieur');
    expect(interior).not.toContain('Pour les commandes dans les communes d’Abidjan');
  });
});

describe('formulaire de commande — erreurs', () => {
  const html = form({ errors: { fullName: 'Indiquez votre nom et prénom.', phone: 'Un numéro ivoirien compte 10 chiffres (ex. 07 00 00 00 00).', placeName: 'Indiquez votre commune.' } });

  it('affiche chaque message à côté de son champ et le relie par aria', () => {
    expect(html).toContain('id="t-fullName-error"');
    expect(html).toContain('Indiquez votre nom et prénom.');
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('aria-describedby="t-fullName-error"');
    expect(html).toContain('aria-describedby="t-phone-error"');
    expect(html).toContain('aria-describedby="t-destination-error"');
  });

  it('ne marque pas invalides les champs sans erreur', () => {
    expect(html).not.toContain('aria-describedby="t-infoConfirmed-error"');
  });

  it('une alerte de conflit propose de revoir le panier ; une alerte réseau, non', () => {
    const conflict = form({ alert: { tone: 'conflict', message: 'Votre panier a changé.', details: ['Savon noir : épuisé.'] } });
    expect(conflict).toContain('role="alert"');
    expect(conflict).toContain('Savon noir : épuisé.');
    expect(conflict).toContain('Revoir mon panier');
    const network = form({ alert: { tone: 'error', message: 'Connexion impossible.' } });
    expect(network).toContain('Connexion impossible.');
    expect(network).not.toContain('Revoir mon panier');
  });
});

describe('formulaire de commande — montants et note de paiement', () => {
  it('Abidjan : frais fixes, total, acompte, et texte validé de l’annexe B (RM-11)', () => {
    const html = form();
    expect(html).toContain('Total estimé');
    expect(html).not.toContain('à confirmer');
    expect(html).toContain(formatFcfa(21000));
    expect(html).toContain('Acompte pour confirmer');
    expect(html).toContain(formatFcfa(2000));
    expect(html).toContain('Pour les commandes dans les communes d’Abidjan : le paiement s’effectue à la livraison ; un acompte de');
    expect(html).toContain('le solde est réglé à la réception de la commande.');
    expect(html).not.toContain('Pour les commandes provenant de l’intérieur');
    for (const step of ['vérifier les informations fournies', 'confirmer la disponibilité des produits', 'communiquer les modalités de paiement']) {
      expect(html).toContain(step);
    }
  });

  it('hors Abidjan : paiement intégral par Wave, sans numéro (RM-08)', () => {
    const html = form({ amounts: { deliveryFee: 6000, total: 26000, upfrontAmount: 26000 } }, { zoneType: 'INTERNATIONAL' });
    expect(html).toContain('le paiement intégral de la commande est requis avant l’expédition');
    expect(html).toContain('le paiement s’effectue par Wave (ou par TapTapSend depuis l’étranger) au numéro communiqué par notre équipe après confirmation de la commande.');
    expect(html).not.toContain('Pour les commandes dans les communes d’Abidjan');
    expect(html).toContain('À régler avant expédition');
    expect(html).toContain('montant confirmé par notre équipe');
  });

  it('frais connus : affiche frais et total estimé', () => {
    const html = form({ amounts: { deliveryFee: 1500, total: 21500, upfrontAmount: 2000 } });
    expect(html).toContain(formatFcfa(1500));
    expect(html).toContain(formatFcfa(21500));
  });

  it('renvoie à la politique de confidentialité et récapitule le panier', () => {
    const html = form();
    expect(html).toContain('href="/politique-de-confidentialite"');
    expect(html).toContain('2 × Sérum éclat');
    expect(html).toContain('Modifier mon panier');
  });
});

const order = (overrides: Partial<OrderCreated> = {}): OrderCreated => ({
  reference: 'CMD-7K3M9QXP',
  zoneType: 'ABIDJAN',
  placeLabel: 'Cocody (Abidjan)',
  lines: [
    { name: 'Sérum éclat', quantity: 2, unitPrice: 10000, lineTotal: 20000 },
    { name: 'Savon noir', quantity: 1, unitPrice: 4000, lineTotal: 4000 },
  ],
  subtotal: 24000,
  deliveryFee: null,
  total: null,
  upfrontAmount: 2000,
  whatsappUrl: 'https://wa.me/2250102030405?text=Bonjour%20CMD-7K3M9QXP',
  ...overrides,
});

describe('page de confirmation', () => {
  it('affiche la référence, le récapitulatif et « à confirmer » (§6.4)', () => {
    const html = renderToStaticMarkup(<OrderConfirmation order={order()} depositAmount={2000} />);
    expect(html).toContain('Merci pour votre confiance !');
    expect(html).toContain('CMD-7K3M9QXP');
    expect(html).toContain('2 × Sérum éclat');
    expect(html).toContain('Cocody (Abidjan)');
    expect(html).toContain(formatFcfa(24000));
    expect(html).toContain('à confirmer');
    expect(html).toContain('Acompte pour confirmer');
  });

  it('WhatsApp côté client désactivé (5 déc. 2026) : ni ouverture automatique, ni lien ; l’équipe contacte le client', () => {
    const html = renderToStaticMarkup(<OrderConfirmation order={order()} depositAmount={2000} />);
    expect(html).not.toContain('Envoyer ma commande sur WhatsApp');
    expect(html).not.toContain('btn btn-block');
    expect(html).not.toContain('wa.me');
    expect(html).not.toContain('Ouvrir WhatsApp avec ma commande');
    expect(html).not.toContain('WhatsApp s’ouvre tout seul');
    expect(html).toContain('L’équipe vous contactera sur WhatsApp');
  });

  it('sans numéro WhatsApp configuré : aucun lien, mais l’information reste claire', () => {
    const html = renderToStaticMarkup(<OrderConfirmation order={order({ whatsappUrl: null })} depositAmount={2000} />);
    expect(html).not.toContain('wa.me');
    expect(html).not.toContain('Ouvrir WhatsApp avec ma commande');
    expect(html).toContain('L’équipe vous contactera sur WhatsApp');
  });

  it('client « e-mail » : aucune redirection WhatsApp, un texte dit que l’e-mail est parti et que l’équipe est prévenue', () => {
    const html = renderToStaticMarkup(<OrderConfirmation order={order({ whatsappUrl: null, contactChannel: 'EMAIL' })} depositAmount={2000} />);
    expect(html).not.toContain('wa.me');
    expect(html).not.toContain('WhatsApp s’ouvre tout seul');
    expect(html).toContain('aucun WhatsApp ne s’ouvre');
    expect(html).toContain('notre équipe est prévenue');
  });

  it('ne présente jamais un paiement comme reçu (RM-10)', () => {
    const html = renderToStaticMarkup(<OrderConfirmation order={order()} depositAmount={2000} />).toLowerCase();
    expect(html).not.toContain('payée');
    expect(html).not.toContain('paiement reçu');
    expect(html).not.toContain('paiement confirmé');
  });

  it('hors Abidjan : paiement intégral, frais inclus', () => {
    const html = renderToStaticMarkup(<OrderConfirmation order={order({ zoneType: 'INTERIOR', placeLabel: 'Bouaké, Côte d’Ivoire', upfrontAmount: null })} depositAmount={2000} />);
    expect(html).toContain('le paiement intégral de la commande est requis');
    expect(html).toContain('Bouaké, Côte d’Ivoire');
  });
});

describe('modal de commande (rendu serveur)', () => {
  const html = renderToString(
    <CartProvider>
      <CheckoutModal depositAmount={2000} zones={emptyZones()} />
    </CartProvider>,
  );

  it('est un <dialog> à rideaux, titré « Vos informations de livraison »', () => {
    expect(html).toContain('<dialog');
    // Le titre est un titre « d'affichage » (police des titres de section) dont « livraison » est en ghost : on lit donc le texte, balises ôtées.
    expect(html.replace(/<!--.*?-->/g, '').replace(/<[^>]*>/g, '')).toContain('Vos informations de livraison');
    expect(html).toContain('curtain-title curtain-title-display');
    expect(html).toContain('<span class="is-ghost">livraison</span>');
    expect(html).toContain('modal-checkout');
    expect(html).toContain('curtain-dialog');
  });

  it('n’affiche pas le formulaire avant que le panier soit chargé dans le navigateur', () => {
    expect(html).not.toContain('Confirmer ma commande');
    expect(html).toContain('aria-busy="true"');
  });
});
