import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { AIDE, deliveryZonesHelp } from '@/content/aide';
import { DELIVERY_FEES, DELIVERY_FEE_IS_MINIMUM, DELIVERY_FEE_MAX, deliveryFeeLine, deliveryFeeTag } from '@/content/livraison';
import { SEO } from '@/content/seo';
import { PUBLIC_ROUTES } from '@/lib/constants/routes';

const read = (file: string) => readFileSync(path.join(process.cwd(), file), 'utf8');

describe('page Aide : parcours d’une commande et organisation des livraisons', () => {
  it('reprend les quatre étapes du parcours (flux avec paiement en ligne), dans l’ordre', () => {
    expect(AIDE.journey.steps.map((step) => step.title)).toEqual([
      'Vous passez commande',
      'Votre commande est enregistrée',
      'Vous réglez en ligne',
      'Préparation et suivi',
    ]);
    // Cartes compactes (elles s’empilent et doivent tenir à l’écran) : quatre lignes courtes au plus.
    for (const step of AIDE.journey.steps) expect(step.items.length).toBeLessThanOrEqual(4);
    expect(AIDE.journey.steps[3]?.items).toEqual(['Commande confirmée', 'En préparation', 'En livraison', 'Livrée']);
  });

  it('le parcours ne dit plus que l’équipe vous écrit d’abord sur WhatsApp : on règle en ligne, puis on suit la commande', () => {
    const journey = JSON.stringify(AIDE.journey);
    expect(journey).not.toContain('Nous vous contactons sur WhatsApp');
    expect(journey).not.toContain('contacte, principalement sur WhatsApp');
    expect(journey).toContain('en ligne');
    // L'e-mail est obligatoire à la commande (5 déc. 2026) : un e-mail part à CHAQUE étape, pour toute commande, sans condition de « moyen de contact ».
    expect(AIDE.journey.steps[3]?.text).toContain('Un e-mail vous informe de chaque étape');
    expect(JSON.stringify(AIDE.journey)).not.toContain('si vous avez choisi ce moyen de contact');
    expect(JSON.stringify(AIDE.journey.steps[0])).toContain('Numéro WhatsApp et adresse e-mail (les deux sont obligatoires)');
    expect(JSON.stringify(AIDE.journey.steps[0])).not.toContain('Numéro WhatsApp ou adresse e-mail');
    // Aucun montant écrit ici : l’acompte vient des réglages.
    expect(JSON.stringify(AIDE.journey.steps)).not.toMatch(/\d\s?\d{3}\s?FCFA/);
  });

  it('décrit les trois destinations ; l’acompte vient des réglages ; on règle en ligne juste après la commande', () => {
    const zones = deliveryZonesHelp(2000);
    expect(zones.map((zone) => zone.type)).toEqual(['ABIDJAN', 'INTERIOR', 'INTERNATIONAL']);
    expect(zones[0]?.payment).toMatch(/2.000 FCFA/);
    expect(zones[0]?.steps).toHaveLength(5);
    expect(zones[1]?.steps).toHaveLength(5);
    expect(zones[2]?.steps).toHaveLength(5);
    expect(zones[0]?.steps[1]).toMatch(/en ligne un acompte de 2.000 FCFA/);
    expect(zones[1]?.steps[2]).toContain('en ligne');
    // International : pas de paiement en ligne ; WhatsApp s'ouvre, l'équipe confirme les frais puis le total, le règlement se fait par le moyen qu'elle propose.
    expect(zones[2]?.steps[1]).toContain('WhatsApp');
    expect(zones[2]?.steps[2]).toContain('frais d’expédition exacts');
    expect(zones[2]?.steps[3]).toContain('Le paiement en ligne n’est pas proposé à l’international');
    expect(zones[2]?.fee).toContain('indicative');
    expect(zones[2]?.fee).not.toContain('s’ajoute automatiquement');
    expect(JSON.stringify(zones)).not.toContain('TapTapSend');
    expect(zones[1]?.payment).toContain('intégral');
    expect(deliveryZonesHelp(3500)[0]?.payment).toMatch(/3.500 FCFA/);
  });

  it('écrit « notre équipe », jamais « la vendeuse », et n’invente pas de frais', () => {
    const text = JSON.stringify([AIDE, deliveryZonesHelp(2000)]);
    expect(text).not.toMatch(/vendeuse/i);
    expect(text).not.toContain("'");
    for (const brand of ['Licy', 'Yango', 'Zoliv']) expect(text).not.toContain(brand); // aucune publicité pour une société de livraison
  });

  it('l’ancre « organisation-des-livraisons » existe et le panier y mène', () => {
    expect(AIDE.delivery.id).toBe('organisation-des-livraisons');
    expect(PUBLIC_ROUTES.help).toBe('/aide');
    expect(PUBLIC_ROUTES.helpDelivery).toBe('/aide#organisation-des-livraisons');
    expect(read('src/app/(boutique)/aide/page.tsx')).toContain('id={copy.delivery.id}');
    expect(read('src/components/shop/CartModal.tsx')).toContain('<DeliveryInfo');
    const info = read('src/components/shop/DeliveryInfo.tsx');
    expect(info).toContain('PUBLIC_ROUTES.helpDelivery');
    expect(info).toContain('En savoir plus');
    expect(info).toContain('<details');
  });

  it('annonce de 1 000 à 2 500 FCFA à Abidjan (selon la commune), 2 500 FCFA fixes à l’intérieur et « de 6 500 à 12 000 FCFA » à l’international (selon le poids)', () => {
    expect(DELIVERY_FEES).toEqual({ ABIDJAN: 1000, INTERIOR: 2500, INTERNATIONAL: 6500 });
    expect(deliveryFeeLine('ABIDJAN')).toMatch(/Livraison à Abidjan : de 1.000 à 2.500 FCFA, selon la commune\./);
    expect(DELIVERY_FEE_IS_MINIMUM).toEqual({ ABIDJAN: true, INTERIOR: false, INTERNATIONAL: true });
    expect(DELIVERY_FEE_MAX).toEqual({ ABIDJAN: 2500, INTERNATIONAL: 12000 });
    expect(deliveryFeeTag('ABIDJAN')).toMatch(/^de 1.000 à 2.500 FCFA$/);
    expect(deliveryFeeTag('INTERIOR')).toMatch(/^2.500 FCFA \+ commande$/);
    expect(deliveryFeeTag('INTERNATIONAL')).toMatch(/^de 6.500 à 12.000 FCFA \+ commande$/);
    expect(deliveryFeeLine('INTERIOR')).toMatch(/2.500 FCFA/);
    expect(deliveryFeeLine('INTERIOR')).not.toContain('à partir de');
    expect(deliveryFeeLine('INTERNATIONAL')).toMatch(/Afrique et Europe\) : de 6.500 à 12.000 FCFA, selon le poids \(à partir de 12.000 FCFA au-delà de 1 kg\)\./);
    const [abidjan, interior, international] = deliveryZonesHelp(2000);
    expect(abidjan?.fee).toMatch(/de 1.000 à 2.500 FCFA, selon votre commune/);
    expect(abidjan?.fee).not.toMatch(/quelle que soit/);
    expect(interior?.fee).toMatch(/2.500 FCFA/);
    expect(international?.fee).toMatch(/de 6.500 à 12.000 FCFA pour un colis jusqu’à 1 kg \(à partir de 12.000 FCFA au-delà de 1 kg\)/);
    // Plus de paiement SasPay à l'international (Afrique comprise, 8 déc. 2026) : TapTap Send ou un autre moyen proposé par l'équipe.
    expect(international?.steps.join(' ')).not.toContain('SasPay');
    expect(international?.steps.join(' ')).toContain('TapTap Send');
  });

  it('le bouton Assistance est une icône qui se déplie au survol', () => {
    const css = read('src/styles/ui.css');
    expect(css).toMatch(/\.wa-fab-label \{[^}]*max-width: 0/);
    expect(css).toContain('.wa-fab:hover .wa-fab-label');
  });

  it('cartes empilées de l’aide : même hauteur, compactes, un peu d’air après la dernière (l’étape 4 n’est plus coupée)', () => {
    const css = read('src/styles/reading.css');
    expect(css).toContain('.aide-page .aide-steps { grid-auto-rows: 1fr; padding-bottom: var(--space-6); }');
    expect(css).toMatch(/\.aide-page \.aide-steps \.why-step-card \{ flex: 1;/);
    expect(css).toMatch(/@media \(max-height: 760px\) \{\s*\.aide-page \.aide-steps \{ --why-top: 4\.75rem; --why-tab: 3rem; \}/);
    // l’empilement lui-même (sticky) reste celui de la landing
    expect(read('src/styles/ui.css')).toContain('.why-step { position: sticky; top: calc(var(--why-top) + var(--i, 0) * var(--why-tab)); }');
  });

  it('SEO : titre et description de la page', () => {
    expect(SEO.help.title).toContain('Aide');
    expect(SEO.help.description).toContain('livraison');
  });
});
