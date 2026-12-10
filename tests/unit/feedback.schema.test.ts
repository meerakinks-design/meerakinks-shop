import { describe, expect, it } from 'vitest';
import { FEEDBACK_LIMITS, FEEDBACK_TOPICS, feedbackIdFromDedupeKey, FEEDBACK_ALERT_DEDUPE_KEY } from '@/lib/constants/feedback';
import { feedbackInputSchema } from '@/lib/validation/feedback.schema';

const KEY = 'a1b2c3d4-e5f6-4789-8abc-0123456789ab';
const base = { siteRating: 4, idempotencyKey: KEY };
const fieldsOf = (input: unknown) => {
  const result = feedbackInputSchema.safeParse(input);
  return result.success ? null : Object.keys(result.error.flatten().fieldErrors);
};

describe('feedbackInputSchema', () => {
  it('une note du site suffit : tout le reste est facultatif', () => {
    const result = feedbackInputSchema.parse(base);
    expect(result).toMatchObject({ siteRating: 4, topics: [], wantsReply: false, publishConsent: false });
    expect(result.serviceRating).toBeUndefined();
    expect(result.message).toBeUndefined();
  });

  it('la note du site est obligatoire et comprise entre 1 et 5 ; celle du service est facultative (0 ou null = pas de note)', () => {
    for (const siteRating of [undefined, 0, 6, 2.5, '4', null]) expect(fieldsOf({ ...base, siteRating })).toContain('siteRating');
    expect(feedbackInputSchema.parse({ ...base, serviceRating: null }).serviceRating).toBeUndefined();
    expect(feedbackInputSchema.parse({ ...base, serviceRating: 0 }).serviceRating).toBeUndefined();
    expect(feedbackInputSchema.parse({ ...base, serviceRating: 2 }).serviceRating).toBe(2);
    expect(fieldsOf({ ...base, serviceRating: 9 })).toContain('serviceRating');
  });

  it('les sujets : sans doublon, dans l’ordre d’affichage, et seulement ceux de la liste', () => {
    expect(feedbackInputSchema.parse({ ...base, topics: ['PRICES', 'SITE_DESIGN', 'PRICES'] }).topics).toEqual(['SITE_DESIGN', 'PRICES']);
    expect(fieldsOf({ ...base, topics: ['PIRATE'] })).toContain('topics');
    expect(fieldsOf({ ...base, topics: [...FEEDBACK_TOPICS, ...FEEDBACK_TOPICS] })).toContain('topics');
  });

  it('le message est nettoyé, borné, et refuse les caractères de contrôle (les retours à la ligne passent)', () => {
    expect(feedbackInputSchema.parse({ ...base, message: '  Bravo\r\nMerci  ' }).message).toBe('Bravo\nMerci');
    expect(feedbackInputSchema.parse({ ...base, message: '   ' }).message).toBeUndefined();
    expect(fieldsOf({ ...base, message: 'x'.repeat(FEEDBACK_LIMITS.message + 1) })).toContain('message');
    expect(fieldsOf({ ...base, message: 'ok\u0000pas ok' })).toContain('message');
  });

  it('la référence de commande doit avoir la bonne forme (mise en majuscules) ; vide = absente', () => {
    expect(feedbackInputSchema.parse({ ...base, orderReference: 'cmd-7k3m9qxp' }).orderReference).toBe('CMD-7K3M9QXP');
    expect(feedbackInputSchema.parse({ ...base, orderReference: '' }).orderReference).toBeUndefined();
    expect(fieldsOf({ ...base, orderReference: 'CMD-1' })).toContain('orderReference');
  });

  it('« on me répond » exige une adresse ou un numéro valide ; sans cette case, les coordonnées ne sont pas exigées', () => {
    expect(fieldsOf({ ...base, wantsReply: true })).toContain('email');
    expect(fieldsOf({ ...base, wantsReply: true, email: 'pas-une-adresse' })).toContain('email');
    expect(fieldsOf({ ...base, wantsReply: true, phone: '12' })).toContain('phone');
    expect(fieldsOf({ ...base, wantsReply: true, email: 'Awa@Exemple.ci' })).toBeNull();
    expect(fieldsOf({ ...base, wantsReply: true, phone: '07 00 00 00 00' })).toBeNull();
    expect(fieldsOf(base)).toBeNull();
  });

  it('l’accord d’affichage exige un prénom ET un message', () => {
    const missing = fieldsOf({ ...base, publishConsent: true }) ?? [];
    expect(missing).toContain('firstName');
    expect(missing).toContain('message');
    expect(fieldsOf({ ...base, publishConsent: true, message: 'Super', firstName: 'A' })).toContain('firstName');
    expect(fieldsOf({ ...base, publishConsent: true, message: 'Super', firstName: 'Awa' })).toBeNull();
  });

  it('la clé d’envoi est obligatoire et de forme valide', () => {
    expect(fieldsOf({ siteRating: 4 })).toContain('idempotencyKey');
    expect(fieldsOf({ ...base, idempotencyKey: 'court' })).toContain('idempotencyKey');
  });
});

describe('clé de l’alerte', () => {
  it('l’identifiant du retour se relit dans la clé ; une clé étrangère ou piégée est refusée', () => {
    expect(feedbackIdFromDedupeKey(FEEDBACK_ALERT_DEDUPE_KEY('cm9abcdefghij'))).toBe('cm9abcdefghij');
    expect(feedbackIdFromDedupeKey('backup-alert:STALE:1')).toBeNull();
    expect(feedbackIdFromDedupeKey('feedback:')).toBeNull();
    expect(feedbackIdFromDedupeKey('feedback:../../etc')).toBeNull();
  });
});
