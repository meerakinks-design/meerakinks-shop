import { countryCodeFromHeaders, countryFrom, suggestedCurrency } from '@/lib/currency';
import { jsonOk, withApi } from '@/server/http';
import { getExchangeRates } from '@/server/services/exchange-rates';

export const dynamic = 'force-dynamic';

/**
 * Devise à proposer au visiteur (cahier §3.1 bis) : le pays vient de l'en-tête de l'hébergeur (`x-vercel-ip-country`), jamais de
 * l'adresse IP, qui n'est ni lue ni gardée ici. La réponse ne contient aucune donnée personnelle : le pays n'est pas renvoyé,
 * seulement la devise proposée (ou null) et les taux. Elle dépend du visiteur : aucun cache partagé (`private, no-store`).
 *
 * Une devise n'est proposée que si son taux est connu : sans taux, le visiteur garde le FCFA.
 */
export const GET = withApi(async (request) => {
  const country = countryCodeFromHeaders(request.headers);
  const rates = await getExchangeRates();
  const wanted = suggestedCurrency(country);
  const suggested = wanted && typeof rates.perFcfa[wanted] === 'number' ? wanted : null;
  const response = jsonOk({ suggested, from: suggested ? countryFrom(country) : null, rates });
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
});
