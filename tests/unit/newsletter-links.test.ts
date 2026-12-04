import { describe, expect, it } from 'vitest';
import { confirmationUrl, offersUrl, unsubscribeHeaders, unsubscribeOneClickUrl, unsubscribePageUrl } from '@/lib/shop/newsletter-links';

const SITE = 'https://meerakinks.com';
const TOKEN = 'Ab_-'.repeat(10) + 'xyz';

describe('liens des e-mails de la newsletter', () => {
  it('sont ABSOLUS et ne portent que le jeton (jamais l’adresse e-mail)', () => {
    expect(confirmationUrl(SITE, TOKEN)).toBe(`https://meerakinks.com/newsletter/confirmation?token=${TOKEN}`);
    expect(unsubscribePageUrl(SITE, TOKEN)).toBe(`https://meerakinks.com/newsletter/desabonnement?token=${TOKEN}`);
    expect(unsubscribeOneClickUrl(SITE, TOKEN)).toBe(`https://meerakinks.com/api/v1/newsletter/unsubscribe?token=${TOKEN}`);
    for (const url of [confirmationUrl(SITE, TOKEN), unsubscribePageUrl(SITE, TOKEN), unsubscribeOneClickUrl(SITE, TOKEN)]) expect(url).not.toContain('@');
  });

  it('en-têtes de désinscription en un clic (RFC 8058) : adresse entre chevrons et POST « One-Click »', () => {
    expect(unsubscribeHeaders(SITE, TOKEN)).toEqual({
      'List-Unsubscribe': `<https://meerakinks.com/api/v1/newsletter/unsubscribe?token=${TOKEN}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    });
  });

  it('le lien de l’offre mène à la section boutique avec le filtre « offres »', () => {
    expect(offersUrl(SITE)).toBe('https://meerakinks.com/?filtre=offres#boutique');
  });

  it('une base avec chemin ou barre finale ne casse pas les liens', () => {
    expect(confirmationUrl('https://meerakinks.com/', TOKEN)).toBe(`https://meerakinks.com/newsletter/confirmation?token=${TOKEN}`);
  });
});
