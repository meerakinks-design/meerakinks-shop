import { formatFcfa } from '@/lib/money';

// Devises d'AFFICHAGE des prix (cahier §3.1 bis). Le FCFA reste la seule devise de la boutique : les prix en base, les commandes, les
// acomptes, les paiements, les reçus, les e-mails et le message WhatsApp restent en FCFA. Une autre devise ne sert qu'à montrer
// un repère au visiteur qui vient d'ailleurs ; ce module est PUR (aucun accès au réseau ni au navigateur), le serveur et le
// navigateur l'utilisent tous les deux.

/** Le FCFA (XOF d'Afrique de l'Ouest et XAF d'Afrique centrale valent la même chose, 1 pour 1) : devise par défaut et de paiement. */
export const BASE_CURRENCY = 'XOF';
/** Parité FIXE de l'euro (accord de coopération monétaire) : 1 € = 655,957 FCFA. Aucun taux à aller chercher. */
export const EUR_FCFA_PEG = 655.957;

export const CURRENCY_CODES = ['XOF', 'EUR', 'USD', 'CAD', 'MAD', 'GBP', 'CHF', 'TND', 'DZD', 'NGN', 'GHS', 'CDF', 'GNF', 'LRD'] as const;
export type CurrencyCode = (typeof CURRENCY_CODES)[number];

export interface CurrencyInfo {
  /** Nom dans le sélecteur du menu. */
  name: string;
  /** « euros (€) » : pour la phrase de la proposition. */
  plural: string;
  /** Décimales affichées (les grosses monnaies n'en ont pas). */
  decimals: number;
  /** true : parité fixe, le montant converti est exact. false : taux du marché, le montant est un repère (« ≈ »). */
  fixed: boolean;
}

export const CURRENCIES: Record<CurrencyCode, CurrencyInfo> = {
  XOF: { name: 'FCFA', plural: 'FCFA', decimals: 0, fixed: true },
  EUR: { name: 'Euro (€)', plural: 'euros (€)', decimals: 2, fixed: true },
  USD: { name: 'Dollar américain ($)', plural: 'dollars américains ($)', decimals: 2, fixed: false },
  CAD: { name: 'Dollar canadien (CA$)', plural: 'dollars canadiens (CA$)', decimals: 2, fixed: false },
  MAD: { name: 'Dirham marocain (MAD)', plural: 'dirhams marocains (MAD)', decimals: 2, fixed: false },
  GBP: { name: 'Livre sterling (£)', plural: 'livres sterling (£)', decimals: 2, fixed: false },
  CHF: { name: 'Franc suisse (CHF)', plural: 'francs suisses (CHF)', decimals: 2, fixed: false },
  TND: { name: 'Dinar tunisien (TND)', plural: 'dinars tunisiens (TND)', decimals: 2, fixed: false },
  DZD: { name: 'Dinar algérien (DZD)', plural: 'dinars algériens (DZD)', decimals: 0, fixed: false },
  NGN: { name: 'Naira nigérian (₦)', plural: 'nairas nigérians (₦)', decimals: 0, fixed: false },
  GHS: { name: 'Cédi ghanéen (GH₵)', plural: 'cédis ghanéens (GH₵)', decimals: 2, fixed: false },
  CDF: { name: 'Franc congolais (CDF)', plural: 'francs congolais (CDF)', decimals: 0, fixed: false },
  GNF: { name: 'Franc guinéen (GNF)', plural: 'francs guinéens (GNF)', decimals: 0, fixed: false },
  LRD: { name: 'Dollar libérien (LRD)', plural: 'dollars libériens (LRD)', decimals: 0, fixed: false },
};

export function isCurrencyCode(value: unknown): value is CurrencyCode {
  return typeof value === 'string' && (CURRENCY_CODES as readonly string[]).includes(value);
}

// ---------------------------------------------------------------------------
// Pays → devise
// ---------------------------------------------------------------------------

/**
 * Les pays connus : ceux où la boutique expédie (cahier P-58 / annexe D C3 : Burkina Faso, Mali, Niger, Togo, Bénin, Cameroun,
 * RD Congo, Congo, Gabon, Ghana, Nigeria, France, Canada) et ceux de la liste du formulaire de contact (src/lib/shop/phone.ts).
 * Chaque ligne : code ISO du pays, « depuis … » pour la phrase, devise du pays. Les pays d'Afrique centrale (XAF) sont rangés
 * sous le FCFA : c'est la même valeur, et le visiteur y voit déjà ses prix dans « sa » monnaie. Un pays absent de la table ne
 * reçoit aucune proposition : il garde le FCFA.
 */
