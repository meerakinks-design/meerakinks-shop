import type { ZoneTypeValue } from '@/lib/constants/order';

// Où livre-t-on : en Afrique ou hors d'Afrique ? Le pays d'une commande internationale est saisi librement par le client (ou choisi dans
// la liste des zones de la vendeuse) : on le compare donc sans accents, sans ponctuation, en français comme en anglais.
//
// RÈGLE DE PRUDENCE : tout pays NON RECONNU compte comme « hors Afrique ». Le pire cas est alors un client africain renvoyé vers la
// vendeuse sur WhatsApp, qui lui indique comment payer ; l'inverse (un client hors d'Afrique laissé devant un paiement en ligne que le
// prestataire ne sait pas encaisser) serait pire. Une faute de frappe ne bloque donc jamais une commande.

/** Pays d'Afrique, écrits comme un client les saisit (la comparaison retire accents et ponctuation). */
const AFRICAN_COUNTRIES: readonly string[] = [
  // Afrique du Nord
  'Algérie', 'Algeria', 'Égypte', 'Egypt', 'Libye', 'Libya', 'Maroc', 'Morocco', 'Tunisie', 'Tunisia', 'Sahara occidental', 'Western Sahara',
  // Afrique de l'Ouest
  'Bénin', 'Benin', 'Burkina Faso', 'Burkina', 'Cap-Vert', 'Cabo Verde', 'Cape Verde', 'Côte d’Ivoire', 'Ivory Coast', 'Gambie', 'Gambia', 'Ghana',
  'Guinée', 'Guinea', 'Guinée-Bissau', 'Guinea-Bissau', 'Libéria', 'Liberia', 'Mali', 'Mauritanie', 'Mauritania', 'Niger', 'Nigéria', 'Nigeria',
  'Sénégal', 'Senegal', 'Sierra Leone', 'Togo',
  // Afrique centrale
  'Angola', 'Cameroun', 'Cameroon', 'Centrafrique', 'République centrafricaine', 'Central African Republic', 'Congo', 'Congo Brazzaville',
  'République du Congo', 'RDC', 'RD Congo', 'Congo Kinshasa', 'République démocratique du Congo', 'Democratic Republic of the Congo', 'Gabon',
  'Guinée équatoriale', 'Equatorial Guinea', 'Sao Tomé-et-Principe', 'Sao Tome and Principe', 'Tchad', 'Chad',
  // Afrique de l'Est
  'Burundi', 'Comores', 'Comoros', 'Djibouti', 'Érythrée', 'Eritrea', 'Éthiopie', 'Ethiopia', 'Kenya', 'Ouganda', 'Uganda', 'Rwanda', 'Somalie',
  'Somalia', 'Soudan', 'Sudan', 'Soudan du Sud', 'South Sudan', 'Tanzanie', 'Tanzania',
  // Afrique australe et océan Indien
  'Afrique du Sud', 'South Africa', 'Botswana', 'Eswatini', 'Swaziland', 'Lesotho', 'Madagascar', 'Malawi', 'Maurice', 'Mauritius', 'Mozambique',
  'Namibie', 'Namibia', 'Seychelles', 'Zambie', 'Zambia', 'Zimbabwe',
];

/** Noms qui CONTIENNENT un nom africain sans être africains (« Papouasie-Nouvelle-Guinée »). */
const NOT_AFRICAN_NAMES: readonly string[] = ['papouasie nouvelle guinee', 'nouvelle guinee', 'papua new guinea', 'new guinea'];

/** Minuscules, sans accents ni ponctuation, espaces simples, entourée d'espaces (comparaison par mots entiers). */
export function normalizePlaceName(value: string): string {
  const plain = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  return ` ${plain} `;
}

const AFRICAN_KEYS: readonly string[] = AFRICAN_COUNTRIES.map(normalizePlaceName);
const NOT_AFRICAN_KEYS: readonly string[] = NOT_AFRICAN_NAMES.map(normalizePlaceName);

/**
 * Le pays saisi est-il un pays d'Afrique ? Comparaison par mots entiers : « Dakar, Sénégal » et « République du Congo » passent, « Nigeria »
 * ne se confond pas avec « Niger ». Pays vide ou inconnu : `false` (voir la règle de prudence plus haut).
 */
export function isAfricanCountry(country: string | null | undefined): boolean {
  if (!country) return false;
  const key = normalizePlaceName(country);
  if (key.trim() === '') return false;
  if (NOT_AFRICAN_KEYS.some((name) => key.includes(name))) return false;
  return AFRICAN_KEYS.some((name) => key.includes(name));
}

/**
 * Commande à livrer HORS d'Afrique : zone « international » ET pays qui n'est pas africain. Seules ces commandes passent par la vendeuse
 * (paiement convenu sur WhatsApp ou par e-mail, TapTap Send ou autre moyen) ; Abidjan, l'intérieur du pays et l'Afrique suivent le parcours normal.
 */
export function isOutsideAfrica(zoneType: ZoneTypeValue, country: string | null | undefined): boolean {
  if (zoneType !== 'INTERNATIONAL') return false;
  if (!country || country.trim() === '') return false; // pays pas encore saisi : rien à conclure
  return !isAfricanCountry(country);
}
