import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LevelBadge } from '@/components/admin/infrastructure/UsageBar';
import { ServiceCard } from '@/components/admin/infrastructure/ServiceCard';
import { gaugeEntries, UsageOverview } from '@/components/admin/infrastructure/UsageOverview';
import type { MetricView, ServiceView } from '@/server/services/monitoring.service';

// Rendu serveur RÉEL de la carte d'un service et de la barre de consommation, sans base ni navigateur.
const TAKEN_AT = new Date('2026-12-01T06:00:00Z');

const metric = (overrides: Partial<MetricView> = {}): MetricView => ({
  metric: 'emails_day',
  label: 'E-mails envoyés aujourd’hui',
  hint: null,
  unit: 'count',
  used: 82,
  limit: 100,
  percent: 82,
  level: 'ATTENTION',
  source: 'LOCAL_COUNT',
  takenAt: TAKEN_AT,
  stale: false,
  ...overrides,
});

const overview = (services: ServiceView[]) => renderToStaticMarkup(<UsageOverview services={services} />);
const service = (overrides: Partial<ServiceView> = {}): ServiceView => ({ service: 'RESEND', state: 'ok', message: null, metrics: [metric()], ...overrides });

const card = (overrides: Partial<ServiceView> = {}, children?: React.ReactNode) =>
  renderToStaticMarkup(<ServiceCard service={{ service: 'RESEND', state: 'ok', message: null, metrics: [metric()], ...overrides }}>{children}</ServiceCard>);

