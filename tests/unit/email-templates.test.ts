import { describe, expect, it } from 'vitest';
import { formatFcfa } from '@/lib/money';
import {
  buildCustomerReceivedEmail,
  buildNewVisitorEmail,
  buildNewsletterConfirmEmail,
  buildPromoAnnouncementEmail,
  buildSellerNewOrderEmail,
  buildStatusChangedEmail,
  escapeHtml,
  toSubject,
} from '@/server/services/email-templates';
import { buildReceiptData, type ReceiptData } from '@/server/services/receipt.service';

const receipt = (overrides: Partial<Parameters<typeof buildReceiptData>[0]> = {}): ReceiptData =>
  buildReceiptData({
    issuedAt: new Date('2026-11-17T10:00:00.000Z'),
    shop: { name: 'Awa Beauty', legalName: null, address: null, contactPhone: null, contactEmail: null },
    depositAmount: 2000,
    customer: { fullName: 'Awa Koné', phone: '+2250700000000', email: 'awa@example.com' },
    delivery: { zoneType: 'ABIDJAN', country: 'Côte d’Ivoire', city: 'Cocody', address: 'Riviera Palmeraie\nPortail bleu' },
    lines: [{ name: 'Sérum éclat', unitPrice: 10000, quantity: 2, lineTotal: 20000 }],
    subtotal: 20000,
    deliveryFee: null,
    total: null,
    upfrontAmount: 2000,
    ...overrides,
  });

const seller = (data = receipt(), customerNote: string | null = null, adminUrl: string | null = null) => buildSellerNewOrderEmail({ reference: 'CMD-7K3M9QXP', receipt: data, customerNote, storeName: 'Awa Beauty', adminUrl });
const customer = (data = receipt()) => buildCustomerReceivedEmail({ reference: 'CMD-7K3M9QXP', receipt: data, storeName: 'Awa Beauty' });

describe('outils', () => {
  it('escapeHtml neutralise tout ce qui peut devenir une balise', () => {
    expect(escapeHtml(`<img src=x onerror="alert('1')"> & co`)).toBe('&lt;img src=x onerror=&quot;alert(&#39;1&#39;)&quot;&gt; &amp; co');
  });
  it('toSubject tient sur une ligne et reste borné', () => {
    expect(toSubject('Nouvelle\r\ncommande\tBcc: x@y.z')).toBe('Nouvelle commande Bcc: x@y.z');
    expect(toSubject('x'.repeat(400))).toHaveLength(150);
  });
});

describe('alerte à la vendeuse', () => {
  it('a un sujet clair et reprend tout ce qu’il faut pour agir', () => {
    const email = seller();
    expect(email.subject).toBe('Nouvelle commande CMD-7K3M9QXP — Awa Koné');
    for (const content of [email.html, email.text]) {
      expect(content).toContain('CMD-7K3M9QXP');
      expect(content).toContain('Awa Koné');
      expect(content).toContain('+225 07 00 00 00 00');
      expect(content).toContain('awa@example.com');
      expect(content).toContain('Cocody (Abidjan)');
      expect(content).toContain('Sérum éclat');
      expect(content).toContain(formatFcfa(20000));
      expect(content).toContain('à confirmer');
      expect(content).toContain('acompte de');
    }
  });

  it('donne le lien WhatsApp du client et les étapes à suivre (annexe B, RM-09)', () => {
    const email = seller();
    expect(email.html).toContain('href="https://wa.me/2250700000000"');
    expect(email.text).toContain('https://wa.me/2250700000000');
    for (const step of ['vérifier les informations fournies', 'confirmer la disponibilité des produits', 'communiquer les modalités de paiement']) {
      expect(email.text).toContain(step);
    }
    expect(email.text).toContain('Aucun paiement n’est enregistré à ce stade');
  });

  it('ÉCHAPPE tout ce que le client a saisi : aucune balise ne passe dans la boîte de la vendeuse', () => {
    const hostile = receipt({
      customer: { fullName: '<b>Awa</b> "><script>alert(1)</script>', phone: '+2250700000000', email: 'a"b@example.com' },
      delivery: { zoneType: 'ABIDJAN', country: 'Côte d’Ivoire', city: '<i>Cocody</i>', address: '<script>steal()</script>\n<img src=x onerror=alert(2)>' },
      lines: [{ name: '<script>produit()</script>', unitPrice: 1000, quantity: 1, lineTotal: 1000 }],
    });
    const { html } = seller(hostile, '<iframe src="https://evil.example"></iframe>');
    expect(html).not.toMatch(/<script|<iframe|<img |<b>Awa|<i>Cocody/i);
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('&lt;iframe');
  });

  it('un nom piégé ne peut pas casser le sujet ni y injecter un en-tête', () => {
    const sneaky = receipt({ customer: { fullName: 'Awa Koné\r\nBcc: pirate@example.com', phone: '+2250700000000', email: null } });
    expect(seller(sneaky).subject).not.toMatch(/[\r\n]/);
  });

  it('la note du client n’apparaît que si elle existe', () => {
    expect(seller().text).not.toContain('Note du client');
    expect(seller(receipt(), 'Appelez avant\nde passer.').text).toContain('Note du client : Appelez avant de passer.');
    expect(seller(receipt(), 'Appelez avant\nde passer.').html).toContain('Appelez avant<br>de passer.');
  });

  it('hors Abidjan : paiement intégral, sans numéro de paiement (RM-08)', () => {
    const outside = receipt({ delivery: { zoneType: 'INTERNATIONAL', country: 'France', city: 'Lyon', address: '12 rue des Fleurs' }, upfrontAmount: null });
    const email = seller(outside);
    expect(email.text).toContain('Lyon, France');
    expect(email.text).toContain('paiement intégral');
    expect(email.text).toContain('À régler avant expédition : montant confirmé par notre équipe');
    for (const content of [email.html, email.text]) expect(content).not.toMatch(/wave\s*:?\s*\+?\d/i);
  });
});

