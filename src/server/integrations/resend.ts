import { getServerEnv } from '@/lib/env';

// Client Resend minimal (API REST, sans SDK) : un seul endpoint, `POST /emails`. Vérifié sur la documentation :
// Authorization Bearer, en-tête Idempotency-Key (256 caractères au plus, valable 24 h), pièces jointes en base64, et un
// User-Agent OBLIGATOIRE (Resend répond 403 sans). Le transport est injectable : les tests ne touchent jamais le réseau.

const RESEND_ENDPOINT = 'https://api.resend.com/emails';
const USER_AGENT = 'boutique-ecommerce/0.7 (AKATech)';
const DEFAULT_TIMEOUT_MS = 10_000;
const MAX_ERROR_LENGTH = 420;

/** « contact@domaine.com » ou « Nom <contact@domaine.com> » : ce que Resend accepte comme expéditeur. */
const FROM_PATTERN = /^(?:[^<>@]+<[^<>@\s]+@[^<>@\s]+\.[^<>@\s]+>|[^<>@\s]+@[^<>@\s]+\.[^<>@\s]+)$/;

export interface EmailConfig {
  apiKey: string;
  from: string;
}

/** null tant que RESEND_API_KEY et un EMAIL_FROM valide ne sont pas fournis : les emails restent alors en attente. */
export function getEmailConfig(): EmailConfig | null {
  const env = getServerEnv();
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) return null;
  if (!FROM_PATTERN.test(env.EMAIL_FROM.trim())) return null;
  return { apiKey: env.RESEND_API_KEY, from: env.EMAIL_FROM.trim() };
}

export interface OutgoingEmail {
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  /** `content` : fichier encodé en base64 (jamais une URL `data:`). */
  attachments?: { filename: string; content: string }[];
  idempotencyKey: string;
}

export interface EmailTransport {
  send(email: OutgoingEmail, options?: { timeoutMs?: number }): Promise<{ id: string }>;
}

/**
 * Cause d'un échec d'envoi, SANS aucune donnée personnelle (ni adresse, ni message brut du prestataire) : sûre à écrire
 * dans les logs Vercel. Un « 403 » seul ne dit pas s'il s'agit du domaine, de la clé ou du mode test ; ceci le dit.
 */
export type EmailFailureReason =
  | 'domain_not_verified' // EMAIL_FROM utilise un domaine non vérifié chez Resend (gmail.com, yahoo… inclus)
  | 'testing_recipient_only' // expéditeur onboarding@resend.dev : n'envoie qu'à l'adresse du compte Resend
  | 'api_key_invalid' // RESEND_API_KEY inconnue, supprimée, tronquée ou absente
  | 'api_key_restricted' // clé limitée ou inactive
  | 'api_key_suspended' // clé suspendue par Resend
  | 'rate_limited' // limite de débit ou quota atteint
  | 'timeout'
  | 'network'
  | 'other';

export class EmailSendError extends Error {
  constructor(
    message: string,
    /** Réessayer a un sens (réseau, limite, panne de Resend, configuration à corriger). */
    readonly retryable: boolean,
    readonly status: number | null,
    readonly code: string | null,
    readonly reason: EmailFailureReason = 'other',
  ) {
    super(message);
    this.name = 'EmailSendError';
  }
}

/**
 * Range une réponse d'erreur de Resend dans une cause lisible. Codes et messages d'après la page « Errors » de Resend :
 * 403 `validation_error` (« You can only send testing emails to your own email address… » ou « The x.com domain is not
 * verified… »), 401/403 `restricted_api_key`, 403 `suspended_api_key`, 401 `validation_error` (« API key is invalid »).
 * Le test du mode « test » passe avant celui du domaine : son message parle aussi de vérifier un domaine.
 */
