import { renderToStaticMarkup, renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { deliveryFeeDisplay } from '@/content/livraison';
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
    for (const label of ['Nom complet', 'Numéro WhatsApp', 'Adresse e-mail', 'Adresse précise', 'Précisions', 'Note pour notre équipe']) {
      expect(html).toContain(label);
    }
    expect(html).toContain('(facultatif)');
    expect(html).toContain('Où livrer ?');
    expect(html).toContain('Une commune d’Abidjan');
    expect(html).toContain('Une autre ville de Côte d’Ivoire');
    expect(html).toContain('Un autre pays');
  });

  it('deux champs séparés, TOUS DEUX obligatoires : le numéro WhatsApp et l’adresse e-mail (plus de choix « WhatsApp ou e-mail »)', () => {
    expect(html).not.toContain('name="contactChannel"');
    expect(html).not.toContain('Comment vous contacter');
    expect(html).not.toContain('Choisir : WhatsApp ou e-mail');
    expect(html).not.toContain('<select name="contactChannel"');
    expect(html).toContain('type="tel"'); // le numéro WhatsApp
    expect(html).toContain('type="email"'); // l'adresse e-mail
    expect(html).toContain('for="t-phone"');
    expect(html).toContain('for="t-email"');
    expect(html).toContain('id="t-phone"');
    expect(html).toContain('id="t-email"');
    // Ni l'un ni l'autre n'est « facultatif » : la mention n'existe que sur les précisions et la note.
    expect(html.match(/\(facultatif\)/g)).toHaveLength(2);
  });

  it('chaque champ dit à quoi il sert : l’e-mail reçoit la confirmation et le suivi, WhatsApp ne sert qu’en cas de souci', () => {
    expect(html).toContain('vous y recevez la confirmation de votre commande, puis un e-mail à chaque étape');
    expect(html).toContain('seulement en cas de souci avec votre commande');
    expect(html).not.toContain('Pas de WhatsApp');
    expect(html).not.toContain('Un seul choix suffit');
  });

  it('la case « offres par e-mail » est toujours proposée (une adresse est toujours demandée), jamais cochée d’avance', () => {
    expect(html).toContain('name="newsletterOptIn"');
    expect(html).not.toMatch(/name="newsletterOptIn"[^>]*checked/);
  });

  it('une erreur sur l’un des deux champs s’affiche sous CE champ, avec le bon lien d’accessibilité', () => {
    const bad = form({ errors: { phone: 'Indiquez votre numéro de téléphone.', email: 'Indiquez votre adresse e-mail.' } });
    expect(bad).toContain('id="t-phone-error"');
    expect(bad).toContain('id="t-email-error"');
    expect(bad).toContain('Indiquez votre numéro de téléphone.');
    expect(bad).toContain('Indiquez votre adresse e-mail.');
    expect(bad).toMatch(/id="t-email"[^>]*aria-invalid="true"/);
    expect(bad).toMatch(/aria-describedby="t-email-error"/);
    // l'aide cède la place à l'erreur
    expect(bad).not.toContain('vous y recevez la confirmation de votre commande');
  });

  it('les deux valeurs saisies sont reprises dans les champs', () => {
    const filled = form({}, { phone: '07 00 00 00 00', email: 'awa@example.com' });
    expect(filled).toContain('value="awa@example.com"');
    expect(filled).toContain('value="07 00 00 00 00"');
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
  it('affiche le prix de chaque zone à côté de son choix : de 1 000 à 2 500 (Abidjan), 2 500 + commande, de 6 500 à 12 000 + commande (indicatif)', () => {
    const html = form();
    expect(html).toContain(`de ${new Intl.NumberFormat('fr-FR').format(1000)} à ${formatFcfa(2500)}</span>`); // Abidjan : une fourchette, selon la commune
    expect(html).not.toContain(`à partir de ${formatFcfa(1000)}`); // Abidjan : une fourchette, jamais « à partir de »
    expect(html.replace(/[\u202f\u00a0]/g, ' ')).not.toMatch(/(?<!\d)1 500 FCFA/); // une erreur d'un instant
    expect(html).toContain(`${formatFcfa(2500)} + commande`);
    expect(html).toContain(`de ${new Intl.NumberFormat('fr-FR').format(6500)} à ${formatFcfa(12000)} + commande`); // international : fourchette indicative, selon le poids
    expect(html).not.toContain(formatFcfa(6000));
  });

  it('remplace l’ancienne note par l’accordéon « Infos livraison et expéditions », ouvert, qui suit la zone choisie', () => {
    const abidjan = form();
    expect(abidjan).toContain('<details open="">');
    expect(abidjan).toContain('Infos livraison et expéditions');
    for (const head of ['Zone', 'Frais', 'Paiement demandé']) expect(abidjan).toContain(`>${head}</th>`);
    expect(abidjan).toContain(`${formatFcfa(2000)} d’acompte`);
    expect(abidjan).toContain('Total intégral + livraison');
    expect(abidjan).toContain('Total intégral + expédition');
    expect(abidjan).not.toContain('class="cart-zone-pills"'); // la zone vient du formulaire : pas de pastilles
    expect(abidjan).not.toContain('En savoir plus');
    expect(abidjan).toMatch(/<tr class="is-selected" aria-current="true"><th scope="row">Abidjan</);
    const interior = form({}, { zoneType: 'INTERIOR' });
    expect(interior).toMatch(/<tr class="is-selected" aria-current="true"><th scope="row">Intérieur du pays</);
    expect(interior).toContain('Expédition partout en Côte d’Ivoire.');
    expect(interior).not.toContain('Livraison à Abidjan :');
  });

  it('la grille vient AVANT le texte ; le texte est rangé par rubriques (zone, paiement et suivi, moyens de paiement)', () => {
    const html = form();
    expect(html.indexOf('<table class="pay-grid">')).toBeGreaterThan(-1);
    expect(html.indexOf('<table class="pay-grid">')).toBeLessThan(html.indexOf('class="cart-info-section"'));
    expect(html).toContain('Livraison à Abidjan');
    expect(html).toContain(`Livraison à Abidjan : ${deliveryFeeDisplay('ABIDJAN')}`);
    expect(html).toContain(`Un acompte de ${formatFcfa(2000)} est demandé pour confirmer votre commande.`);
    expect(html).toContain('Paiement et suivi');
    expect(html).toContain('Moyens de paiement');
    expect(html).toContain('Paiement en ligne via SasPay, juste après la validation de votre commande');
    // La grille et le texte annoncent les mêmes frais : la rubrique n'écrit aucun montant à la main.
    expect(html.split(deliveryFeeDisplay('ABIDJAN')).length - 1).toBeGreaterThanOrEqual(2);
  });

  it('expédition internationale (Afrique comprise) : fourchette indicative selon le poids, WhatsApp pour confirmer les frais, pas de paiement SasPay', () => {
    const html = form({}, { zoneType: 'INTERNATIONAL' }).replace(/[\u202f\u00a0]/g, ' ');
    expect(html).toContain('À l’international');
    expect(html).toContain('TapTap Send');
    expect(html).toContain('de 6 500 à 12 000 FCFA pour un colis jusqu’à 1 kg, à partir de 12 000 FCFA au-delà, selon le poids');
    expect(html).toContain('Cette fourchette est indicative : notre équipe vous confirme le montant exact sur WhatsApp');
    expect(html).toContain('le paiement en ligne SasPay n’est pas proposé à l’international');
    expect(html).toContain('Total intégral + expédition (confirmée par WhatsApp)');
    expect(html).not.toContain('6 000 FCFA');
  });
});