const COUNTRIES: ReadonlyArray<readonly [iso: string, from: string, currency: CurrencyCode]> = [
  ['CI', 'la Côte d’Ivoire', 'XOF'],
  ['BF', 'le Burkina Faso', 'XOF'],
  ['ML', 'le Mali', 'XOF'],
  ['SN', 'le Sénégal', 'XOF'],
  ['NE', 'le Niger', 'XOF'],
  ['TG', 'le Togo', 'XOF'],
  ['BJ', 'le Bénin', 'XOF'],
  ['CM', 'le Cameroun', 'XOF'],
  ['GA', 'le Gabon', 'XOF'],
  ['CG', 'le Congo', 'XOF'],
  ['GN', 'la Guinée', 'GNF'],
  ['GH', 'le Ghana', 'GHS'],
  ['NG', 'le Nigeria', 'NGN'],
  ['LR', 'le Liberia', 'LRD'],
  ['CD', 'la RD Congo', 'CDF'],
  ['MA', 'le Maroc', 'MAD'],
  ['TN', 'la Tunisie', 'TND'],
  ['DZ', 'l’Algérie', 'DZD'],
  ['FR', 'la France', 'EUR'],
  ['BE', 'la Belgique', 'EUR'],
  ['DE', 'l’Allemagne', 'EUR'],
  ['IT', 'l’Italie', 'EUR'],
  ['ES', 'l’Espagne', 'EUR'],
  ['CH', 'la Suisse', 'CHF'],
  ['GB', 'le Royaume-Uni', 'GBP'],
  ['CA', 'le Canada', 'CAD'],
  ['US', 'les États-Unis', 'USD'],
];

export const KNOWN_COUNTRIES: readonly string[] = COUNTRIES.map(([iso]) => iso);

export function countryCurrency(country: string | null | undefined): CurrencyCode | null {
  const row = COUNTRIES.find(([iso]) => iso === country?.toUpperCase());
  return row ? row[2] : null;
}

/** « la France » (pour « depuis la France »), ou null si le pays n'est pas dans la table. */
export function countryFrom(country: string | null | undefined): string | null {
  return COUNTRIES.find(([iso]) => iso === country?.toUpperCase())?.[1] ?? null;
}

/** Devise PROPOSÉE à un visiteur : celle de son pays si ce n'est pas le FCFA, sinon rien (il voit déjà les prix en FCFA). */
export function suggestedCurrency(country: string | null | undefined): CurrencyCode | null {
  const currency = countryCurrency(country);
  return currency && currency !== BASE_CURRENCY ? currency : null;
}

/** Code pays à deux lettres lu dans l'en-tête de l'hébergeur (`x-vercel-ip-country`) ; null hors hébergeur ou si l'en-tête est faux. */
export function countryCodeFromHeaders(headers: Pick<Headers, 'get'>): string | null {
  const value = headers.get('x-vercel-ip-country')?.trim().toUpperCase();
  return value && /^[A-Z]{2}$/.test(value) ? value : null;
}

// ---------------------------------------------------------------------------
// Taux
// ---------------------------------------------------------------------------

export interface ExchangeRates {
  /** Combien d'unités de la devise valent 1 FCFA. Une devise absente = taux indisponible : elle n'est ni proposée ni affichée. */
  perFcfa: Partial<Record<CurrencyCode, number>>;
  /** Date de la mise à jour des taux du marché (texte de la source), null si seuls les taux fixes sont connus. */
  asOf: string | null;
}

/** Les seuls taux qui ne dépendent d'aucun service : le FCFA lui-même et l'euro (parité fixe). Aucun autre taux n'est inventé. */
export const FIXED_RATES: ExchangeRates = { perFcfa: { XOF: 1, EUR: 1 / EUR_FCFA_PEG }, asOf: null };

/**
 * Transforme la réponse de la source de taux (base EUR : `{ result: "success", time_last_update_utc, rates: { USD: 1.08, … } }`)
 * en taux « pour 1 FCFA ». Toute valeur absente, nulle ou non numérique est ignorée : on préfère ne pas proposer une devise
 * que d'afficher un prix faux.
 */
