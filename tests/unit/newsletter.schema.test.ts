import { describe, expect, it } from 'vitest';
import { NEWSLETTER_EMAIL_MAX } from '@/lib/constants/newsletter';
import { newsletterEmailSchema, newsletterSubscribeSchema, newsletterTokenSchema, subscribersQuerySchema } from '@/lib/validation/newsletter.schema';

const message = (result: { success: boolean; error?: { issues: Array<{ message: string }> } }) => result.error?.issues[0]?.message;

describe('adresse e-mail de la newsletter', () => {
  it('est nettoyée et mise en minuscules', () => {
    expect(newsletterEmailSchema.parse('  Awa.Kone@Example.COM ')).toBe('awa.kone@example.com');
  });
  it('refuse une adresse vide, invalide ou trop longue avec un message en français', () => {
    expect(message(newsletterEmailSchema.safeParse(''))).toBe('Indiquez votre adresse e-mail.');
    expect(message(newsletterEmailSchema.safeParse(undefined))).toBe('Indiquez votre adresse e-mail.');
    expect(message(newsletterEmailSchema.safeParse('pas-une-adresse'))).toContain('ne semble pas valide');
    expect(message(newsletterEmailSchema.safeParse(`${'a'.repeat(NEWSLETTER_EMAIL_MAX)}@example.com`))).toContain('trop longue');
  });
});

describe('formulaire du pied de page', () => {
  it('accepte l’adresse et un champ piège vide ; le champ piège rempli est conservé pour que la route le repère', () => {
    expect(newsletterSubscribeSchema.parse({ email: 'awa@example.com', companyFax: '' })).toEqual({ email: 'awa@example.com', companyFax: '' });
    expect(newsletterSubscribeSchema.parse({ email: 'awa@example.com', companyFax: 'robot' }).companyFax).toBe('robot');
  });
  it('ne laisse jamais le navigateur choisir la source ni le statut', () => {
    const parsed = newsletterSubscribeSchema.parse({ email: 'awa@example.com', source: 'ORDER', status: 'ACTIVE' }) as Record<string, unknown>;
    expect(Object.keys(parsed)).toEqual(['email']);
  });
});

describe('jeton de confirmation ou de désinscription', () => {
  const valid = 'a'.repeat(43);
  it('accepte exactement 43 caractères base64url', () => {
    expect(newsletterTokenSchema.safeParse({ token: valid }).success).toBe(true);
    expect(newsletterTokenSchema.safeParse({ token: `${'a_-9'.repeat(10)}abc` }).success).toBe(true);
  });
  it('refuse un jeton trop court, trop long, avec des caractères interdits ou absent', () => {
    for (const token of ['', 'court', valid.slice(1), `${valid}a`, `${valid.slice(1)}!`, `${valid.slice(1)} `, '<script>'.padEnd(43, 'a')]) {
      expect(newsletterTokenSchema.safeParse({ token }).success).toBe(false);
    }
    expect(message(newsletterTokenSchema.safeParse({}))).toBe('Lien invalide.');
  });
});

describe('recherche des abonnées (back-office)', () => {
  it('page par défaut 1, statut et recherche facultatifs, bornes respectées', () => {
    expect(subscribersQuerySchema.parse({})).toEqual({ page: 1 });
    expect(subscribersQuerySchema.parse({ status: 'ACTIVE', search: ' awa ', page: '3' })).toEqual({ status: 'ACTIVE', search: 'awa', page: 3 });
    expect(subscribersQuerySchema.safeParse({ status: 'TOUS' }).success).toBe(false);
    expect(subscribersQuerySchema.safeParse({ page: '0' }).success).toBe(false);
    expect(subscribersQuerySchema.safeParse({ page: '10001' }).success).toBe(false);
    expect(subscribersQuerySchema.safeParse({ search: 'x'.repeat(121) }).success).toBe(false);
  });
});
