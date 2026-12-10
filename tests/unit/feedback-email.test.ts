import { describe, expect, it } from 'vitest';
import { buildFeedbackAlertEmail, buildStatusChangedEmail } from '@/server/services/email-templates';

const alert = (overrides: Partial<Parameters<typeof buildFeedbackAlertEmail>[0]> = {}) =>
  buildFeedbackAlertEmail({
    storeName: 'Meëra Kinks',
    siteRating: 5,
    serviceRating: null,
    topicLabels: [],
    message: 'Très beau site',
    verified: true,
    wantsReply: false,
    low: false,
    receivedAt: '08/12/2026 12:30',
    adminUrl: 'https://meerakinks.example/admin/retours',
    ...overrides,
  });

describe('alerte « nouvel avis »', () => {
  it('avis normal : sujet sans ⚠️, notes en étoiles, message et lien vers le back-office', () => {
    const mail = alert({ serviceRating: 4, topicLabels: ['Prix'] });
    expect(mail.subject.startsWith('⚠️')).toBe(false);
    for (const text of [mail.html, mail.text]) {
      expect(text).toContain('Très beau site');
      expect(text).toContain('Prix');
    }
    expect(mail.text).toContain('★★★★★ (5/5)');
    expect(mail.text).toContain('★★★★☆ (4/5)');
    expect(mail.html).toContain('https://meerakinks.example/admin/retours');
  });

  it('note basse : sujet « ⚠️ … à lire rapidement »', () => {
    const mail = alert({ siteRating: 1, low: true });
    expect(mail.subject).toMatch(/^⚠️ Un avis à lire rapidement/);
  });

  it('ne contient JAMAIS les coordonnées : seulement « souhaitée : dans le back-office »', () => {
    const mail = alert({ wantsReply: true });
    expect(mail.text).toContain('coordonnées dans le back-office');
    expect(mail.html + mail.text).not.toMatch(/@exemple|\+225|mailto:/);
  });

  it('le message de la cliente est échappé (pas de HTML injecté) et sans lien : le texte brut le garde tel quel', () => {
    const mail = alert({ message: '<script>alert(1)</script> & <b>gras</b>' });
    expect(mail.html).not.toContain('<script>');
    expect(mail.html).toContain('&lt;script&gt;');
    expect(mail.text).toContain('<script>alert(1)</script>');
  });

  it('un sujet de courriel reste sur une ligne', () => {
    expect(alert({ storeName: 'Meëra\r\nBcc: x@y.z' }).subject).not.toMatch(/[\r\n]/);
  });

  it('sans message : le dit ; sans lien : pas de bouton', () => {
    const mail = alert({ message: null, adminUrl: null });
    expect(mail.text).toContain('Pas de message écrit.');
    expect(mail.html).not.toContain('<a ');
  });
});

describe('courriel « livrée » : lien pour donner son avis', () => {
  const receipt = { customer: { fullName: 'Awa Koné' } } as never;
  const build = (deliveryStatus: string, feedbackUrl?: string | null) => buildStatusChangedEmail({ reference: 'CMD-7K3M9QXP', receipt, storeName: 'Meëra Kinks', deliveryStatus: deliveryStatus as never, feedbackUrl });

  it('commande livrée avec lien : bouton et lien en texte brut', () => {
    const mail = build('DELIVERED', 'https://meerakinks.example/?avis=CMD-7K3M9QXP');
    expect(mail.html).toContain('Donner mon avis');
    expect(mail.text).toContain('https://meerakinks.example/?avis=CMD-7K3M9QXP');
  });

  it('autres statuts, ou sans lien : aucune invitation', () => {
    expect(build('SHIPPED', 'https://meerakinks.example/?avis=CMD-7K3M9QXP').html).not.toContain('Donner mon avis');
    expect(build('DELIVERED', null).text).not.toContain('avis');
    expect(build('DELIVERED').html).not.toContain('Donner mon avis');
  });
});