describe('accusé de réception au client', () => {
  it('remercie, rappelle la référence et le récapitulatif', () => {
    const email = customer();
    expect(email.subject).toBe('Votre commande CMD-7K3M9QXP est enregistrée');
    for (const content of [email.html, email.text]) {
      expect(content).toContain('Bonjour Awa Koné,');
      expect(content).toContain('Merci pour votre confiance !');
      expect(content).toContain('CMD-7K3M9QXP');
      expect(content).toContain('Sérum éclat');
      expect(content).toContain('à confirmer');
    }
  });

  it('reprend le texte validé de l’annexe B selon la zone (RM-11, RM-41)', () => {
    expect(customer().text).toContain('Pour les commandes dans les communes d’Abidjan : le paiement s’effectue à la livraison ; un acompte de');
    const outside = customer(receipt({ delivery: { zoneType: 'INTERIOR', country: 'Côte d’Ivoire', city: 'Bouaké', address: 'Quartier Air France' }, upfrontAmount: null }));
    expect(outside.text).toContain('le paiement intégral de la commande est requis avant l’expédition');
    expect(outside.text).not.toContain('communes d’Abidjan');
    expect(customer().text).toContain('Après réception de la commande, l’équipe vous écrit par e-mail, à cette adresse, afin de :');
  });

  it('ne promet rien : ni paiement reçu, ni délai de livraison (RM-10, RM-42)', () => {
    const text = customer().text.toLowerCase();
    expect(text).not.toMatch(/payée|paiement reçu|paiement confirmé|bien reçu votre paiement/);
    expect(text).not.toMatch(/\d+\s*(heures|jours)|sous 24|sous 48|livraison express|garantie/);
  });

  it('annonce le délai indicatif de la zone, figé dans le reçu, avec la confirmation par WhatsApp', () => {
    const withDelay = receipt({ delivery: { zoneType: 'ABIDJAN', country: 'Côte d’Ivoire', city: 'Cocody', address: 'Rue 1', delay: { minHours: 24, maxHours: 24 } } });
    expect(customer(withDelay).text).toContain('Délai indicatif : 24 h.');
    expect(customer(withDelay).text).toContain('L’équipe vous confirme le délai exact sur WhatsApp.');
  });

  it('n’ajoute les coordonnées de la boutique que si elles existent', () => {
    expect(customer().text).not.toContain('Une question ?');
    const withContact = receipt({ shop: { name: 'Awa Beauty', legalName: null, address: null, contactPhone: '+225 01 02 03 04 05', contactEmail: 'contact@awa.example' } });
    expect(customer(withContact).text).toContain('Une question ? +225 01 02 03 04 05 · contact@awa.example');
  });

  it('échappe le nom du client et les noms de produits', () => {
    const hostile = receipt({
      customer: { fullName: '<script>x</script> Koné', phone: '+2250700000000', email: null },
      lines: [{ name: '<b>Pack</b>', unitPrice: 1000, quantity: 1, lineTotal: 1000 }],
    });
    expect(customer(hostile).html).not.toMatch(/<script|<b>Pack/);
  });
});

