import { FEEDBACK_RETENTION } from '@/lib/constants/feedback';
import { ANALYTICS_DETAIL_RETENTION_DAYS, CUSTOMER_RETENTION_MONTHS, RATE_LIMIT_FINGERPRINT_MAX_DAYS } from '@/lib/constants/retention';
import { DATA_AUTHORITY } from '@/content/legal-details';
import { PENDING_PURGE_DAYS } from '@/lib/constants/newsletter';
import { PUBLIC_ROUTES } from '@/lib/constants/routes';
import { COOKIES_TITLE, type LegalSection } from '@/content/cookies';
import { SMASH_PSEUDO, SMASH_RETENTION } from '@/lib/constants/smash-board';

// Politique de confidentialité (cahier P-09, P-44). 🟡 TEXTE PROPOSÉ, rédigé à partir de ce que le site fait réellement
// (formulaire de commande, prestataires, durées) : à valider par notre équipe et par un professionnel — ceci n'est pas
// un avis juridique (cahier §14.2). Réécrit le 28 novembre 2026 en langage simple, sans mot technique, puis mis à jour le 30 novembre 2026
// (formulaire de contact, assistance WhatsApp, stock, services de livraison, retours de clientes), puis le 1er décembre 2026 (inscription aux offres par e-mail : newsletter avec double confirmation).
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
        'Quand vous commandez : votre nom complet, votre numéro WhatsApp et votre adresse email (tous deux obligatoires), votre zone et votre adresse de livraison avec vos précisions, votre message éventuel et le contenu de votre commande.',
        'Ensuite, nous notons le suivi de votre commande : son état (par exemple « confirmée » quand notre équipe la prend en charge), les paiements reçus (montants et dates) et nos notes de suivi. Les produits commandés sont aussi retirés de notre stock, sans rien qui vous concerne.',
        'Quand vous nous écrivez avec le formulaire de contact : le sujet, votre nom, votre numéro WhatsApp ou votre adresse email selon la façon dont vous voulez recevoir la réponse, la référence de votre commande si vous la donnez et votre message. Il est envoyé par email à notre équipe ; il n’est pas enregistré dans la base du site.',
        'Quand vous nous écrivez par WhatsApp, y compris avec le bouton « Assistance » : votre message et votre numéro passent par WhatsApp, selon ses propres règles.',
        'Quand vous vous inscrivez à nos offres (bas de page, ou case à cocher du formulaire de contact ou de commande) : votre adresse email, la date de votre accord, la façon dont vous vous êtes inscrite et, tant que vous n’avez pas cliqué sur le lien de confirmation reçu par email, rien d’autre : aucune offre ne vous est envoyée avant cette confirmation.',
        'Quand vous donnez votre avis (bouton « Avis ») : vos notes, les sujets cochés et votre message. Seulement si vous le choisissez : une adresse email ou un numéro pour qu’on vous réponde, la référence de votre commande (pour savoir que vous avez commandé), et votre prénom si vous acceptez que votre message soit affiché sur le site. Aucune adresse de connexion n’est gardée avec l’avis.',
        `Quand vous jouez au mini-jeu Cosmetic Smash : sans pseudo, aucune partie n’est enregistrée. Si vous choisissez un pseudo (${SMASH_PSEUDO.minLength} à ${SMASH_PSEUDO.maxLength} caractères) pour le classement, nous gardons ce pseudo, vos parties (date, durée, score et nombre de pots tranchés), votre meilleur résultat et la date de votre dernière partie. Un repère choisi au hasard, gardé dans votre navigateur, permet de vous retrouver : nous n’en gardons qu’une version brouillée. Ne mettez pas votre vrai nom ni votre téléphone dans un pseudo : il est visible par tous.`,
        'Le site ne demande aucun numéro de carte bancaire.',
        `Quand vous visitez le site : l’hébergeur voit des informations de base (l’adresse de votre connexion, la date, la page demandée) pour afficher le site et le protéger. Pour éviter les abus (commandes répétées, tentatives de connexion), le site compte vos demandes pendant 10 minutes à 1 heure, à partir d’une version brouillée de votre connexion et de votre numéro de téléphone, et non des valeurs elles-mêmes. Cette version brouillée est effacée automatiquement au plus tard ${RATE_LIMIT_FINGERPRINT_MAX_DAYS} jours après.`,
        'Pour vous proposer vos prix dans votre devise (euro, dollar, dirham…), le pays approximatif deviné par l’hébergeur à partir de votre connexion est lu une seule fois, sans rien garder. Cela ne dépend pas de votre choix sur la mesure d’audience. Pour garder cette devise (et votre langue) d’une visite à l’autre, vous devez activer les « préférences » : sinon, votre choix ne vaut que pour la visite en cours et rien n’est enregistré dans votre navigateur.',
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
        'Vous envoyer par email la confirmation et le suivi de votre commande, vous contacter sur WhatsApp en cas de souci avec elle, ou répondre à votre message.',
        'Tenir à jour le stock des produits.',
        'Préparer votre reçu et suivre les paiements.',
        'Vous envoyer nos offres et promotions par email, uniquement si vous vous y êtes inscrite et avez confirmé votre inscription.',
        'Faire fonctionner le classement du mini-jeu : afficher les meilleurs pseudos et vérifier que les scores sont possibles, seulement si vous choisissez un pseudo.',
        'Lire vos avis pour améliorer le site et le service, calculer la note moyenne affichée sur la page d’accueil, et vous répondre si vous l’avez demandé.',
        'Protéger le site contre les abus.',
        'Mesurer l’audience du site pour l’améliorer, uniquement si vous l’acceptez.',
      ],
    },
    {
      id: 'fondement',
      title: 'Pourquoi avons-nous le droit de les utiliser ?',
      paragraphs: [
        'Pour traiter votre commande, vous contacter et vous livrer, nous avons besoin de ces informations : c’est nécessaire pour répondre à votre demande. Protéger le site contre les abus répond à un besoin de sécurité.',
        'Les offres par email reposent uniquement sur votre accord : la case n’est jamais cochée d’avance, et vous devez confirmer par email. Vous pouvez vous désinscrire à tout moment, en un clic, avec le lien en bas de chaque email d’offre.',
        'La mesure d’audience repose uniquement sur votre accord : vous pouvez l’accepter ou la refuser sans aucune conséquence sur votre commande, et changer d’avis à tout moment.',
        'Le classement du mini-jeu repose sur votre choix : il n’existe pour vous que si vous choisissez un pseudo, et vous pouvez le supprimer à tout moment depuis le jeu.',
      ],
    },
    {
      id: 'destinataires',
      title: 'Qui peut voir vos informations ?',
      paragraphs: [],
      items: [
        'Notre équipe et les personnes que nous autorisons à gérer les commandes.',
        'Le livreur ou le service de livraison que nous choisissons selon votre destination : votre nom, votre téléphone et votre adresse, pour vous livrer.',
        'Vercel : il héberge le site, c’est-à-dire qu’il le garde accessible sur internet, et il mesure l’audience si vous l’acceptez.',
        'Neon : le service où sont enregistrées les commandes.',
        'Sauvegardes : chaque semaine, une copie de nos données (dont vos informations de commande) est envoyée par email, en fichier chiffré et en tableau, à notre équipe. Nous gardons ces copies environ 30 jours.',
        'Resend : il envoie les emails (confirmation et suivi de votre commande, à l’adresse email que vous avez donnée, messages du formulaire de contact, alertes pour notre équipe et, si vous êtes inscrite, nos offres).',
        'Cloudinary : il affiche les photos des produits et les captures d’écran de retours de clientes.',
        'Google Traduction : seulement si vous avez activé les préférences ET choisissez une autre langue que le français dans le menu. Google traduit alors les textes de la page et reçoit votre demande, comme tout site que vous visitez, selon ses propres règles. En français, rien n’est envoyé à Google.',
        'ExchangeRate-API : il fournit les taux de change pour afficher les prix dans votre devise. C’est le serveur du site qui les demande : rien sur vous ne lui est transmis.',
        'WhatsApp : si vous nous écrivez par WhatsApp, votre message passe par ce service, selon ses propres règles. Il en va de même si vous suivez nos liens vers Instagram, TikTok ou Facebook : ces services appliquent leurs propres règles.',
        'Le public : les retours de clientes affichés sur le site (prénom ou pseudo et message, ou capture d’écran d’une conversation). Pour faire retirer un retour qui vous concerne, contactez-nous.',
        'Le public : la note moyenne des avis (sans aucun nom) et, seulement si vous avez coché la case d’accord et après relecture par notre équipe, votre prénom et votre message. Vous pouvez demander à les faire retirer à tout moment.',
        'Le public : le classement du mini-jeu affiche, pour chaque joueur, son pseudo ainsi que la durée et le score de sa meilleure partie. Il n’affiche rien d’autre.',
        'SasPay : si vous payez en ligne, votre paiement est traité par ce service, selon ses propres règles.',
        'Wave : vous payez avec Wave, selon ses propres règles.',
        'TapTap Send : si vous payez depuis l’étranger avec TapTap Send, selon ses propres règles.',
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
        `Votre adresse pour recevoir nos offres est gardée tant que vous restez inscrite. Une inscription que vous n’avez jamais confirmée est supprimée au bout de ${PENDING_PURGE_DAYS} jours. Si vous vous désinscrivez, nous ne gardons que votre adresse, marquée « désinscrite », pour être sûrs de ne plus vous écrire : vous pouvez demander qu’elle soit effacée.`,
        `Vos avis : les notes et le message sont gardés, sans vos coordonnées, tant qu’ils servent à améliorer le site et à calculer la note moyenne. L’email ou le numéro que vous avez donné pour qu’on vous réponde est effacé ${FEEDBACK_RETENTION.afterTreatedDays} jours après que nous avons traité votre avis, et au plus tard ${FEEDBACK_RETENTION.maxMonths} mois après sa réception. Si vous demandez l’effacement de vos données, votre prénom et votre message sont aussi effacés.`,
        `Si vous jouez avec un pseudo : votre pseudo et votre meilleur résultat sont gardés jusqu’à ce que vous les supprimiez, ou ${SMASH_RETENTION.playerInactiveMonths} mois après votre dernière partie ; ils sont alors effacés avec tout votre historique. Le détail de vos parties est effacé au bout de ${SMASH_RETENTION.historyDays} jours, et une partie commencée mais jamais terminée au bout de ${SMASH_RETENTION.abandonedSessionHours} heures.`,
        'Vos choix sur les cookies (mesure d’audience et préférences) et la mesure d’audience ont leurs propres durées, indiquées sur la page « ' + COOKIES_TITLE + ' ».',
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
        'Le classement du mini-jeu n’est relié ni à votre commande ni à votre identité : seul le pseudo que vous choisissez y figure. Le repère de votre jeu ne peut pas être lu par les pages du site, et nous n’en gardons qu’une version brouillée.',
      ],
    },
    {
      id: 'droits',
      title: 'Vos droits',
      paragraphs: [
        'Vous pouvez demander à voir les informations que nous avons sur vous, à les faire corriger ou à les faire supprimer. Si vous demandez la suppression, votre nom, votre téléphone, votre email et votre adresse sont effacés ; la commande reste dans nos comptes, sans rien qui permette de vous identifier. Une commande encore en cours (ni livrée ni annulée) doit d’abord être terminée.',
        'Vous pouvez vous désinscrire de nos offres à tout moment avec le lien en bas de chaque email d’offre. Sur demande, votre adresse est effacée de la liste, comme le reste de vos informations.',
        'Vous pouvez aussi retirer votre accord à la mesure d’audience à tout moment, sur la page « ' + COOKIES_TITLE + ' ».',
        'Si vous avez un pseudo, vous pouvez le changer ou le supprimer à tout moment depuis le classement du jeu : le pseudo, vos parties et vos scores sont alors effacés tout de suite. Si vous n’avez plus accès à votre pseudo (autre appareil, données du navigateur vidées), écrivez-nous en l’indiquant et nous le supprimerons.',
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
