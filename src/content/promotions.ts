// Textes des promotions : bandeau du site et écran « Promotions » du back-office. Fuseau : Africa/Abidjan = UTC, sans changement
// d'heure, donc les dates sont lues et écrites en UTC (aucune conversion fragile).

import { PROMO_NAME_MAX } from '@/lib/constants/promotions';

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'] as const;

/** « 15 décembre à 23 h 59 » (« 1er décembre à minuit » pour 00:00). */
export function formatPromoMoment(date: Date): string {
  const day = date.getUTCDate();
  const hours = date.getUTCHours();
  const minutes = date.getUTCMinutes();
  const dayText = day === 1 ? '1er' : String(day);
  const clock = hours === 0 && minutes === 0 ? 'minuit' : `${hours} h ${String(minutes).padStart(2, '0')}`;
  return `${dayText} ${MONTHS[date.getUTCMonth()]} à ${clock}`;
}

/** Jour seul, pour les listes : « 15 décembre 2026 ». */
export function formatPromoDay(date: Date): string {
  const day = date.getUTCDate();
  return `${day === 1 ? '1er' : day} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

const SHORT_MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'] as const;

/** Jour court, pour un objet d'e-mail : « 15 déc. ». */
export function formatPromoShortDay(date: Date): string {
  const day = date.getUTCDate();
  return `${day === 1 ? '1er' : day} ${SHORT_MONTHS[date.getUTCMonth()]}`;
}

/** « Nos soins », « Nos soins et Nos duos », « Nos soins, Nos duos et La gamme complète » ; « tout le site » pour la portée générale. */
export function promoScopeLabel(scope: 'ALL' | 'CATEGORIES', categoryNames: readonly string[]): string {
  if (scope === 'ALL' || categoryNames.length === 0) return 'tout le site';
  if (categoryNames.length === 1) return categoryNames[0] as string;
  return `${categoryNames.slice(0, -1).join(', ')} et ${categoryNames[categoryNames.length - 1]}`;
}

export const PROMO_TEXT = {
  /** Texte généré quand la vendeuse n'écrit pas le sien : « −20 % sur Nos soins, jusqu'au 15 décembre à 23 h 59 ». */
  banner: (percent: number, scopeLabel: string, endsAt: Date) => `−${percent} % sur ${scopeLabel}, jusqu’au ${formatPromoMoment(endsAt)}`,
  bannerCta: 'Voir les offres',
  /** Adresse du bouton du bandeau : la section boutique de la landing, filtre « offres ». */
  bannerHref: '/?filtre=offres#boutique',
  bannerLabel: 'Promotion en cours',
  /** Lu par les lecteurs d'écran quand la promotion se termine pendant la visite. */
  bannerEnded: 'La promotion est terminée.',
} as const;

export const PROMO_ADMIN = {
  title: 'Promotions',
  newTitle: 'Nouvelle promotion',
  newButton: 'Nouvelle promotion',
  intro: 'Lance une réduction en une minute : les anciens prix sont barrés, le bandeau s’affiche en haut de la page d’accueil, et tout revient à la normale à la date de fin.',
  empty: 'Aucune promotion pour le moment.',
  sections: { running: 'En cours', scheduled: 'Programmées', ended: 'Terminées' },
  states: { running: 'En cours', scheduled: 'Programmée', ended: 'Terminée', stopped: 'Arrêtée' },
  fields: {
    name: 'Nom (visible par toi seule)',
    nameHint: `Par exemple « Black Friday ». ${PROMO_NAME_MAX} caractères au plus.`,
    percent: 'Réduction (%)',
    scope: 'Où s’applique la promotion ?',
    scopeAll: 'Tout le site',
    scopeCategories: 'Certaines catégories',
    start: 'Début',
    startNow: 'Maintenant',
    startLater: 'Programmer',
    end: 'Fin (date et heure)',
    banner: 'Texte du bandeau (facultatif)',
    bannerHint: 'Laisse vide : le texte est écrit pour toi.',
  },
  notify: {
    legend: 'Prévenir les abonnées par e-mail',
    none: 'Ne pas prévenir',
    now: 'Tout de suite',
    atStart: 'Au début de la promotion',
    count: (activeSubscribers: number) =>
      activeSubscribers === 0
        ? 'Aucune abonnée active pour le moment.'
        : `${activeSubscribers} abonnée${activeSubscribers > 1 ? 's' : ''} active${activeSubscribers > 1 ? 's' : ''} ${activeSubscribers > 1 ? 'seront prévenues' : 'sera prévenue'}.`,
    once: 'Une seule annonce par promotion : prolonger la promotion n’en envoie pas une deuxième. L’annonce est annulée si tu arrêtes la promotion avant la fin de l’envoi.',
    atStartNote: 'Ce choix demande un début programmé. L’annonce part au premier passage de la tâche quotidienne après le début ; tu peux aussi l’envoyer toi-même depuis la fiche de la promotion.',
    section: 'Annonce aux abonnées',
    announce: 'Prévenir les abonnées',
    announcing: 'Préparation…',
    announced: 'Les abonnées ont été prévenues.',
    scheduledNote: 'L’annonce partira au début de la promotion.',
    viewCampaign: 'Voir l’envoi',
    campaignStates: { QUEUED: 'en attente d’envoi', SENDING: 'envoi en cours', DONE: 'envoyée', CANCELLED: 'annulée' },
  },
  preview: {
    title: 'Aperçu des prix',
    empty: 'Aucun produit publié n’est concerné.',
    product: 'Produit',
    before: 'Prix actuel',
    after: 'Nouveau prix',
    saving: 'Économie',
    unchanged: 'Prix inchangé : le prix en vigueur est déjà plus bas.',
  },
  actions: {
    launch: 'Lancer la promotion',
    schedule: 'Programmer la promotion',
    stop: 'Arrêter maintenant',
    stopConfirm: 'Arrêter la promotion ? Les prix reviennent tout de suite à la normale.',
    extend: 'Changer la date de fin',
    save: 'Enregistrer',
    cancel: 'Annuler',
    details: 'Voir',
  },
  notes: {
    locked: 'Le pourcentage et les produits concernés ne se modifient plus une fois la promotion créée : arrête-la et crée-en une autre.',
    rounding: 'Les prix sont arrondis aux 50 FCFA les plus proches.',
    bundles: 'Un duo ou la gamme complète garde son prix actuel s’il est déjà plus bas que le prix de la promotion : les réductions ne se cumulent pas.',
  },
  stats: {
    title: 'Résultats',
    orders: 'Commandes',
    items: 'Articles vendus',
    revenue: 'Chiffre d’affaires',
    none: 'Aucune commande avec cette promotion pour l’instant.',
  },
  errors: {
    generic: 'La promotion n’a pas pu être enregistrée. Réessaie.',
  },
} as const;
