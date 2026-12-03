import { limitFor } from '@/lib/monitoring/metrics';
import { isRecord, parseJsonBody, providerFetch, ProviderError, readNumber, safeMessage } from '@/server/services/monitoring/http';
import type { Collector, MetricReading } from '@/server/services/monitoring/types';

// Cloudinary : Admin API « usage » (GET /v1_1/{cloud}/usage, authentification Basic clé:secret). Sans paramètre de date, la réponse
// donne la consommation du mois en cours : `credits.usage` / `credits.limit`, `storage.usage` et `bandwidth.usage` en octets,
// `transformations.usage` en nombre. Limite de l'API d'administration : 500 requêtes par heure (largement au-dessus de notre usage).

export const collectCloudinary: Collector = async (context) => {
  const { CLOUDINARY_CLOUD_NAME: cloud, CLOUDINARY_API_KEY: apiKey, CLOUDINARY_API_SECRET: apiSecret } = context.env;
  const missing = [
    ['CLOUDINARY_CLOUD_NAME', cloud],
    ['CLOUDINARY_API_KEY', apiKey],
    ['CLOUDINARY_API_SECRET', apiSecret],
  ]
    .filter(([, value]) => !value)
    .map(([name]) => name);
  if (!cloud || !apiKey || !apiSecret) {
    return { service: 'CLOUDINARY', state: 'not_configured', readings: [], message: `Variables manquantes : ${missing.join(', ')} (Vercel > Environment Variables).` };
  }

  try {
    const authorization = `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString('base64')}`;
    const { text } = await providerFetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloud)}/usage`, { headers: { Authorization: authorization, Accept: 'application/json' } }, context);
    const body = parseJsonBody(text);
    if (!isRecord(body) || !isRecord(body.credits)) throw new ProviderError('Réponse du fournisseur illisible.');

    const credits = readNumber(body.credits.usage);
    if (credits === null) throw new ProviderError('Réponse du fournisseur illisible.');
    // La limite vient du compte lui-même ; la constante ne sert que si la réponse ne la contient pas.
    const apiLimit = readNumber(body.credits.limit);
    const readings: MetricReading[] = [{ metric: 'credits', used: credits, limit: apiLimit !== null && apiLimit > 0 ? apiLimit : limitFor('CLOUDINARY', 'credits'), unit: 'credits', source: 'API' }];

    const usageOf = (key: string): number | null => (isRecord(body[key]) ? readNumber((body[key] as Record<string, unknown>).usage) : null);
    const storage = usageOf('storage');
    const bandwidth = usageOf('bandwidth');
    const transformations = usageOf('transformations');
    if (storage !== null) readings.push({ metric: 'storage_bytes', used: storage, limit: null, unit: 'bytes', source: 'API' });
    if (bandwidth !== null) readings.push({ metric: 'bandwidth_bytes', used: bandwidth, limit: null, unit: 'bytes', source: 'API' });
    if (transformations !== null) readings.push({ metric: 'transformations', used: transformations, limit: null, unit: 'count', source: 'API' });
    return { service: 'CLOUDINARY', state: 'ok', readings, message: null };
  } catch (error) {
    return { service: 'CLOUDINARY', state: 'error', readings: [], message: `API Cloudinary : ${safeMessage(error)}` };
  }
};
