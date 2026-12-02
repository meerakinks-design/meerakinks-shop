// Statut de publication des textes légaux (CGV, CGU, mentions légales, confidentialité, cookies).
// Depuis le 30 novembre 2026 (demande de la cliente) la valeur est `true` : les textes décrivent l'état réel du site, le bandeau
// « version provisoire » n'est plus affiché et les pages sont indexables (pas de noindex). Remettre `false` rétablit le bandeau ET le noindex.
// Rappel (cahier §14.2) : ces textes ne sont pas un avis juridique ; un professionnel peut encore les relire.
export const PRIVACY_TEXTS_VALIDATED = true;

export const PROVISIONAL_NOTICE = 'Version provisoire : ce texte est encore en cours de vérification.';

/** Date de la dernière mise à jour des textes légaux (donnée, jamais écrite à la main dans un texte). */
export const LEGAL_LAST_UPDATED = '1er décembre 2026';
