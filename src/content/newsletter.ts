// Textes de la newsletter : formulaires, pages, e-mails. Une seule source ; la version du texte de consentement est dans
// `lib/constants/newsletter.ts` (NEWSLETTER_CONSENT_VERSION) : la changer dès qu'une de ces phrases change. Textes PROPOSÉS : à faire valider.

import { formatPromoMoment, formatPromoShortDay } from '@/content/promotions';

export const NEWSLETTER_TEXT = {
  /** Phrase de la case (contact, commande). Non précochée. */
  consentLabel: 'Je veux recevoir les offres de Meëra Kinks par e-mail.',
  consentHint: 'Un e-mail de confirmation vous sera envoyé. Vous pouvez vous désinscrire à tout moment.',

  footer: {
    title: 'Recevoir nos offres',
    intro: 'Soyez prévenue des promotions. Un seul e-mail par offre, et vous vous désinscrivez en un clic.',
    emailLabel: 'Votre adresse e-mail',
    button: 'Je m’inscris',
    sending: 'Envoi…',
    /** Réponse IDENTIQUE que l'adresse existe déjà ou non : on ne révèle pas qui est inscrit. */
    sent: 'Si l’adresse est valide, un e-mail de confirmation vient de vous être envoyé. Pensez à regarder vos courriers indésirables.',
    unavailable: 'L’inscription aux offres n’est pas disponible pour le moment. Réessayez plus tard.',
    rateLimited: 'Trop de demandes. Réessayez dans quelques minutes.',
    generic: 'L’inscription n’a pas pu être envoyée. Réessayez.',
  },

  confirmPage: {
    title: 'Confirmer mon inscription',
    intro: 'Un clic suffit pour recevoir les offres par e-mail.',
    button: 'Confirmer mon inscription',
    working: 'Confirmation…',
    done: 'Merci ! Votre inscription est confirmée. Vous recevrez nos prochaines offres.',
    alreadyDone: 'Votre inscription est déjà confirmée. Merci !',
    invalid: 'Ce lien n’est pas valide ou a expiré. Vous pouvez vous réinscrire depuis le bas de la page d’accueil.',
    failed: 'La confirmation n’a pas pu être enregistrée. Réessayez.',
    home: 'Retour à la boutique',
  },

  unsubscribePage: {
    title: 'Se désinscrire',
    intro: 'Vous ne recevrez plus d’offres par e-mail.',
    button: 'Me désinscrire',
    working: 'Désinscription…',
    done: 'C’est fait : vous êtes désinscrite et ne recevrez plus nos offres.',
    alreadyDone: 'Vous êtes déjà désinscrite.',
    invalid: 'Ce lien n’est pas valide. Si vous recevez encore nos e-mails, utilisez le lien en bas du dernier e-mail reçu.',
    failed: 'La désinscription n’a pas pu être enregistrée. Réessayez.',
    home: 'Retour à la boutique',
  },

  /** E-mail de confirmation (pied de page, contact). */
  confirmEmail: {
    subject: (storeName: string) => `Confirmez votre inscription aux offres ${storeName}`,
    preheader: 'Un clic pour confirmer votre inscription.',
    heading: 'Confirmez votre inscription',
    greeting: 'Bonjour,',
    body: (storeName: string) => `Vous avez demandé à recevoir les offres de ${storeName} par e-mail. Pour confirmer votre inscription, cliquez sur le bouton ci-dessous.`,
    button: 'Confirmer mon inscription',
    ignore: 'Si vous n’êtes pas à l’origine de cette demande, ignorez simplement cet e-mail : sans votre confirmation, vous ne recevrez rien.',
    footer: (storeName: string) => `Cet e-mail est envoyé parce que cette adresse a été saisie sur le site de ${storeName}.`,
  },

  /** Bouton ajouté à l'accusé de réception d'une commande (case cochée au moment de commander). */
  orderReceipt: {
    title: 'Recevoir nos offres ?',
    body: 'Vous avez demandé à recevoir nos offres par e-mail. Confirmez votre inscription en un clic :',
    button: 'Confirmer mon inscription aux offres',
  },

  /** Annonce d'une promotion. */
  announceEmail: {
    subject: (percent: number, scopeLabel: string, endsAt: Date) => `−${percent} % sur ${scopeLabel} jusqu’au ${formatPromoShortDay(endsAt)}`,
    preheader: (endsAt: Date) => `Jusqu’au ${formatPromoMoment(endsAt)}.`,
    heading: (percent: number, scopeLabel: string) => `−${percent} % sur ${scopeLabel}`,
    until: (endsAt: Date) => `Jusqu’au ${formatPromoMoment(endsAt)}`,
    scope: (scopeLabel: string) => `Sur : ${scopeLabel}`,
    button: 'Voir les offres',
    /** Les produits en promotion, sous le bandeau : une carte par produit (photo, prix barré, prix promotionnel). */
    productsTitle: 'Nos offres du moment',
    productButton: 'J’en profite',
    /** Bouton de fin d'e-mail (il y a des produits au-dessus) : la liste complète sur le site. */
    moreButton: 'Voir toutes les offres',
    footer: (storeName: string) => `Vous recevez cet e-mail parce que vous vous êtes inscrite aux offres de ${storeName}.`,
    unsubscribe: 'Se désinscrire',
  },
} as const;

