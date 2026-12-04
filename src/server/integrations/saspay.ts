import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  ONLINE_CURRENCY,
  SASPAY_DEFAULT_API_BASE,
  SASPAY_DEFAULT_FEE_MODE,
  SASPAY_FEE_MODES,
  SASPAY_REQUEST_TIMEOUT_MS,
  SASPAY_SIGNATURE_TOLERANCE_SECONDS,
  type SaspayFeeMode,
} from '@/lib/constants/saspay';
import { getServerEnv } from '@/lib/env';
import { logError } from '@/server/logger';

// Client SasPay (https://api.saspay.me/api/v1). Règles : la clé reste CÔTÉ SERVEUR (jamais renvoyée, jamais journalisée) ; montants en
// chaînes décimales ; rien n'est supposé hors de la spécification OpenAPI du prestataire ; un paiement ne se croit JAMAIS sur parole :
// il se vérifie (`verifyPayment`) avant d'être enregistré.

export interface SaspayConfig {
  apiKey: string;
  webhookSecret: string;
  /** Sans « / » final. */
  apiBase: string;
  feeMode: SaspayFeeMode;
}

/**
 * Configuration du paiement en ligne, ou null s'il est inactif : clé API ET secret du webhook requis (sans le secret on ne pourrait pas
 * authentifier les confirmations, donc on n'ouvre pas le paiement), et `SASPAY_ENABLED=0` le coupe. Une valeur inattendue désactive la
 * fonction sans empêcher le site de démarrer.
 */
export function getSaspayConfig(): SaspayConfig | null {
  const env = getServerEnv();
  if (env.SASPAY_ENABLED?.trim() === '0') return null;
  if (!env.SASPAY_API_KEY || !env.SASPAY_WEBHOOK_SECRET) return null;

  const base = (env.SASPAY_API_BASE ?? SASPAY_DEFAULT_API_BASE).trim().replace(/\/+$/, '');
  let url: URL;
  try {
    url = new URL(base);
  } catch {
    logError('saspay.config_invalid', { variable: 'SASPAY_API_BASE' });
    return null;
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) {
    logError('saspay.config_invalid', { variable: 'SASPAY_API_BASE', reason: 'https requis' });
    return null;
  }

  const requestedMode = env.SASPAY_FEE_MODE?.trim().toUpperCase();
  const feeMode = SASPAY_FEE_MODES.find((mode) => mode === requestedMode) ?? SASPAY_DEFAULT_FEE_MODE;
  return { apiKey: env.SASPAY_API_KEY, webhookSecret: env.SASPAY_WEBHOOK_SECRET, apiBase: base, feeMode };
}

export const isOnlinePaymentEnabled = (): boolean => getSaspayConfig() !== null;

// ---------------------------------------------------------------------------
// Signature des webhooks
// ---------------------------------------------------------------------------

export type SignatureCheck = { ok: true } | { ok: false; reason: 'missing' | 'stale' | 'bad_signature' };

/**
 * Vérifie un webhook, dans cet ordre : en-têtes présents, horodatage dans la fenêtre de tolérance (anti-rejeu), puis signature
 * HMAC SHA-256 recalculée sur le CORPS BRUT reçu (`<horodatage>.<corps>`) et comparée en temps constant. Jamais sur un corps re-sérialisé.
 */
export function verifyWebhookSignature(input: { rawBody: Buffer; signature: string | null; timestamp: string | null; secret: string; nowMs?: number }): SignatureCheck {
  const signature = input.signature?.trim().toLowerCase() ?? '';
  const timestamp = input.timestamp?.trim() ?? '';
  if (!signature || !/^\d{1,12}$/.test(timestamp)) return { ok: false, reason: 'missing' };

  const nowSeconds = (input.nowMs ?? Date.now()) / 1000;
  if (Math.abs(nowSeconds - Number(timestamp)) > SASPAY_SIGNATURE_TOLERANCE_SECONDS) return { ok: false, reason: 'stale' };

  const expected = createHmac('sha256', input.secret).update(Buffer.concat([Buffer.from(`${timestamp}.`), input.rawBody])).digest('hex');
  const given = Buffer.from(signature);
  const wanted = Buffer.from(expected);
  if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) return { ok: false, reason: 'bad_signature' };
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Appels à l'API
// ---------------------------------------------------------------------------

export class SaspayError extends Error {
  readonly status: number | null;
  readonly code: string | null;
  /** Réessayer a un sens : panne réseau, délai dépassé, 429, 5xx. */
  readonly retryable: boolean;

