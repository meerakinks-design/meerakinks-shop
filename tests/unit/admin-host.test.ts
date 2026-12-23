import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { adminBlockedOnHost, adminOrigin, normalizeAdminHost, requestHostname, shopHomeHref } from '@/lib/constants/admin-host';

const read = (file: string) => readFileSync(path.join(process.cwd(), file), 'utf8');

describe('domaine du back-office (ADMIN_HOST)', () => {
  it('accepte un domaine nu ou une adresse complète, refuse le reste', () => {
    expect(normalizeAdminHost('office.exemple.com')).toBe('office.exemple.com');
    expect(normalizeAdminHost(' https://Office.Exemple.com:443/admin ')).toBe('office.exemple.com');
    for (const bad of [undefined, null, '', 'admin', 'admin..com', '-admin.com', 'a b.com', 'office.exemple.com.']) expect(normalizeAdminHost(bad)).toBeNull();
  });

  it('sans ADMIN_HOST, rien n’est bloqué (comportement d’avant)', () => {
    expect(adminBlockedOnHost('exemple.com', null)).toBe(false);
    expect(adminBlockedOnHost('xyz.vercel.app', null)).toBe(false);
  });

  it('avec ADMIN_HOST : l’admin répond sur son domaine seulement ; le poste local n’est jamais bloqué', () => {
    const admin = 'office.exemple.com';
    expect(adminBlockedOnHost('office.exemple.com', admin)).toBe(false);
    expect(adminBlockedOnHost('Office.Exemple.com:443', admin)).toBe(false);
    expect(adminBlockedOnHost('exemple.com', admin)).toBe(true);
    expect(adminBlockedOnHost('www.exemple.com', admin)).toBe(true);
    expect(adminBlockedOnHost('preview-abc123.vercel.app', admin)).toBe(true);
    expect(adminBlockedOnHost('evil-office.exemple.com', admin)).toBe(true);
    expect(adminBlockedOnHost('office.exemple.com.evil.com', admin)).toBe(true);
    expect(adminBlockedOnHost(null, admin)).toBe(true);
    expect(adminBlockedOnHost('localhost:3000', admin)).toBe(false);
    expect(requestHostname('Meerakinks.com:8080')).toBe('exemple.com');
  });

  it('les liens d’e-mail du back-office pointent vers le domaine d’admin quand il existe', () => {
    expect(adminOrigin('https://exemple.com', 'office.exemple.com')).toBe('https://office.exemple.com');
    expect(adminOrigin('exemple.com/', null)).toBe('https://exemple.com');
    expect(adminOrigin(undefined, null)).toBeNull();
    expect(adminOrigin('pas une adresse', null)).toBeNull();
  });

  it('« Voir la boutique » : adresse absolue du site, ou « / » faute d’adresse', () => {
    expect(shopHomeHref('https://exemple.com')).toBe('https://exemple.com/');
    expect(shopHomeHref('exemple.com/une/page')).toBe('https://exemple.com/');
    expect(shopHomeHref(undefined)).toBe('/');
    expect(shopHomeHref('')).toBe('/');
  });
});

describe('câblage du sous-domaine', () => {
  it('le middleware répond 404 neutre à /admin et /api/v1/admin hors du domaine d’admin, avant tout le reste', () => {
    const middleware = read('src/middleware.ts');
    expect(middleware).toContain("adminBlockedOnHost(request.headers.get('host'))");
    expect(middleware.indexOf('adminBlockedOnHost(request')).toBeLessThan(middleware.indexOf('hasSessionCookie'));
    expect(middleware).toContain('status: 404');
    expect(middleware).toContain("matcher: ['/admin/:path*', '/api/v1/admin/:path*']"); // la boutique n’est jamais traversée par le middleware
  });

  it('next.config : sur le domaine d’admin seulement, « / » mène à /admin et le reste part vers le site public ; sans ADMIN_HOST, aucune règle', async () => {
    const config = read('next.config.mjs');
    expect(config).toContain("type: 'host'");
    expect(config).toContain("destination: '/admin'");
    expect(config).toContain('if (!adminHost) return [];');
    for (const own of ["'admin'", "'api/v1/admin'", "'_next'"]) expect(config).toContain(own);
  });

  it('les e-mails du back-office et les liens « Voir la boutique » passent par les aides du domaine d’admin', () => {
    const notifications = read('src/server/services/notifications.service.ts');
    expect(notifications).toContain('adminOrigin(getServerEnv().NEXT_PUBLIC_SITE_URL)');
    expect(read('src/components/admin/AdminNav.tsx')).toContain('shopHomeHref(process.env.NEXT_PUBLIC_SITE_URL)');
    expect(read('src/app/admin/(protege)/AdminAccount.tsx')).toContain('shopHomeHref(process.env.NEXT_PUBLIC_SITE_URL)');
  });

  it('le cookie de session reste propre à un seul domaine (préfixe __Host-, pas d’attribut Domain)', () => {
    expect(read('src/lib/constants/auth.ts')).toContain("'__Host-admin_session'");
    expect(read('src/server/auth/session.ts')).not.toMatch(/domain\s*:/i);
  });
});