export const NEWSLETTER_ADMIN = {
  subscribers: {
    title: 'Abonnées',
    intro: 'Les personnes qui ont demandé à recevoir tes offres par e-mail. Une adresse n’est « active » qu’après son clic de confirmation.',
    searchLabel: 'Rechercher une adresse',
    search: 'Rechercher',
    all: 'Toutes',
    statuses: { PENDING: 'En attente', ACTIVE: 'Active', UNSUBSCRIBED: 'Désinscrite' },
    sources: { FOOTER: 'Pied de page', CONTACT: 'Contact', ORDER: 'Commande' },
    counters: { ACTIVE: 'actives', PENDING: 'en attente', UNSUBSCRIBED: 'désinscrites' },
    empty: 'Aucune abonnée pour le moment.',
    exportCsv: 'Exporter en CSV',
    delete: 'Supprimer définitivement',
    deleteConfirm: 'Supprimer définitivement cette adresse ? Elle ne recevra plus rien et ne sera plus conservée.',
    deleted: 'Adresse supprimée.',
    consent: 'Consentement',
    previous: 'Précédent',
    next: 'Suivant',
  },
  campaigns: {
    title: 'Campagnes',
    intro: 'Les annonces de promotion envoyées aux abonnées. Chaque promotion en a au plus une.',
    empty: 'Aucune campagne pour le moment. Elles apparaissent quand tu choisis de prévenir les abonnées en lançant une promotion.',
    statuses: { QUEUED: 'En attente', SENDING: 'En cours', DONE: 'Terminée', CANCELLED: 'Annulée' },
    progress: (done: number, total: number) => `${done} / ${total} envoyés`,
    resume: 'Reprendre l’envoi',
    pause: 'Mettre en pause',
    running: 'Envoi en cours : garde cette page ouverte.',
    paused: 'Envoi en pause.',
    finished: 'Tous les e-mails ont été traités.',
    dailyCap: (cap: number) => `Plafond d’envoi : ${cap} e-mails par jour (le reste est gardé pour les commandes). Une campagne plus grosse continue le lendemain.`,
    dailyCapReached: 'Plafond du jour atteint : la suite part demain.',
    notConfigured: 'L’envoi d’e-mails n’est pas configuré (clé Resend et adresse d’expédition d’un domaine vérifié).',
    sent: 'Envoyés',
    failed: 'En échec',
    skipped: 'Ignorés',
    pending: 'Restants',
    cancel: 'Annuler la campagne',
    cancelConfirm: 'Annuler la campagne ? Les e-mails qui ne sont pas encore partis ne partiront pas.',
    promotion: 'Promotion',
    errors: 'Dernières erreurs',
  },
} as const;