  constructor(message: string, options: { status?: number | null; code?: string | null; retryable?: boolean } = {}) {
    super(message);
    this.name = 'SaspayError';
    this.status = options.status ?? null;
    this.code = options.code ?? null;
    this.retryable = options.retryable ?? false;
  }
}

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Un appel. Le message d'erreur ne contient jamais la clé ni le corps envoyé : seulement le code HTTP et le code d'erreur du prestataire. */
async function call(config: SaspayConfig, method: 'GET' | 'POST', path: string, body?: Json): Promise<Json> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SASPAY_REQUEST_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(`${config.apiBase}${path}`, {
      method,
      headers: { Authorization: `Bearer ${config.apiKey}`, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: controller.signal,
      cache: 'no-store',
    });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === 'AbortError';
    throw new SaspayError(timedOut ? 'SasPay ne répond pas (délai dépassé).' : 'SasPay est injoignable.', { code: timedOut ? 'timeout' : 'network', retryable: true });
  } finally {
    clearTimeout(timer);
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (!response.ok) {
    const error = isRecord(payload) && isRecord(payload['error']) ? payload['error'] : null;
    const code = typeof error?.['code'] === 'string' ? error['code'] : null;
    throw new SaspayError(`SasPay a refusé la requête (HTTP ${response.status}${code ? `, ${code}` : ''}).`, {
      status: response.status,
      code,
      retryable: response.status === 429 || response.status >= 500,
    });
  }
  if (!isRecord(payload) || !isRecord(payload['data'])) throw new SaspayError('Réponse de SasPay illisible.', { status: response.status, code: 'bad_response' });
  return payload['data'];
}

export interface CheckoutSessionInput {
  /** Chaîne décimale (« 2000.00 »). */
  amount: string;
  description: string;
  customerEmail: string;
  customerName: string;
  customerPhone?: string | undefined;
  returnUrl?: string | undefined;
  metadata: Record<string, string>;
}

export interface CheckoutSession {
  id: string;
  checkoutUrl: string;
}

/** Ouvre une session de paiement hébergée (`POST /checkout-sessions/`). Le client est ensuite redirigé vers `checkoutUrl`. */
export async function createCheckoutSession(config: SaspayConfig, input: CheckoutSessionInput): Promise<CheckoutSession> {
  const data = await call(config, 'POST', '/checkout-sessions/', {
    amount: input.amount,
    currency: ONLINE_CURRENCY,
    description: input.description,
    customer_email: input.customerEmail,
    customer_name: input.customerName,
    ...(input.customerPhone ? { customer_phone: input.customerPhone } : {}),
    ...(input.returnUrl ? { return_url: input.returnUrl } : {}),
    metadata: input.metadata,
    fee_charge_mode: config.feeMode,
  });
  const id = typeof data['id'] === 'string' ? data['id'] : null;
  const url = typeof data['checkout_url'] === 'string' ? data['checkout_url'] : null;
  if (!id || !url) throw new SaspayError('SasPay n’a pas renvoyé de lien de paiement.', { code: 'bad_response' });
  // Seul un lien https est suivi : jamais de schéma exotique (javascript:, data:…) renvoyé au navigateur.
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new SaspayError('Lien de paiement invalide.', { code: 'bad_response' });
  }
  if (parsed.protocol !== 'https:') throw new SaspayError('Lien de paiement invalide.', { code: 'bad_response' });
  return { id, checkoutUrl: parsed.toString() };
}

export type ProviderPaymentStatus = 'PENDING' | 'SUCCESS' | 'FAILED' | 'UNKNOWN';

export interface VerifiedPayment {
  id: string;
  status: ProviderPaymentStatus;
  netAmount: unknown;
  /** Montant du paiement si l'API le renvoie. */
  amount: unknown;
  currency: string | null;
  /** Réponse complète (déjà validée comme objet) : sert à retrouver nos identifiants (`metadata`, libellé). */
  raw: Json;
}

/** Statut réel d'un paiement (`GET /payments/{id}/verify/`) : seul `SUCCESS` autorise l'enregistrement. */
export async function verifyPayment(config: SaspayConfig, paymentId: string): Promise<VerifiedPayment> {
  const data = await call(config, 'GET', `/payments/${encodeURIComponent(paymentId)}/verify/`);
  const status = typeof data['status'] === 'string' ? data['status'].toUpperCase() : '';
  return {
    id: typeof data['id'] === 'string' ? data['id'] : paymentId,
    status: status === 'PENDING' || status === 'SUCCESS' || status === 'FAILED' ? status : 'UNKNOWN',
    netAmount: data['net_amount'],
    amount: data['amount'],
    currency: typeof data['currency'] === 'string' ? data['currency'].toUpperCase() : null,
    raw: data,
  };
}
