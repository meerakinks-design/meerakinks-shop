import { SMASH_COOKIE } from '@/lib/constants/smash-board';

// Cookie d'identité du joueur du classement : HttpOnly (illisible par le code de la page, y compris un script tiers), SameSite=Lax,
// limité à l'API du jeu (Path) et `Secure` sur https. Il ne contient qu'un secret aléatoire de 256 bits : le serveur n'en garde que le hash.

/** 32 octets en base64url = 43 caractères : toute autre forme est refusée sans toucher à la base. */
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function readPlayerToken(request: Request): string | null {
  const header = request.headers.get('cookie');
  if (!header) return null;
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator === -1 || part.slice(0, separator).trim() !== SMASH_COOKIE.name) continue;
    const value = part.slice(separator + 1).trim();
    return TOKEN_PATTERN.test(value) ? value : null;
  }
  return null;
}

/** Sur https (production), le cookie n'est envoyé qu'en connexion sécurisée. */
export function isSecureRequest(request: Request): boolean {
  const forwarded = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  if (forwarded) return forwarded === 'https';
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return false;
  }
}

export function serializePlayerCookie(token: string, options: { secure: boolean }): string {
  const attributes = [`${SMASH_COOKIE.name}=${token}`, `Path=${SMASH_COOKIE.path}`, `Max-Age=${SMASH_COOKIE.days * 24 * 60 * 60}`, 'HttpOnly', 'SameSite=Lax'];
  if (options.secure) attributes.push('Secure');
  return attributes.join('; ');
}

export function serializePlayerCookieDeletion(options: { secure: boolean }): string {
  const attributes = [`${SMASH_COOKIE.name}=`, `Path=${SMASH_COOKIE.path}`, 'Max-Age=0', 'HttpOnly', 'SameSite=Lax'];
  if (options.secure) attributes.push('Secure');
  return attributes.join('; ');
}