export function ratesFromEurPayload(payload: unknown): ExchangeRates {
  const perFcfa: ExchangeRates['perFcfa'] = { ...FIXED_RATES.perFcfa };
  if (typeof payload !== 'object' || payload === null) return { perFcfa, asOf: null };
  const body = payload as { result?: unknown; rates?: unknown; time_last_update_utc?: unknown };
  if (body.result !== 'success' || typeof body.rates !== 'object' || body.rates === null) return { perFcfa, asOf: null };
  const perEur = body.rates as Record<string, unknown>;
  for (const code of CURRENCY_CODES) {
    if (code === 'XOF' || code === 'EUR') continue;
    const value = perEur[code];
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) perFcfa[code] = value / EUR_FCFA_PEG;
  }
  const asOf = typeof body.time_last_update_utc === 'string' ? body.time_last_update_utc.slice(0, 64) : null;
  return { perFcfa, asOf };
}

export function hasRate(code: CurrencyCode, rates: ExchangeRates): boolean {
  const rate = rates.perFcfa[code];
  return typeof rate === 'number' && Number.isFinite(rate) && rate > 0;
}

/** Réponse de l'API validée côté navigateur : on ne fait pas confiance au JSON reçu. */
export function parseRates(value: unknown): ExchangeRates {
  if (typeof value !== 'object' || value === null) return FIXED_RATES;
  const raw = value as { perFcfa?: unknown; asOf?: unknown };
  const perFcfa: ExchangeRates['perFcfa'] = { ...FIXED_RATES.perFcfa };
  if (typeof raw.perFcfa === 'object' && raw.perFcfa !== null) {
    for (const code of CURRENCY_CODES) {
      if (code === 'XOF' || code === 'EUR') continue;
      const rate = (raw.perFcfa as Record<string, unknown>)[code];
      if (typeof rate === 'number' && Number.isFinite(rate) && rate > 0) perFcfa[code] = rate;
    }
  }
  return { perFcfa, asOf: typeof raw.asOf === 'string' ? raw.asOf.slice(0, 64) : null };
}

// ---------------------------------------------------------------------------
// Affichage
// ---------------------------------------------------------------------------

/** Montant converti, ou null quand le taux manque. */
export function convertFromFcfa(amount: number, code: CurrencyCode, rates: ExchangeRates): number | null {
  if (code === BASE_CURRENCY) return amount;
  return hasRate(code, rates) ? amount * (rates.perFcfa[code] as number) : null;
}

/**
 * 8000 → « 8 000 FCFA » · « 12,20 € » (euro : parité fixe, montant exact) · « ≈ 13,05 $US » (taux du marché : repère).
 * Sans taux pour la devise choisie, le prix reste en FCFA : jamais de prix inventé.
 */
export function formatPrice(amount: number, code: CurrencyCode, rates: ExchangeRates): string {
  const converted = convertFromFcfa(amount, code, rates);
  if (code === BASE_CURRENCY || converted === null) return formatFcfa(amount);
  const info = CURRENCIES[code];
  const text = new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: code,
    minimumFractionDigits: info.decimals,
    maximumFractionDigits: info.decimals,
  }).format(converted);
  return info.fixed ? text : `≈ ${text}`;
}

// ---------------------------------------------------------------------------
// Choix du visiteur : cookie fonctionnel
// ---------------------------------------------------------------------------

/**
 * Le choix de devise est un cookie PROPRE au site (aucun service tiers), posé seulement quand le visiteur choisit lui-même
 * (bouton de la proposition, menu ou page « Gérer mes cookies »). Il mémorise une préférence d'affichage demandée par le
 * visiteur : il ne dépend donc pas du choix sur la mesure d'audience, et la proposition s'affiche avec ou sans ce consentement.
 */
export const CURRENCY_COOKIE_NAME = 'boutique_devise';
export const CURRENCY_COOKIE_DAYS = 365;
/** Repère de l'onglet (sessionStorage) : le pays a déjà été vérifié, inutile de redemander au serveur à chaque page. */
export const CURRENCY_CHECKED_KEY = 'boutique_devise_verifiee';

export function readCurrencyFromCookieHeader(header: string | null | undefined): CurrencyCode | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator === -1) continue;
    if (part.slice(0, separator).trim() !== CURRENCY_COOKIE_NAME) continue;
    const value = part.slice(separator + 1).trim();
    return isCurrencyCode(value) ? value : null;
  }
  return null;
}

export function serializeCurrencyCookie(code: CurrencyCode, options: { secure: boolean }): string {
  const attributes = [`${CURRENCY_COOKIE_NAME}=${code}`, 'Path=/', `Max-Age=${CURRENCY_COOKIE_DAYS * 24 * 60 * 60}`, 'SameSite=Lax'];
  if (options.secure) attributes.push('Secure');
  return attributes.join('; ');
}
