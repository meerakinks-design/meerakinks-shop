import { describe, expect, it } from 'vitest';
import { SMASH_COOKIE } from '@/lib/constants/smash-board';
import { isSecureRequest, readPlayerToken, serializePlayerCookie, serializePlayerCookieDeletion } from '@/server/smash/player-cookie';

const TOKEN = 'a'.repeat(21) + 'B'.repeat(21) + '_';
const request = (headers: Record<string, string> = {}, url = 'http://localhost/api/v1/smash/player') => new Request(url, { headers });

describe('cookie d’identité du joueur', () => {
  it('lit le secret au bon format, parmi d’autres cookies', () => {
    expect(TOKEN).toHaveLength(43);
    expect(readPlayerToken(request({ cookie: `${SMASH_COOKIE.name}=${TOKEN}` }))).toBe(TOKEN);
    expect(readPlayerToken(request({ cookie: `a=1; ${SMASH_COOKIE.name}=${TOKEN}; b=2` }))).toBe(TOKEN);
  });

  it('refuse toute autre forme sans toucher à la base (trop court, trop long, caractères étrangers, vide, absent)', () => {
    for (const value of ['', 'abc', TOKEN.slice(1), `${TOKEN}x`, `${TOKEN.slice(1)}!`, `${TOKEN.slice(1)}'`, `${TOKEN.slice(1)} `]) {
      expect(readPlayerToken(request({ cookie: `${SMASH_COOKIE.name}=${value}` }))).toBeNull();
    }
    expect(readPlayerToken(request())).toBeNull();
    expect(readPlayerToken(request({ cookie: `other=${TOKEN}` }))).toBeNull();
    expect(readPlayerToken(request({ cookie: `x${SMASH_COOKIE.name}=${TOKEN}` }))).toBeNull();
  });

  it('est posé HttpOnly, SameSite=Lax, limité à l’API du jeu, pour la durée annoncée aux visiteurs', () => {
    const cookie = serializePlayerCookie(TOKEN, { secure: false });
    expect(cookie).toContain(`${SMASH_COOKIE.name}=${TOKEN}`);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain(`Path=${SMASH_COOKIE.path}`);
    expect(cookie).toContain(`Max-Age=${SMASH_COOKIE.days * 86_400}`);
    expect(cookie).not.toContain('Secure');
    expect(cookie).not.toContain('Domain');
  });

  it('est « Secure » en https (production), y compris derrière le proxy de l’hébergeur', () => {
    expect(serializePlayerCookie(TOKEN, { secure: true })).toContain('Secure');
    expect(isSecureRequest(request({}, 'https://meerakinks.com/api/v1/smash/player'))).toBe(true);
    expect(isSecureRequest(request({ 'x-forwarded-proto': 'https' }))).toBe(true);
    expect(isSecureRequest(request({ 'x-forwarded-proto': 'http' }, 'https://x.ci/'))).toBe(false);
    expect(isSecureRequest(request())).toBe(false);
  });

  it('s’efface avec les mêmes attributs de chemin (sinon le navigateur ne le retire pas)', () => {
    const deletion = serializePlayerCookieDeletion({ secure: true });
    expect(deletion).toContain(`${SMASH_COOKIE.name}=;`);
    expect(deletion).toContain('Max-Age=0');
    expect(deletion).toContain(`Path=${SMASH_COOKIE.path}`);
    expect(deletion).toContain('HttpOnly');
    expect(deletion).toContain('Secure');
  });
});
