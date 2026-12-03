import type { MetricReading, Collector } from '@/server/services/monitoring/types';
import { isRecord, ProviderError, providerFetch, readNumber, safeMessage } from '@/server/services/monitoring/http';
import { limitFor } from '@/lib/monitoring/metrics';
import { startOfUtcMonth } from '@/server/services/monitoring/resend';

// Vercel : API de facturation « List FOCUS billing charges » (GET /v1/billing/charges?from&to[&teamId]), réponse en JSONL (une
// ligne JSON par poste de consommation, format FOCUS 1.3 : ChargeCategory, ConsumedQuantity, ConsumedUnit, ChargeDescription,
// ServiceName, SkuId…). Elle exige un jeton (VERCEL_TOKEN) et n'est pas forcément ouverte à l'offre Hobby : en cas de refus, la
// page propose la SAISIE MANUELLE (les chiffres du tableau de bord Vercel, datés).
//
// Le rapprochement entre une ligne FOCUS et une de nos métriques se fait sur le texte de la ligne (description, service, SKU), de
// façon tolérante : une ligne non reconnue est ignorée, jamais devinée. Quotas par ÉQUIPE (compte), pas par projet : c'est pourquoi
// il n'y a pas de filtre par projet.

const ENDPOINT = 'https://api.vercel.com/v1/billing/charges';

type VercelMetric = 'fast_data_transfer_bytes' | 'cdn_requests' | 'function_invocations';

const MATCHERS: { metric: VercelMetric; unit: 'bytes' | 'count'; pattern: RegExp }[] = [
  { metric: 'fast_data_transfer_bytes', unit: 'bytes', pattern: /fast data transfer/i },
  { metric: 'cdn_requests', unit: 'count', pattern: /(?:cdn|edge) requests?/i },
  { metric: 'function_invocations', unit: 'count', pattern: /function invocations?/i },
];

/** Facteur pour convertir une quantité FOCUS en octets ; null si l'unité est inconnue (la ligne est alors ignorée). */
function bytesFactor(unit: string): number | null {
  const u = unit.trim().toLowerCase();
  if (u === 'b' || u === 'byte' || u === 'bytes') return 1;
  if (u === 'kb') return 1e3;
  if (u === 'mb') return 1e6;
  if (u === 'gb') return 1e9;
  if (u === 'tb') return 1e12;
  if (u === 'kib') return 1024;
  if (u === 'mib') return 1024 ** 2;
  if (u === 'gib') return 1024 ** 3;
  if (u === 'tib') return 1024 ** 4;
  return null;
}

/** Facteur pour convertir une quantité de requêtes ou d'appels ; « 1M » ou « million » = × 1 000 000, « 1K » = × 1 000. */
function countFactor(unit: string): number | null {
  const u = unit.trim().toLowerCase();
  if (u === '' || /^(?:requests?|invocations?|count|units?|calls?)$/.test(u)) return 1;
  if (/^1m\b|million/.test(u)) return 1e6;
  if (/^1k\b|thousand/.test(u)) return 1e3;
  return null;
}

/** Additionne les lignes « Usage » reconnues. Exporté pour les tests. */
export function parseVercelCharges(jsonl: string): MetricReading[] {
  const totals = new Map<VercelMetric, number>();
  for (const line of jsonl.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let row: unknown;
    try {
      row = JSON.parse(trimmed);
    } catch {
      continue;
    }
    if (!isRecord(row) || row.ChargeCategory !== 'Usage') continue;
    const quantity = readNumber(row.ConsumedQuantity);
    if (quantity === null || quantity < 0) continue;
    const unit = typeof row.ConsumedUnit === 'string' ? row.ConsumedUnit : '';
    const text = [row.ChargeDescription, row.ServiceName, row.SkuId, row.SkuName].filter((part): part is string => typeof part === 'string').join(' ');
    const matcher = MATCHERS.find((candidate) => candidate.pattern.test(text));
    if (!matcher) continue;
    const factor = matcher.unit === 'bytes' ? bytesFactor(unit) : countFactor(unit);
    if (factor === null) continue;
    totals.set(matcher.metric, (totals.get(matcher.metric) ?? 0) + quantity * factor);
  }
  return MATCHERS.filter((matcher) => totals.has(matcher.metric)).map((matcher) => ({
    metric: matcher.metric,
    used: Math.round(totals.get(matcher.metric) ?? 0),
    limit: limitFor('VERCEL', matcher.metric),
    unit: matcher.unit,
    source: 'API' as const,
  }));
}

export const collectVercel: Collector = async (context) => {
  const { VERCEL_TOKEN: token, VERCEL_TEAM_ID: teamId } = context.env;
  if (!token) {
    return { service: 'VERCEL', state: 'not_configured', readings: [], message: 'Pas de VERCEL_TOKEN : saisis à la main les chiffres du tableau de bord Vercel (formulaire ci-dessous).' };
  }
  try {
    const params = new URLSearchParams({ from: startOfUtcMonth(context.now).toISOString(), to: context.now.toISOString() });
    if (teamId) params.set('teamId', teamId);
    const { text } = await providerFetch(`${ENDPOINT}?${params.toString()}`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/jsonl' } }, context);
    const readings = parseVercelCharges(text);
    if (readings.length === 0) {
      return { service: 'VERCEL', state: 'partial', readings, message: 'L’API Vercel a répondu, mais sans ligne de consommation reconnue : saisis les chiffres à la main.' };
    }
    if (readings.length < MATCHERS.length) {
      return { service: 'VERCEL', state: 'partial', readings, message: 'Certaines mesures manquent dans la réponse de Vercel : complète-les à la main si besoin.' };
    }
    return { service: 'VERCEL', state: 'ok', readings, message: null };
  } catch (error) {
    if (error instanceof ProviderError && error.status === 404) {
      // 404 = identifiant d'équipe inconnu, ou API de facturation fermée à ce compte (cas possible en Hobby) : on dit lequel vérifier.
      const hint = teamId
        ? 'VERCEL_TEAM_ID est inconnu de Vercel : il faut l’identifiant de l’équipe (team_…, Settings > General), pas celui du projet. Vérifie-le ou retire-le.'
        : 'Pas de VERCEL_TEAM_ID : renseigne-le (team_…, Settings > General). Si le 404 persiste, l’API de facturation n’est pas ouverte à ce compte.';
      return { service: 'VERCEL', state: 'error', readings: [], message: `API Vercel : introuvable (HTTP 404). ${hint} La saisie manuelle reste possible.` };
    }
    return { service: 'VERCEL', state: 'error', readings: [], message: `API Vercel : ${safeMessage(error)} La saisie manuelle reste possible.` };
  }
};