export function classifyFailure(status: number | null, code: string | null, detail: string): EmailFailureReason {
  if (status === null) return code === 'timeout' ? 'timeout' : code === 'network' ? 'network' : 'other';
  if (code === 'suspended_api_key') return 'api_key_suspended';
  if (code === 'restricted_api_key') return 'api_key_restricted';
  if (code === 'missing_api_key' || code === 'invalid_api_key' || /api key is invalid|missing api key/i.test(detail)) return 'api_key_invalid';
  if (status === 403 || status === 422) {
    if (/testing emails/i.test(detail)) return 'testing_recipient_only';
    if (/not verified|verify (?:a|your|the) domain/i.test(detail)) return 'domain_not_verified';
  }
  if (status === 429) return 'rate_limited';
  return 'other';
}

/**
 * 408, 409, 425, 429 et 5xx : passagers. 401 et 403 (clé ou domaine non vérifié) : une erreur de configuration qui se
 * corrige, donc on réessaie. Le reste (422 : adresse ou contenu refusés) ne changera pas en réessayant.
 */
export const isRetryableStatus = (status: number): boolean => [401, 403, 408, 409, 425, 429].includes(status) || status >= 500;

/** Retire toute clé d'API qui aurait traîné dans un message, et borne la longueur (ce texte est stocké et affiché). */
export function scrubError(message: string): string {
  return message.replace(/\bre_[A-Za-z0-9_]+/g, '[clé masquée]').replace(/\s+/g, ' ').trim().slice(0, MAX_ERROR_LENGTH);
}

/**
 * Resend refuse tout expéditeur dont le domaine n'est pas vérifié chez lui : une adresse gmail.com, yahoo.fr… ne passera jamais.
 * C'est la cause n°1 de « les e-mails ne partent pas » : on l'écrit en clair dans l'erreur affichée dans l'admin.
 */
export function senderHint(status: number, detail: string): string {
  if (status !== 403 && status !== 422) return '';
  if (!/domain|verif|from|sender/i.test(detail)) return '';
  return ' → Cause probable : l’adresse d’expédition (EMAIL_FROM) doit utiliser un domaine vérifié dans Resend (gmail.com, yahoo… sont impossibles). Pour tester sans domaine : EMAIL_FROM=onboarding@resend.dev, qui n’envoie qu’à l’e-mail du compte Resend.';
}

export function createResendTransport(apiKey: string, fetchImpl: typeof fetch = fetch): EmailTransport {
  return {
    async send(email, options = {}) {
      const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
      const payload = {
        from: email.from,
        to: [email.to],
        subject: email.subject,
        html: email.html,
        text: email.text,
        ...(email.replyTo ? { reply_to: email.replyTo } : {}),
        ...(email.attachments && email.attachments.length > 0 ? { attachments: email.attachments } : {}),
      };

      let response: Response;
      try {
        response = await fetchImpl(RESEND_ENDPOINT, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
            'User-Agent': USER_AGENT,
            'Idempotency-Key': email.idempotencyKey,
          },
          body: JSON.stringify(payload),
          signal: typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(timeoutMs) : null,
        });
      } catch (error) {
        const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
        const code = timedOut ? 'timeout' : 'network';
        throw new EmailSendError(timedOut ? 'Resend n’a pas répondu à temps.' : 'Resend est injoignable.', true, null, code, classifyFailure(null, code, ''));
      }

      if (response.ok) {
        const body = (await response.json().catch(() => null)) as { id?: unknown } | null;
        if (!body || typeof body.id !== 'string') throw new EmailSendError('Réponse de Resend illisible.', true, response.status, 'bad_response');
        return { id: body.id };
      }

      const error = (await response.json().catch(() => null)) as { name?: unknown; message?: unknown } | null;
      const code = typeof error?.name === 'string' ? error.name : null;
      const detail = typeof error?.message === 'string' ? error.message : `HTTP ${response.status}`;
      throw new EmailSendError(
        scrubError(`Resend ${response.status}${code ? ` (${code})` : ''} : ${detail}${senderHint(response.status, detail)}`),
        isRetryableStatus(response.status),
        response.status,
        code,
        classifyFailure(response.status, code, detail),
      );
    },
  };
}
