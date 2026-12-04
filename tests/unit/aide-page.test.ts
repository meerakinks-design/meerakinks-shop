import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { AIDE, deliveryZonesHelp } from '@/content/aide';
import { DELIVERY_FEES, deliveryFeeLine } from '@/content/livraison';
import { SEO } from '@/content/seo';
import { PUBLIC_ROUTES } from '@/lib/constants/routes';

const read = (file: string) => readFileSync(path.join(process.cwd(), file), 'utf8');

describe('page Aide : parcours d’une commande et organisation des livraisons', () => {
  it('reprend les quatre étapes du parcours, dans l’ordre', () => {
    expect(AIDE.journey.steps.map((step) => step.title)).toEqual([
      'Vous passez commande',
      'Votre commande est enregistrée',
      'Nous vous contactons sur WhatsApp',
      'Paiement et préparation',
    ]);
    expect(AIDE.journey.steps[2]?.items).toHaveLength(6);
  });

  it('décrit les trois destinations ; l’acompte vient des réglages', () => {
    const zones = deliveryZonesHelp(2000);
    expect(zones.map((zone) => zone.type)).toEqual(['ABIDJAN', 'INTERIOR', 'INTERNATIONAL']);
    expect(zones[0]?.payment).toMatch(/2.000 FCFA/);
    expect(zones[0]?.steps).toHaveLength(6);
    expect(zones[1]?.steps).toHaveLength(7);
    expect(zones[2]?.steps).toHaveLength(7);
    expect(zones[1]?.payment).toContain('intégral');
    expect(deliveryZonesHelp(3500)[0]?.payment).toMatch(/3.500 FCFA/);
  });

  it('écrit « notre équipe », jamais « la vendeuse », et n’invente pas de frais', () => {
    const text = JSON.stringify([AIDE, deliveryZonesHelp(2000)]);
    expect(text).not.toMatch(/vendeuse/i);
    expect(text).not.toContain("'");
    expect(text).toContain('Licy Express');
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

  it('annonce « à partir de 1 000 FCFA » à Abidjan (selon la commune), puis 2 500 FCFA à l’intérieur et 6 000 FCFA à l’international (fixes)', () => {
    expect(DELIVERY_FEES).toEqual({ ABIDJAN: 1000, INTERIOR: 2500, INTERNATIONAL: 6000 });
    expect(deliveryFeeLine('ABIDJAN')).toMatch(/Livraison à Abidjan : à partir de 1.000 FCFA, selon la commune\./);
    expect(deliveryFeeLine('INTERIOR')).toMatch(/2.500 FCFA/);
    expect(deliveryFeeLine('INTERIOR')).not.toContain('à partir de');
    expect(deliveryFeeLine('INTERNATIONAL')).toMatch(/Afrique et Europe\) : 6.000 FCFA/);
    const [abidjan, interior, international] = deliveryZonesHelp(2000);
    expect(abidjan?.fee).toMatch(/à partir de 1.000 FCFA, selon votre commune/);
    expect(abidjan?.fee).not.toMatch(/quelle que soit/);
    expect(interior?.fee).toMatch(/2.500 FCFA/);
    expect(international?.fee).toMatch(/6.000 FCFA.*Afrique et d’Europe/);
  });

  it('le bouton Assistance est une icône qui se déplie au survol', () => {
    const css = read('src/styles/ui.css');
    expect(css).toMatch(/\.wa-fab-label \{[^}]*max-width: 0/);
    expect(css).toContain('.wa-fab:hover .wa-fab-label');
  });

  it('SEO : titre et description de la page', () => {
    expect(SEO.help.title).toContain('Aide');
    expect(SEO.help.description).toContain('livraison');
  });
});
