import { ANALYTICS_DETAIL_RETENTION_DAYS, CUSTOMER_RETENTION_MONTHS, RATE_LIMIT_FINGERPRINT_MAX_DAYS } from '@/lib/constants/retention';
import { DATA_AUTHORITY } from '@/content/legal-details';
import { PUBLIC_ROUTES } from '@/lib/constants/routes';
import { COOKIES_TITLE, type LegalSection } from '@/content/cookies';

// Politique de confidentialité (cahier P-09, P-44). 🟡 TEXTE PROPOSÉ, rédigé à partir de ce que le site fait réellement
// (formulaire de commande, prestataires, durées) : à valider par notre équipe et par un professionnel — ceci n'est pas
// un avis juridique (cahier §14.2). Réécrit le 28 novembre 2026 en langage simple, sans mot technique, puis mis à jour le 30 novembre 2026
// (formulaire de contact, assistance WhatsApp, stock, services de livraison, retours de clientes).
// Les durées viennent de `retention.ts` : texte et comportement ne peuvent pas diverger.

export const PRIVACY_TITLE = 'Politique de confidentialité';

export function privacyIntro(storeName: string): string {
  return `Cette page explique ce que ${storeName} fait de vos informations : ce qui est collecté quand vous visitez le site ou passez commande, pourquoi, qui peut le voir, combien de temps c’est gardé et comment faire valoir vos droits.`;
}

