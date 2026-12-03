import { limitFor } from '@/lib/monitoring/metrics';
import { roundTo } from '@/lib/monitoring/format';
import { isRecord, parseJsonBody, providerFetch, ProviderError, readNumber, safeMessage } from '@/server/services/monitoring/http';
import type { Collector, MetricReading } from '@/server/services/monitoring/types';

// Neon. La taille de la base vient de la base elle-même (aucune clé nécessaire). Les heures de calcul et le transfert viennent de
// l'API Neon « Get project details » (GET /api/v2/projects/{id}) : champs `compute_time_seconds` et `data_transfer_bytes` du projet,
// cumulés sur la période de facturation en cours. Sans NEON_API_KEY et NEON_PROJECT_ID, seule la taille est affichée.

const API_BASE = 'https://console.neon.tech/api/v2/projects';

export const collectNeon: Collector = async (context) => {
  const readings: MetricReading[] = [];
  const notes: string[] = [];
  let degraded = false;

  try {
    const size = await context.db.databaseSizeBytes();
    readings.push({ metric: 'storage_bytes', used: size, limit: limitFor('NEON', 'storage_bytes'), unit: 'bytes', source: 'DATABASE' });
  } catch {
    degraded = true;
    notes.push('La taille de la base n’a pas pu être lue.');
  }

  const { NEON_API_KEY: apiKey, NEON_PROJECT_ID: projectId } = context.env;
  if (apiKey && projectId) {
    try {
      const { text } = await providerFetch(`${API_BASE}/${encodeURIComponent(projectId)}`, { headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' } }, context);
      const body = parseJsonBody(text);
      const project = isRecord(body) && isRecord(body.project) ? body.project : null;
      if (!project) throw new ProviderError('Réponse du fournisseur illisible.');

      const computeSeconds = readNumber(project.compute_time_seconds);
      const transferBytes = readNumber(project.data_transfer_bytes);
      if (computeSeconds !== null) readings.push({ metric: 'compute_cu_hours', used: roundTo(computeSeconds / 3600, 2), limit: limitFor('NEON', 'compute_cu_hours'), unit: 'hours', source: 'API' });
      if (transferBytes !== null) readings.push({ metric: 'transfer_bytes', used: transferBytes, limit: limitFor('NEON', 'transfer_bytes'), unit: 'bytes', source: 'API' });
      if (computeSeconds === null || transferBytes === null) {
        degraded = true;
        notes.push('L’API Neon n’a pas renvoyé toutes les mesures attendues.');
      }
    } catch (error) {
      degraded = true;
      notes.push(`API Neon : ${safeMessage(error)}`);
    }
  } else {
    notes.push('Heures de calcul et transfert : ajoute NEON_API_KEY et NEON_PROJECT_ID (Vercel > Environment Variables) pour les suivre.');
  }

  return { service: 'NEON', state: readings.length === 0 ? 'error' : degraded ? 'partial' : 'ok', readings, message: notes.length > 0 ? notes.join(' ') : null };
};