describe('formulaire de commande — quartier de la commune', () => {
  const withQuartiers = (): PublicZones => ({
    ...emptyZones(),
    ABIDJAN: [
      { id: 'zone_cocody', name: 'Cocody', neighborhoods: [{ id: 'nbh_angre', name: 'Angré 7e, 8e et 9e tranche' }, { id: 'nbh_abatta', name: 'Abatta' }] },
      { id: 'zone_plateau', name: 'Plateau' },
    ],
  });

  it('avant le choix de la commune : le sélecteur « Quartier » est présent mais fermé', () => {
    const html = form({ zones: withQuartiers() });
    expect(html).toContain('>Quartier</label>');
    expect(html).toContain('Choisissez d’abord votre commune');
    expect(html).toMatch(/<select name="neighborhoodId"[^>]*disabled/);
    expect(html).not.toContain('Adresse précise');
  });

  it('commune choisie : ses quartiers, puis « Autre (je saisis mon quartier ou ma rue) » en dernier', () => {
    const html = form({ zones: withQuartiers() }, { deliveryZoneId: 'zone_cocody' });
    expect(html).toContain('<option value="nbh_angre">Angré 7e, 8e et 9e tranche</option>');
    expect(html).toContain('<option value="nbh_abatta">Abatta</option>');
    expect(html.indexOf('nbh_abatta')).toBeLessThan(html.indexOf('value="OTHER"'));
    expect(html).toContain('Autre (je saisis mon quartier ou ma rue)');
    expect(html).not.toMatch(/<select name="neighborhoodId"[^>]*disabled/);
    expect(html).not.toContain('Votre quartier ou votre rue'); // la saisie n'apparaît qu'avec « Autre »
    expect(html).toContain('Rue, numéro, repère connu'); // l'aide du champ « Précisions »
  });

  it('« Autre » : un champ « Votre quartier ou votre rue » apparaît, et il porte l’identifiant « adresse »', () => {
    const html = form({ zones: withQuartiers() }, { deliveryZoneId: 'zone_cocody', neighborhoodId: 'OTHER', address: 'Cité Rouge' });
    expect(html).toContain('Votre quartier ou votre rue');
    expect(html).toMatch(/<input type="text"[^>]*name="address"[^>]*id="t-address"[^>]*value="Cité Rouge"/);
    expect(html).toContain('id="t-neighborhood"'); // le sélecteur garde un autre identifiant
  });

  it('commune sans liste de quartiers : l’adresse se saisit comme avant', () => {
    const html = form({ zones: withQuartiers() }, { deliveryZoneId: 'zone_plateau' });
    expect(html).toContain('Adresse précise');
    expect(html).not.toContain('name="neighborhoodId"');
  });

  it('intérieur du pays et international : jamais de sélecteur de quartier', () => {
    for (const zoneType of ['INTERIOR', 'INTERNATIONAL'] as const) {
      const html = form({ zones: withQuartiers() }, { zoneType });
      expect(html).not.toContain('name="neighborhoodId"');
      expect(html).toContain('Adresse précise');
    }
  });

  it('sans quartier choisi, l’erreur d’adresse devient « Choisissez votre quartier, ou « Autre » » sous le sélecteur', () => {
    const html = form({ zones: withQuartiers(), errors: { address: 'Indiquez votre adresse de livraison.' } }, { deliveryZoneId: 'zone_cocody' });
    expect(html).toContain('Choisissez votre quartier, ou « Autre » pour le saisir.');
    expect(html).not.toContain('Indiquez votre adresse de livraison.');
    expect(html).toContain('aria-describedby="t-address-error"');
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
  it('Abidjan : frais fixes, total, acompte, et la règle de paiement lisible AVANT la validation (RM-11)', () => {
    const html = form();
    expect(html).toContain('Total estimé');
    expect(html).not.toContain('à confirmer');
    expect(html).toContain(formatFcfa(21000));
    expect(html).toContain('Acompte pour confirmer');
    expect(html).toContain(formatFcfa(2000));
    expect(html).toContain(`Un acompte de ${formatFcfa(2000)} est demandé pour confirmer votre commande. Le solde se règle à la livraison.`);
    expect(html).not.toContain('Le paiement intégral de la commande est demandé avant l’expédition.');
  });

  it('hors Abidjan : paiement intégral avant expédition, aucun numéro de paiement affiché (RM-08)', () => {
    const html = form({ amounts: { deliveryFee: 2500, total: 22500, upfrontAmount: 22500 } }, { zoneType: 'INTERIOR' });
    expect(html).toContain('Le paiement intégral de la commande est demandé avant l’expédition.');
    expect(html).not.toContain('Un acompte de');
    expect(html).toContain('À régler avant expédition');
    expect(html).toContain(formatFcfa(22500));
    expect(html).not.toMatch(/\+225\s?\d/); // jamais de numéro Wave dans le formulaire
  });

  it('international : frais, total et montant à régler « à confirmer » ; le poids estimé et le total indicatif aident à décider, sans jamais être un prix', () => {
    const heavy = form({ amounts: { deliveryFee: null, total: null, upfrontAmount: null, parcelWeightGrams: 1300 } }, { zoneType: 'INTERNATIONAL' }).replace(/[\u202f\u00a0]/g, ' ');
    expect(heavy).toContain('Poids estimé du colis');
    expect(heavy).toContain('1,30 kg');
    expect(heavy).toContain('à partir de 12 000 FCFA, à confirmer');
    expect(heavy).toContain('Total indicatif');
    expect(heavy).toContain('à partir de 32 000 FCFA');
    expect(heavy).toContain('montant confirmé par notre équipe');
    expect(heavy).not.toContain('Total estimé');
    const light = form({ amounts: { deliveryFee: null, total: null, upfrontAmount: null, parcelWeightGrams: 800 } }, { zoneType: 'INTERNATIONAL' }).replace(/[\u202f\u00a0]/g, ' ');
    expect(light).toContain('de 6 500 à 12 000 FCFA, à confirmer');
    expect(light).toContain('de 26 500 à 32 000 FCFA');
    expect(heavy).not.toMatch(/\+225\s?\d/);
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

  it('Abidjan : WhatsApp ne s’ouvre pas (ni ouverture automatique, ni lien, même si le serveur en fournissait un) ; l’équipe contacte le client', () => {
    const html = renderToStaticMarkup(<OrderConfirmation order={order()} depositAmount={2000} />);
    expect(html).not.toContain('Envoyer ma commande sur WhatsApp');
    expect(html).not.toContain('btn btn-block');
    expect(html).not.toContain('wa.me');
    expect(html).not.toContain('Ouvrir WhatsApp avec ma commande');
    expect(html).not.toContain('WhatsApp s’ouvre tout seul');
    // « Et maintenant ? » : l'e-mail porte la confirmation et le suivi ; WhatsApp ne sert qu'en cas de souci (plus de « premier contact par WhatsApp »).
    expect(html).toContain('Un e-mail de confirmation vous est envoyé à l’adresse indiquée dans votre commande, puis un e-mail à chaque étape.');
    expect(html).toContain('ne vous écrit sur WhatsApp, au numéro indiqué, qu’en cas de souci avec votre commande');
    expect(html).not.toContain('L’équipe vous contactera sur WhatsApp');
  });

  it('sans numéro WhatsApp configuré : aucun lien, mais l’information reste claire', () => {
    const html = renderToStaticMarkup(<OrderConfirmation order={order({ whatsappUrl: null })} depositAmount={2000} />);
    expect(html).not.toContain('wa.me');
    expect(html).not.toContain('Ouvrir WhatsApp avec ma commande');
    expect(html).toContain('Un e-mail de confirmation vous est envoyé');
  });

  it('un seul texte pour toutes les commandes : plus de variante « vous avez choisi l’e-mail », puisque les deux coordonnées sont obligatoires', () => {
    const html = renderToStaticMarkup(<OrderConfirmation order={order({ whatsappUrl: null })} depositAmount={2000} />);
    expect(html).not.toContain('Vous avez choisi l’e-mail');
    expect(html).not.toContain('aucun WhatsApp ne s’ouvre');
    expect(html).not.toContain('notre équipe est prévenue');
  });

  it('ne présente jamais un paiement comme reçu (RM-10)', () => {
    const html = renderToStaticMarkup(<OrderConfirmation order={order()} depositAmount={2000} />).toLowerCase();
    expect(html).not.toContain('payée');
    expect(html).not.toContain('paiement reçu');
    expect(html).not.toContain('paiement confirmé');
  });

  it('retire la boîte « Paiement et livraison » : plus de grille ni de liste d’étapes sous « Et maintenant ? »', () => {
    for (const zoneType of ['ABIDJAN', 'INTERIOR', 'INTERNATIONAL'] as const) {
      const html = renderToStaticMarkup(<OrderConfirmation order={order({ zoneType })} depositAmount={2000} />);
      expect(html).not.toContain('Paiement et livraison');
      expect(html).not.toContain('class="order-notice"');
      expect(html).not.toContain('vérifier les informations fournies');
      expect(html).toContain('Et maintenant ?');
    }
  });

  it('intérieur du pays : l’équipe contacte le client, aucun WhatsApp automatique', () => {
    const html = renderToStaticMarkup(<OrderConfirmation order={order({ zoneType: 'INTERIOR', placeLabel: 'Bouaké, Côte d’Ivoire', upfrontAmount: null })} depositAmount={2000} />);
    expect(html).toContain('Bouaké, Côte d’Ivoire');
    expect(html).toContain('Un e-mail de confirmation vous est envoyé à l’adresse indiquée dans votre commande');
    expect(html).toContain('ne vous écrit sur WhatsApp, au numéro indiqué, qu’en cas de souci avec votre commande');
    expect(html).not.toContain('wa.me');
  });

  describe('expédition internationale (Afrique comprise, 8 déc. 2026)', () => {
    const abroad = (overrides: Partial<OrderCreated> = {}) => order({ zoneType: 'INTERNATIONAL', placeLabel: 'Paris, France', upfrontAmount: null, parcelWeightGrams: 1300, international: true, ...overrides });

    it('WhatsApp s’ouvre vers l’équipe avec le message prérempli : texte, lien de secours, poids, total « à confirmer » et pas de paiement sur le site', () => {
      const html = renderToStaticMarkup(<OrderConfirmation order={abroad()} depositAmount={2000} />).replace(/[\u202f\u00a0]/g, ' ');
      expect(html).toContain('WhatsApp s’ouvre sur la conversation avec notre équipe');
      expect(html).toContain('wa.me/2250102030405');
      expect(html).toContain('Ouvrir WhatsApp avec ma commande');
      expect(html).toContain('Le paiement ne se fait pas sur le site pour une expédition internationale');
      expect(html).toContain('TapTap Send');
      expect(html).toContain('Poids estimé du colis');
      expect(html).toContain('1,30 kg');
      expect(html).toContain('à partir de 12 000 FCFA, à confirmer');
      expect(html).toContain('montant confirmé par notre équipe');
    });

    it('ancienne commande « e-mail seulement » (le serveur ne fournit aucun lien) : aucune redirection, l’e-mail de confirmation est annoncé et l’équipe propose les moyens de paiement', () => {
      const html = renderToStaticMarkup(<OrderConfirmation order={abroad({ whatsappUrl: null })} depositAmount={2000} />);
      expect(html).not.toContain('wa.me');
      expect(html).not.toContain('Ouvrir WhatsApp avec ma commande');
      expect(html).not.toContain('Vous avez choisi l’e-mail');
      expect(html).toContain('Un e-mail de confirmation vous est envoyé');
      expect(html).toContain('puis vous propose les moyens de paiement disponibles');
    });

    it('avec le lien : l’e-mail de confirmation est aussi annoncé (les deux coordonnées sont obligatoires)', () => {
      const html = renderToStaticMarkup(<OrderConfirmation order={abroad()} depositAmount={2000} />);
      expect(html).toContain('Un e-mail de confirmation vous est aussi envoyé');
    });

    it('numéro WhatsApp de la boutique non configuré : pas de lien, mais l’information reste claire', () => {
      const html = renderToStaticMarkup(<OrderConfirmation order={abroad({ whatsappUrl: null })} depositAmount={2000} />);
      expect(html).not.toContain('wa.me');
      expect(html).toContain('Notre équipe vous contactera sur WhatsApp');
      expect(html).toContain('Le paiement ne se fait pas sur le site pour une expédition internationale');
    });

    it('une commande sans le champ « international » (gardée dans l’onglet avant ce changement) n’ouvre jamais WhatsApp', () => {
      const html = renderToStaticMarkup(<OrderConfirmation order={order({ zoneType: 'INTERNATIONAL', placeLabel: 'Paris, France' })} depositAmount={2000} />);
      expect(html).not.toContain('wa.me');
      expect(html).not.toContain('WhatsApp s’ouvre');
    });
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