describe('changement de statut', () => {
  it('annonce le nouveau statut avec son libellé', () => {
    const email = buildStatusChangedEmail({ reference: 'CMD-7K3M9QXP', receipt: receipt(), storeName: 'Awa Beauty', deliveryStatus: 'CONFIRMED' });
    expect(email.subject).toBe('Votre commande CMD-7K3M9QXP : Confirmée');
    expect(email.text).toContain('Bonjour Awa Koné,');
    expect(email.html).toContain('<strong>Confirmée</strong>');
  });
});

describe('forme des emails', () => {
  it('sont des documents HTML autonomes (aucune image distante, aucun script) avec alternative texte', () => {
    for (const email of [seller(), customer()]) {
      expect(email.html).toMatch(/^<!doctype html><html lang="fr">/);
      expect(email.html).not.toMatch(/<script|<img|<link|src="http/i);
      expect(email.text.length).toBeGreaterThan(50);
      expect(email.text).not.toContain('<');
    }
  });
});

describe('mise en page aux couleurs de la marque', () => {
  it('reprend la charte (orange, beige, marron) et le code couleur jaune / orange / marron du dossier produit', () => {
    const { html } = seller();
    for (const color of ['#F47C26', '#F8EEDC', '#7F3F20', '#FF9500']) expect(html).toContain(color);
  });

  it('la référence est une pastille et le texte d’aperçu résume la commande (client, lieu, total)', () => {
    const { html } = seller();
    expect(html).toContain('border-radius:999px');
    expect(html).toContain('Awa Koné · Cocody (Abidjan) · total à confirmer');
  });

  it('les étapes de la vendeuse et de la cliente sont numérotées (c’est un ordre à suivre)', () => {
    for (const { html } of [seller(), customer()]) {
      expect(html).toContain('line-height:24px;text-align:center">1</span>');
      expect(html).toContain('line-height:24px;text-align:center">4</span>');
      expect(html).toContain('Vérifier les informations fournies');
    }
  });

  it('le bouton « Ouvrir la commande » n’existe que si l’adresse du back-office est connue, et elle est échappée', () => {
    expect(seller().html).not.toContain('Ouvrir la commande');
    const withLink = seller(receipt(), null, 'https://boutique.example/admin/commandes/abc?x="1"').html;
    expect(withLink).toContain('Ouvrir la commande');
    expect(withLink).toContain('href="https://boutique.example/admin/commandes/abc?x=&quot;1&quot;"');
  });

  it('le bouton WhatsApp est une cellule colorée (s’affiche aussi sous Outlook), pas un simple lien', () => {
    expect(seller().html).toMatch(/<td bgcolor="#F47C26"[^>]*><a href="https:\/\/wa\.me\/2250700000000"/);
  });
});

describe('alerte « Nouvelle visite » (P-45)', () => {
  const input = {
    storeName: 'Meëra Kinks',
    sourceLabel: 'Instagram',
    landingPath: '/produit/serum',
    country: 'Côte d’Ivoire',
    region: 'Abidjan',
    city: 'Abidjan',
    device: 'mobile',
    browser: 'Chrome (Android)',
    arrivedAt: '23/11/2026 10:05',
  };

  it('annonce la zone dans l’objet et donne provenance, page d’arrivée, appareil et heure d’Abidjan', () => {
    const email = buildNewVisitorEmail(input);
    expect(email.subject).toBe('Nouvelle visite depuis Abidjan, Côte d’Ivoire');
    for (const expected of ['Instagram', '/produit/serum', 'mobile · Chrome (Android)', '23/11/2026 10:05']) {
      expect(email.html).toContain(expected);
      expect(email.text).toContain(expected);
    }
  });

  it('ne contient ni adresse IP ni donnée de commande, et le dit', () => {
    const email = buildNewVisitorEmail(input);
    expect(email.text).not.toMatch(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/);
    expect(email.text).toContain('Aucune adresse IP');
  });

  it('une zone inconnue n’invente rien', () => {
    const email = buildNewVisitorEmail({ ...input, country: null, region: null, city: null, device: null, browser: null });
    expect(email.subject).toBe('Nouvelle visite depuis zone inconnue');
    expect(email.text).toContain('Zone approximative : non précisée');
    expect(email.text).toContain('Appareil : non précisé');
  });

  it('échappe le contenu venu du navigateur (page d’arrivée)', () => {
    const email = buildNewVisitorEmail({ ...input, landingPath: '/<script>alert(1)</script>' });
    expect(email.html).not.toContain('<script>');
  });
});

describe('newsletter : confirmation d’inscription', () => {
  const CONFIRM = 'https://meerakinks.com/newsletter/confirmation?token=' + 'N'.repeat(43);
  const email = buildNewsletterConfirmEmail({ storeName: 'Meëra Kinks', confirmUrl: CONFIRM });

  it('a un sujet clair, un bouton unique vers la page de confirmation et une version texte', () => {
    expect(email.subject).toBe('Confirmez votre inscription aux offres Meëra Kinks');
    expect(email.html).toContain(`href="${CONFIRM}"`);
    expect((email.html.match(/<a /g) ?? []).length).toBe(1);
    expect(email.text).toContain(CONFIRM);
    expect(email.text).toContain('ignorez simplement cet e-mail');
  });

  it('dit que, sans confirmation, rien n’est envoyé ; aucune image distante, aucun script', () => {
    expect(email.html).toContain('sans votre confirmation, vous ne recevrez rien');
    expect(email.html).not.toMatch(/<img|<script|https?:\/\/[^"' ]+\.(png|jpg|gif|svg)/i);
  });

  it('échappe le nom de la boutique (aucune balise injectée)', () => {
    const hostile = buildNewsletterConfirmEmail({ storeName: '<script>alert(1)</script>', confirmUrl: CONFIRM });
    expect(hostile.html).not.toContain('<script>');
    expect(hostile.html).toContain('&lt;script&gt;');
  });
});

describe('newsletter : annonce de promotion', () => {
  const input = {
    storeName: 'Meëra Kinks',
    percent: 20,
    scopeLabel: 'Nos soins et Nos duos',
    endsAt: new Date('2026-12-15T23:59:00Z'),
    shopUrl: 'https://meerakinks.com/?filtre=offres#boutique',
    unsubscribeUrl: 'https://meerakinks.com/newsletter/desabonnement?token=' + 'U'.repeat(43),
  };
  const email = buildPromoAnnouncementEmail(input);

  it('l’objet annonce la réduction, le périmètre et la fin', () => {
    expect(email.subject).toBe('−20 % sur Nos soins et Nos duos jusqu’au 15 déc.');
  });

  it('contient la date de fin, le périmètre, UN bouton « Voir les offres » et le lien de désinscription (HTML et texte)', () => {
    for (const content of [email.html, email.text]) {
      expect(content).toContain('Jusqu’au 15 décembre à 23 h 59');
      expect(content).toContain('Nos soins et Nos duos');
      expect(content).toContain('Voir les offres');
      expect(content).toContain(input.unsubscribeUrl);
      expect(content).toContain('Se désinscrire');
    }
    expect(email.html).toContain('href="https://meerakinks.com/?filtre=offres#boutique"');
    expect(email.html).toContain('vous vous êtes inscrite aux offres de Meëra Kinks');
  });

  it('n’a plus la mention « envoyé automatiquement » des e-mails de commande, mais le motif d’envoi', () => {
    expect(email.html).not.toContain('Email envoyé automatiquement');
  });

  it('aucune image distante, aucun script ; tout contenu variable est échappé', () => {
    expect(email.html).not.toMatch(/<img|<script/i);
    const hostile = buildPromoAnnouncementEmail({ ...input, scopeLabel: '<b onmouseover=x>soins</b>', unsubscribeUrl: 'https://meerakinks.com/x?a=1&b="2"' });
    expect(hostile.html).not.toContain('<b onmouseover');
    expect(hostile.html).toContain('&lt;b onmouseover=x&gt;');
    expect(hostile.html).toContain('a=1&amp;b=&quot;2&quot;');
  });
});

describe('accusé de réception : bouton de confirmation d’inscription aux offres', () => {
  const URL_CONFIRM = 'https://meerakinks.com/newsletter/confirmation?token=' + 'N'.repeat(43);
  it('absent par défaut (aucun changement pour les clientes qui n’ont pas coché la case)', () => {
    const email = customer();
    expect(email.html).not.toContain('/newsletter/confirmation');
    expect(email.text).not.toContain('/newsletter/confirmation');
  });
  it('présent seulement quand un lien est fourni : un bouton dans l’e-mail déjà prévu, aucun e-mail en plus', () => {
    const email = buildCustomerReceivedEmail({ reference: 'CMD-7K3M9QXP', receipt: receipt(), storeName: 'Awa Beauty', newsletterConfirmUrl: URL_CONFIRM });
    expect(email.html).toContain(`href="${URL_CONFIRM}"`);
    expect(email.html).toContain('Recevoir nos offres ?');
    expect(email.text).toContain(URL_CONFIRM);
    expect(customer().subject).toBe(email.subject);
  });
});
