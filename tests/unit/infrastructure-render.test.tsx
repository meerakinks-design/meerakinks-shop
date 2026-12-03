import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LevelBadge, UsageBar } from '@/components/admin/infrastructure/UsageBar';
import { ServiceCard } from '@/components/admin/infrastructure/ServiceCard';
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

  it('la barre est un « meter » lisible par les lecteurs d’écran', () => {
    const html = card();
    expect(html).toContain('role="meter"');
    expect(html).toContain('aria-valuenow="82"');
    expect(html).toContain('aria-valuetext="82 % de la limite"');
    expect(html).toContain('width:82%');
  });

  it('99,9 % s’affiche 99 % et reste Critique : « 100 % » n’apparaît jamais avant la limite', () => {
    const html = card({ metrics: [metric({ used: 99.9, percent: 99.9, level: 'CRITICAL' })] });
    expect(html).toContain('· 99 %');
    expect(html).toContain('Critique');
    expect(html).not.toContain('100 %');
  });

  it('au-delà de la limite : barre bornée à 100 % et niveau « Limite atteinte »', () => {
    const html = card({ metrics: [metric({ used: 180, percent: 180, level: 'LIMIT' })] });
    expect(html).toContain('width:100%');
    expect(html).toContain('aria-valuenow="100"');
    expect(html).toContain('Limite atteinte');
  });

  it('une mesure ancienne est signalée et n’est plus qualifiée (ni barre, ni niveau)', () => {
    const html = card({ metrics: [metric({ stale: true, level: null })] });
    expect(html).toContain('Mesure ancienne');
    expect(html).not.toContain('role="meter"');
    expect(html).not.toContain('badge-warn');
  });

  it('une mesure sans limite n’a ni barre ni niveau', () => {
    const html = card({ metrics: [metric({ metric: 'emails_failed_month', limit: null, percent: null, level: null, used: 3 })] });
    expect(html).not.toContain('role="meter"');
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

describe('UsageBar et LevelBadge', () => {
  it('chaque niveau a son libellé écrit : la couleur ne porte jamais seule l’information', () => {
    const labels = (['NORMAL', 'ATTENTION', 'WARNING', 'CRITICAL', 'LIMIT'] as const).map((level) => renderToStaticMarkup(<LevelBadge level={level} />));
    expect(labels[0]).toContain('Normal');
    expect(labels[2]).toContain('Avertissement');
    expect(labels[3]).toContain('badge-danger');
    expect(labels[4]).toContain('badge-limit');
  });
  it('porte le niveau sur la barre pour la couleur et le libellé pour les lecteurs d’écran', () => {
    const html = renderToStaticMarkup(<UsageBar percent={90} level="WARNING" label="Taille de la base : 900 Mo sur 1 Go" />);
    expect(html).toContain('data-level="WARNING"');
    expect(html).toContain('aria-label="Taille de la base : 900 Mo sur 1 Go"');
  });
});