describe('ServiceCard', () => {
  it('affiche la valeur, la limite, le pourcentage, le niveau en toutes lettres, la source et la date', () => {
    const html = card();
    expect(html).toContain('Resend (e-mails)');
    expect(html).toContain('E-mails envoyés aujourd’hui');
    expect(html).toContain('82');
    expect(html).toContain('sur 100 · 82 %');
    expect(html).toContain('Attention');
    expect(html).toContain('Comptage');
    expect(html).toContain('title="Compté dans notre base de données"');
    expect(html).toContain('À jour');
  });

  it('la carte ne répète pas l’anneau : il est dans « Consommation actuelle »', () => {
    const html = card();
    expect(html).not.toContain('role="meter"');
    expect(html).not.toContain('donut');
  });

  it('99,9 % s’affiche 99 % et reste Critique : « 100 % » n’apparaît jamais avant la limite', () => {
    const html = card({ metrics: [metric({ used: 99.9, percent: 99.9, level: 'CRITICAL' })] });
    expect(html).toContain('· 99 %');
    expect(html).toContain('Critique');
    expect(html).not.toContain('100 %');
  });

  it('au-delà de la limite : le niveau « Limite atteinte » est écrit', () => {
    const html = card({ metrics: [metric({ used: 180, percent: 180, level: 'LIMIT' })] });
    expect(html).toContain('· 180 %');
    expect(html).toContain('Limite atteinte');
  });

  it('une mesure ancienne est signalée et n’est plus qualifiée (pas de niveau)', () => {
    const html = card({ metrics: [metric({ stale: true, level: null })] });
    expect(html).toContain('Mesure ancienne');
    expect(html).not.toContain('badge-warn');
  });

  it('une mesure sans limite n’a ni pourcentage ni niveau', () => {
    const html = card({ metrics: [metric({ metric: 'emails_failed_month', limit: null, percent: null, level: null, used: 3 })] });
    expect(html).not.toContain(' sur ');
  });

  it('une mesure qui n’existe pas encore est dite « pas encore de mesure »', () => {
    const html = card({ metrics: [{ metric: 'cdn_requests', label: 'Requêtes CDN', unit: 'count', missing: true, limit: 1_000_000 }] });
    expect(html).toContain('Requêtes CDN');
    expect(html).toContain('Pas encore de mesure');
  });

  it('états explicites : non configuré, erreur du fournisseur avec sa raison, pas encore mesuré', () => {
    expect(card({ service: 'CLOUDINARY', state: 'not_configured', message: 'Variables manquantes : CLOUDINARY_API_KEY', metrics: [] })).toContain('Non configuré');
    expect(card({ service: 'CLOUDINARY', state: 'not_configured', message: 'Variables manquantes : CLOUDINARY_API_KEY', metrics: [] })).toContain('Variables manquantes : CLOUDINARY_API_KEY');
    const error = card({ state: 'error', message: 'API Vercel : Clé refusée ou droits insuffisants (HTTP 403).', metrics: [] });
    expect(error).toContain('Erreur du fournisseur');
    expect(error).toContain('Clé refusée');
    expect(card({ state: 'unknown', metrics: [] })).toContain('Pas encore mesuré');
  });

  it('sans aucune mesure, invite à actualiser', () => {
    expect(card({ metrics: [] })).toContain('Actualiser');
  });

  it('le lien vers le tableau de bord du fournisseur s’ouvre dans un nouvel onglet, en le disant', () => {
    const html = card();
    expect(html).toContain('href="https://resend.com/overview"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('nouvel onglet');
  });

  it('affiche le contenu supplémentaire d’une carte (saisie Vercel)', () => {
    expect(card({}, <p>Contenu en plus</p>)).toContain('Contenu en plus');
  });

  it('la précision d’une mesure s’affiche sous sa valeur', () => {
    expect(card({ metrics: [metric({ hint: 'Jour UTC.' })] })).toContain('Jour UTC.');
  });
});

describe('LevelBadge', () => {
  it('chaque niveau a son libellé écrit : la couleur ne porte jamais seule l’information', () => {
    const labels = (['NORMAL', 'ATTENTION', 'WARNING', 'CRITICAL', 'LIMIT'] as const).map((level) => renderToStaticMarkup(<LevelBadge level={level} />));
    expect(labels[0]).toContain('Normal');
    expect(labels[2]).toContain('Avertissement');
    expect(labels[3]).toContain('badge-danger');
    expect(labels[4]).toContain('badge-limit');
  });
});

const cloudinary = (overrides: Partial<MetricView>[] = []): ServiceView =>
  service({
    service: 'CLOUDINARY',
    metrics: [
      metric({ metric: 'credits', label: 'Crédits utilisés', unit: 'credits', used: 4.2, limit: 25, percent: 16.8, level: 'NORMAL', ...overrides[0] }),
      metric({ metric: 'storage_bytes', label: 'Stockage', unit: 'bytes', used: 2.4e9, limit: null, percent: null, level: null, ...overrides[1] }),
      metric({ metric: 'bandwidth_bytes', label: 'Bande passante', unit: 'bytes', used: 1.2e9, limit: null, percent: null, level: null, ...overrides[2] }),
      metric({ metric: 'transformations', label: 'Transformations', unit: 'count', used: 600, limit: null, percent: null, level: null, ...overrides[3] }),
    ],
  });

describe('UsageOverview (anneaux de consommation)', () => {
  it('un anneau par mesure qui a une limite, déjà tracé dans le HTML du serveur (Recharts le remplace dans le navigateur)', () => {
    const html = overview([service(), cloudinary()]);
    expect(html).toContain('Consommation actuelle');
    expect(html).toContain('class="donut-static"');
    expect(html).toContain('stroke-dasharray="');
    expect(html).not.toContain('recharts');
    // 1 mesure avec limite chez Resend + les crédits Cloudinary (les 3 mesures sans limite n'ont pas d'anneau)
    expect(html.match(/class="gauge-tile"/g)).toHaveLength(2);
  });

  it('chaque anneau est un « meter » lisible : valeur, texte et nom', () => {
    const html = overview([service()]);
    expect(html).toContain('role="meter"');
    expect(html).toContain('aria-valuenow="82"');
    expect(html).toContain('aria-valuetext="82 % de la limite"');
    expect(html).toContain('aria-label="E-mails envoyés aujourd’hui : 82 sur 100');
    expect(html).toContain('<strong>82 %</strong>');
  });

  it('le niveau est écrit en toutes lettres, avec la valeur et la limite', () => {
    const html = overview([service()]);
    expect(html).toContain('data-level="ATTENTION"');
    expect(html).toContain('Attention');
    expect(html).toContain('<strong>82</strong>');
    expect(html).toContain(' sur 100');
  });

  it('99,9 % s’affiche 99 % au centre : « 100 % » n’apparaît jamais avant la limite', () => {
    const html = overview([service({ metrics: [metric({ used: 99.9, percent: 99.9, level: 'CRITICAL' })] })]);
    expect(html).toContain('<strong>99 %</strong>');
    expect(html).toContain('aria-valuenow="99"');
    expect(html).not.toContain('<strong>100 %</strong>');
    expect(html).not.toContain('100 % de la limite');
  });

  it('au-delà de la limite : l’anneau est plein, le pourcentage réel reste écrit', () => {
    const html = overview([service({ metrics: [metric({ used: 180, percent: 180, level: 'LIMIT' })] })]);
    expect(html).toContain('<strong>180 %</strong>');
    expect(html).toContain('aria-valuenow="100"');
    expect(html).toContain('Limite atteinte');
  });

  it('une mesure ancienne reste visible mais n’est plus qualifiée', () => {
    const html = overview([service({ metrics: [metric({ stale: true, level: null })] })]);
    expect(html).toContain('data-state="stale"');
    expect(html).toContain('Mesure ancienne');
    expect(html).not.toContain('badge-warn');
  });

  it('une mesure qui n’existe pas encore a un anneau vide et le dit', () => {
    const html = overview([service({ metrics: [{ metric: 'cdn_requests', label: 'Requêtes CDN', unit: 'count', missing: true, limit: 1_000_000 }] })]);
    expect(html).toContain('data-state="missing"');
    expect(html).toContain('Pas encore de mesure');
    expect(html).toContain('role="img"');
    expect(html).not.toContain('role="meter"');
    expect(html).toContain('<strong>—</strong>');
  });

  it('la légende des seuils donne les niveaux et leurs pourcentages', () => {
    const html = overview([service()]);
    expect(html).toContain('aria-label="Seuils"');
    expect(html).toContain('sous 70 %');
    expect(html).toContain('dès 85 %');
    expect(html).toContain('Limite atteinte');
  });

  it('sans aucune mesure avec limite, rien n’est affiché', () => {
    expect(overview([service({ metrics: [] })])).toBe('');
    expect(gaugeEntries([service({ metrics: [metric({ limit: null, percent: null, level: null })] })])).toHaveLength(0);
  });
});

describe('Répartitions en anneau dans les cartes', () => {
  it('Cloudinary : ce qui consomme les crédits, avec la légende chiffrée', () => {
    const html = card(cloudinary());
    expect(html).toContain('Ce qui consomme les crédits');
    expect(html).toContain('class="donut-static"');
    expect(html).toContain('Stockage');
    expect(html).toContain('Bande passante');
    expect(html).toContain('Transformations');
    expect(html).toContain('≈ 2,4 crédits');
    expect(html).not.toContain('tabindex="0"');
    expect(html).toContain('Estimation');
  });

  it('Cloudinary : pas de répartition si une des trois mesures est ancienne ou manque', () => {
    expect(cloudinary([{}, { stale: true }])).toBeTruthy();
    expect(card(cloudinary([{}, { stale: true }]))).not.toContain('Ce qui consomme les crédits');
    const sans = cloudinary();
    expect(card({ ...sans, metrics: sans.metrics.filter((entry) => entry.metric !== 'transformations') })).not.toContain('Ce qui consomme les crédits');
  });

  it('Resend : fiabilité des envois du mois', () => {
    const resend = service({
      metrics: [
        metric({ metric: 'emails_month', label: 'E-mails envoyés ce mois-ci', used: 197, limit: 3000, percent: 6.5, level: 'NORMAL' }),
        metric({ metric: 'emails_failed_month', label: 'E-mails abandonnés ce mois-ci', used: 3, limit: null, percent: null, level: null }),
      ],
    });
    const html = card(resend);
    expect(html).toContain('Fiabilité des envois ce mois-ci');
    expect(html).toContain('98 %');
    expect(html).toContain('réussite');
    expect(html).toContain('Envoyés');
    expect(html).toContain('Abandonnés');
    expect(html).toContain('3 e-mails');
  });

  it('Resend : aucun e-mail du mois, aucune répartition', () => {
    const resend = service({
      metrics: [
        metric({ metric: 'emails_month', used: 0, limit: 3000, percent: 0, level: 'NORMAL' }),
        metric({ metric: 'emails_failed_month', used: 0, limit: null, percent: null, level: null }),
      ],
    });
    expect(card(resend)).not.toContain('Fiabilité des envois');
  });

  it('Neon n’a pas de répartition', () => {
    expect(card({ service: 'NEON', metrics: [metric({ metric: 'storage_bytes', unit: 'bytes', used: 4e8, limit: 5e8, percent: 80, level: 'ATTENTION' })] })).not.toContain('donut');
  });
});