export function privacySections(options: { homeAnalytics: boolean }): LegalSection[] {
  const { homeAnalytics } = options;

  return [
    {
      id: 'responsable',
      title: 'Qui est responsable de vos informations ?',
      paragraphs: ['La boutique est responsable des informations collectées sur ce site. Pour la contacter, voir « Vos droits » plus bas.'],
      showIdentity: true,
    },
    {
      id: 'donnees',
      title: 'Quelles informations collectons-nous ?',
      paragraphs: [],
      items: [
        'Quand vous commandez : votre nom complet, votre numéro de téléphone, votre adresse email (facultative), votre zone et votre adresse de livraison avec vos précisions, votre message éventuel et le contenu de votre commande.',
        'Ensuite, nous notons le suivi de votre commande : son état (par exemple « confirmée » quand notre équipe la prend en charge), les paiements reçus (montants et dates) et nos notes de suivi. Les produits commandés sont aussi retirés de notre stock, sans rien qui vous concerne.',
        'Quand vous nous écrivez avec le formulaire de contact : le sujet, votre nom, votre numéro WhatsApp ou votre adresse email selon la façon dont vous voulez recevoir la réponse, la référence de votre commande si vous la donnez et votre message. Il est envoyé par email à notre équipe ; il n’est pas enregistré dans la base du site.',
        'Quand vous nous écrivez par WhatsApp, y compris avec le bouton « Assistance » : votre message et votre numéro passent par WhatsApp, selon ses propres règles.',
        'Le site ne demande aucun numéro de carte bancaire.',
        `Quand vous visitez le site : l’hébergeur voit des informations de base (l’adresse de votre connexion, la date, la page demandée) pour afficher le site et le protéger. Pour éviter les abus (commandes répétées, tentatives de connexion), le site compte vos demandes pendant 10 minutes à 1 heure, à partir d’une version brouillée de votre connexion et de votre numéro de téléphone, et non des valeurs elles-mêmes. Cette version brouillée est effacée automatiquement au plus tard ${RATE_LIMIT_FINGERPRINT_MAX_DAYS} jours après.`,
        'Pour vous proposer vos prix dans votre devise (euro, dollar, dirham…), le pays approximatif deviné par l’hébergeur à partir de votre connexion est lu une seule fois, sans rien garder. Cela ne dépend pas de votre choix sur la mesure d’audience.',
        homeAnalytics
          ? 'Si vous l’acceptez : des statistiques de visite (pays, région et ville approximatifs, type d’appareil et navigateur, provenance de la visite, pages vues, boutons touchés, durée de visite). L’hébergeur devine le lieu à partir de votre connexion : nous ne gardons pas l’adresse de votre connexion. Ces statistiques ne sont pas reliées à votre commande ni à votre identité.'
          : 'Si vous l’acceptez : des statistiques de visite (pays, ville approximative, pages vues, provenance de la visite). Nous ne gardons pas l’adresse de votre connexion.',
      ],
    },
    {
      id: 'finalites',
      title: 'Pourquoi ces informations ?',
      paragraphs: [],
      items: [
        'Enregistrer, confirmer et livrer votre commande.',
        'Vous contacter (appel, WhatsApp ou email) au sujet de votre commande ou répondre à votre message.',
        'Tenir à jour le stock des produits.',
        'Préparer votre reçu et suivre les paiements.',
        'Protéger le site contre les abus.',
        'Mesurer l’audience du site pour l’améliorer, uniquement si vous l’acceptez.',
      ],
    },
    {
      id: 'fondement',
      title: 'Pourquoi avons-nous le droit de les utiliser ?',
      paragraphs: [
        'Pour traiter votre commande, vous contacter et vous livrer, nous avons besoin de ces informations : c’est nécessaire pour répondre à votre demande. Protéger le site contre les abus répond à un besoin de sécurité.',
        'La mesure d’audience repose uniquement sur votre accord : vous pouvez l’accepter ou la refuser sans aucune conséquence sur votre commande, et changer d’avis à tout moment.',
      ],
    },
    {
      id: 'destinataires',
      title: 'Qui peut voir vos informations ?',
      paragraphs: [],
      items: [
        'Notre équipe et les personnes que nous autorisons à gérer les commandes.',
        'Le livreur ou le service de livraison que nous choisissons selon votre destination (Licy Express, Yango, Zoliv Express ou un livreur personnel) : votre nom, votre téléphone et votre adresse, pour vous livrer.',
        'Vercel : il héberge le site, c’est-à-dire qu’il le garde accessible sur internet, et il mesure l’audience si vous l’acceptez.',
        'Neon : le service où sont enregistrées les commandes.',
        'Resend : il envoie les emails (confirmation de commande si vous avez donné votre adresse email, messages du formulaire de contact et alertes pour notre équipe).',
        'Cloudinary : il affiche les photos des produits et les captures d’écran de retours de clientes.',
        'Google Traduction : seulement si vous choisissez une autre langue que le français dans le menu. Google traduit alors les textes de la page et reçoit votre demande, comme tout site que vous visitez, selon ses propres règles. En français, rien n’est envoyé à Google.',
        'ExchangeRate-API : il fournit les taux de change pour afficher les prix dans votre devise. C’est le serveur du site qui les demande : rien sur vous ne lui est transmis.',
        'WhatsApp : si vous nous écrivez par WhatsApp, votre message passe par ce service, selon ses propres règles. Il en va de même si vous suivez nos liens vers Instagram, TikTok ou Facebook : ces services appliquent leurs propres règles.',
        'Le public : les retours de clientes affichés sur le site (prénom ou pseudo et message, ou capture d’écran d’une conversation). Pour faire retirer un retour qui vous concerne, contactez-nous.',
        'Wave : vous payez avec Wave, selon ses propres règles.',
        'Nous ne vendons pas vos informations et nous ne les donnons pas à des sociétés de publicité.',
      ],
    },
    {
      id: 'transferts',
      title: 'Vos informations quittent-elles la Côte d’Ivoire ?',
      paragraphs: [
        'Oui, en partie : Vercel, Neon et Cloudinary peuvent traiter vos informations dans d’autres pays, notamment aux États-Unis ou en Europe. Chacun publie ses engagements pour protéger vos informations. Resend et WhatsApp appliquent leurs propres règles.',
      ],
    },
    {
      id: 'durees',
      title: 'Combien de temps gardons-nous vos informations ?',
      paragraphs: [
        `Les informations de votre commande (nom, téléphone, email, adresse) sont gardées ${CUSTOMER_RETENTION_MONTHS} mois après votre dernière commande. Ensuite, elles sont rendues anonymes : votre nom, votre téléphone, votre email et votre adresse sont effacés. Nous gardons seulement les montants, les dates et les articles des commandes, sans rien qui permette de vous identifier.`,
        'Les emails envoyés à votre attention sont effacés en même temps.',
        'La mesure d’audience a ses propres durées, indiquées sur la page « ' + COOKIES_TITLE + ' ».',
        ...(homeAnalytics ? [`Le détail des visites que nous mesurons est supprimé au bout de ${ANALYTICS_DETAIL_RETENTION_DAYS} jours.`] : []),
      ],
      link: { href: PUBLIC_ROUTES.cookies, label: COOKIES_TITLE },
    },
    {
      id: 'securite',
      title: 'Comment protégeons-nous vos informations ?',
      paragraphs: [],
      items: [
        'Le site utilise une connexion sécurisée : un cadenas s’affiche dans la barre d’adresse de votre navigateur.',
        'Le suivi des commandes est réservé aux personnes que nous autorisons, et protégé par un mot de passe.',
        'Pour éviter les abus, nous ne gardons qu’une version brouillée de votre connexion et de votre téléphone, jamais les valeurs elles-mêmes.',
      ],
    },
    {
      id: 'droits',
      title: 'Vos droits',
      paragraphs: [
        'Vous pouvez demander à voir les informations que nous avons sur vous, à les faire corriger ou à les faire supprimer. Si vous demandez la suppression, votre nom, votre téléphone, votre email et votre adresse sont effacés ; la commande reste dans nos comptes, sans rien qui permette de vous identifier. Une commande encore en cours (ni livrée ni annulée) doit d’abord être terminée.',
        'Vous pouvez aussi retirer votre accord à la mesure d’audience à tout moment, sur la page « ' + COOKIES_TITLE + ' ».',
        'Nous vous répondons dans les meilleurs délais.',
        `Si vous pensez que vos droits ne sont pas respectés, vous pouvez écrire à l’ARTCI, l’autorité ivoirienne qui protège les données personnelles, à l’adresse ${DATA_AUTHORITY.email}.`,
      ],
      showContact: true,
    },
    {
      id: 'mises-a-jour',
      title: 'Mises à jour de cette page',
      paragraphs: ['Cette page peut changer, par exemple si nous changeons de prestataire. La date de la dernière mise à jour est indiquée en haut de la page.'],
    },
  ];
}
