import { DEFAULT_DELAYS, faqDelayAnswer, type DelaySummary, type DeliveryNotes } from '@/lib/shop/delivery-delay';
import { formatFcfa } from '@/lib/money';
import { PUBLIC_ROUTES } from '@/lib/constants/routes';
import { AKATECH_NAME } from '@/lib/constants/credits';
import { AIDE } from '@/content/aide';
import { DELIVERY_FEES_NOTE, PAYMENT_OUTSIDE, deliveryFeeLine, paymentAbidjan } from '@/content/livraison';
import { HOST, LEGAL_DETAILS } from '@/content/legal-details';
import { COOKIES_TITLE, type LegalSection } from '@/content/cookies';
import { PRIVACY_TITLE } from '@/content/privacy';

// CGV, CGU et mentions légales (MD « Textes du site » §9, cahier §14, Module 8 du Juriste AKATech v8).
// 🟡 TEXTES PROPOSÉS, rédigés à partir de ce que le site fait réellement : à valider par notre équipe ET par un professionnel
// avant publication — ceci n'est pas un avis juridique. Réécrits le 28 novembre 2026 en langage simple (phrases courtes, aucun mot
// technique), puis mis à jour le 30 novembre 2026 pour refléter le site tel qu'il fonctionne (stock affiché, frais par zone, services
// de livraison, devise et langue, assistance WhatsApp, retours de clientes, prestataires). Aucune raison sociale, aucune adresse, aucun identifiant n'est inventé : ils viennent des paramètres (`legalName`,
// `address`) ou de `legal-details.ts`, et une information absente n'est pas affichée. Les règles de paiement et les délais viennent
// de la source unique (`livraison.ts`, `delivery-delay.ts`) : ces pages ne peuvent pas contredire la FAQ ni le formulaire.
// Ce qui dépend d'un choix de notre équipe (retours, remboursement de l'acompte) n'est PAS inventé : le texte le dit.

export const CGV_TITLE = 'Conditions générales de vente';
export const CGU_TITLE = 'Conditions générales d’utilisation';
export const LEGAL_NOTICE_TITLE = 'Mentions légales';

export const cgvIntro = (storeName: string) =>
  `Cette page explique comment commander chez ${storeName}, comment payer et comment être livré. Merci de la lire avant de passer commande.`;

export const cguIntro = (storeName: string) =>
  `Ces règles encadrent l’accès au site ${storeName} et son utilisation. En naviguant sur le site, vous les acceptez.`;

export const legalNoticeIntro = (storeName: string) => `Les informations légales du site ${storeName}.`;

export interface CgvOptions {
  storeName: string;
  depositAmount: number;
  delays?: DelaySummary;
  notes?: DeliveryNotes;
}

export function cgvSections({ storeName, depositAmount, delays = DEFAULT_DELAYS, notes }: CgvOptions): LegalSection[] {
  return [
    {
      id: 'vendeur',
      title: '1. Qui vend ?',
      paragraphs: [`Les produits sont vendus par ${storeName}. Nos coordonnées sont ci-dessous et dans les mentions légales.`],
      showIdentity: true,
      link: { href: PUBLIC_ROUTES.legalNotice, label: LEGAL_NOTICE_TITLE },
    },
    {
      id: 'produits',
      title: '2. Produits et informations affichées',
      paragraphs: [
        'Chaque fiche produit présente le nom, la description, le prix et, lorsqu’elles existent, les variantes du produit. Ces informations sont fournies par la boutique.',
        'Les descriptions ne constituent ni un avis médical ni la garantie d’un résultat.',
      ],
    },
    {
      id: 'stock',
      title: '3. Stock et disponibilité',
      paragraphs: [
        'Chaque soin a un stock limité, affiché sur sa fiche, sans quantité : « Disponible », « Presque épuisé » ou « Produit épuisé ». Un produit épuisé ne peut pas être ajouté au panier.',
        'Un duo ou la gamme complète est disponible tant que chacun de ses soins l’est.',
        'Quand votre commande est enregistrée, les produits commandés sont mis de côté pour vous : ils sont retirés du stock. Si la commande est annulée, ils y sont remis.',
      ],
    },
    {
      id: 'prix',
      title: '4. Prix et frais',
      paragraphs: [
        'Les prix sont en francs CFA (FCFA), tels qu’ils s’affichent sur le site au moment de votre commande.',
        'Le site peut aussi afficher les prix dans une autre monnaie (euro, dollar…), pour vous informer : c’est une conversion approximative. Le paiement se fait toujours en FCFA.',
        'Le total de votre commande, frais de livraison compris, s’affiche dans le formulaire dès que vous choisissez votre zone de livraison.',
        'Les frais de livraison dépendent de la zone choisie :',
      ],
      items: [deliveryFeeLine('ABIDJAN'), deliveryFeeLine('INTERIOR'), deliveryFeeLine('INTERNATIONAL')],
    },
    {
      id: 'commande',
      title: '5. Passer et confirmer une commande',
      paragraphs: ['Commander se fait en français, en quelques étapes :'],
      items: [
        'Vous ajoutez les produits au panier, puis vous remplissez le formulaire de commande.',
        'Avant d’envoyer, vous pouvez modifier votre panier et vos informations, et relire la note sur le paiement et la livraison.',
        'Une fois la commande envoyée, elle reçoit une référence et vos produits sont mis de côté. Une page de confirmation s’affiche, avec un reçu à télécharger. Vous recevez aussi un message de confirmation à l’adresse e-mail que vous avez donnée (elle est obligatoire), puis un e-mail à chaque étape de votre commande.',
        'Notre équipe vérifie ensuite les informations que vous avez données, confirme la disponibilité des produits et vous indique comment payer. Elle ne vous écrit sur WhatsApp, au numéro que vous avez donné (il est obligatoire), qu’en cas de souci avec votre commande.',
        'Quand notre équipe a vérifié votre commande, elle la confirme : la commande est alors prise en charge. Elle est définitivement réglée quand le paiement demandé est reçu.',
      ],
    },
    {
      id: 'paiement',
      title: '6. Paiement',
      paragraphs: [
        paymentAbidjan(depositAmount),
        'L’acompte est une première partie du prix, payée pour confirmer la commande.',
        PAYMENT_OUTSIDE,
        'Le paiement se fait par Wave (ou par TapTapSend depuis l’étranger), au numéro que notre équipe vous communique après la confirmation de la commande. Le site ne demande jamais de numéro de carte bancaire.',
      ],
    },
    {
      id: 'livraison',
      title: '7. Livraison',
      paragraphs: [
        'Nous livrons les zones proposées dans le formulaire de commande : Abidjan, l’intérieur du pays et l’international (Afrique et Europe). Pour l’intérieur du pays et pour l’étranger, notre équipe vérifie d’abord votre destination, la disponibilité des produits et la façon d’expédier, puis confirme.',
        `${AIDE.delivery.services.text} ${AIDE.delivery.services.items.map((item) => (item.startsWith('Un ') ? item.charAt(0).toLowerCase() + item.slice(1) : item)).join(', ')}.`,
        DELIVERY_FEES_NOTE,
        faqDelayAnswer(delays),
        'Un délai indicatif n’est pas une date garantie : il peut varier selon votre destination et votre commande.',
        ...(notes?.leadTimeNote ? [notes.leadTimeNote] : []),
        ...(notes?.rules ? [notes.rules] : []),
        'Pour que la livraison se passe bien, indiquez une adresse précise et un numéro WhatsApp où l’on peut vous joindre.',
      ],
      link: { href: PUBLIC_ROUTES.helpDelivery, label: 'Voir l’organisation des livraisons' },
    },
    {
      id: 'annulation',
      title: '8. Modifier ou annuler une commande, retours et remboursements',
      paragraphs: [
        'Pour modifier ou annuler une commande, écrivez vite à notre équipe sur WhatsApp en indiquant votre référence de commande. C’est possible ou non selon l’avancement de la préparation. Si la commande est annulée, les produits réservés reviennent en stock.',
        `Les retours et les remboursements, y compris celui de l’acompte de ${formatFcfa(depositAmount)}, sont confirmés par notre équipe selon la situation de votre commande.`,
      ],
    },
    {
      id: 'reclamations',
      title: '9. Une question ou une réclamation ?',
      paragraphs: ['Contactez-nous en indiquant votre référence de commande.'],
      showContact: true,
    },
    {
      id: 'droit',
      title: '10. En cas de désaccord',
      paragraphs: [
        'Ces conditions sont soumises au droit ivoirien et aux règles communes du commerce de l’OHADA.',
        'En cas de difficulté, contactez-nous d’abord : nous cherchons une solution à l’amiable. Si aucun accord n’est trouvé, le litige est porté devant les tribunaux compétents.',
      ],
    },
    {
      id: 'donnees',
      title: '11. Vos données',
      paragraphs: ['Ce que nous faisons des informations de votre commande est expliqué dans la politique de confidentialité.'],
      link: { href: PUBLIC_ROUTES.privacy, label: PRIVACY_TITLE },
    },
  ];
}

export function cguSections({ storeName }: { storeName: string }): LegalSection[] {
  return [
    {
      id: 'service',
      title: '1. À quoi sert le site ?',
      paragraphs: [
        `Le site ${storeName} présente nos soins pour cheveux crépus et vous permet d’envoyer une commande à notre équipe. Le mini-jeu Cosmetic Smash, au bas des pages, est un simple divertissement : il est gratuit et sans lot ni gain. Vous pouvez y jouer sans rien enregistrer ; si vous choisissez un pseudo, votre meilleure partie apparaît dans le classement du jeu, visible par tous.`,
        'Le site propose aussi un bouton « Assistance », qui ouvre une conversation WhatsApp avec notre équipe, un formulaire de contact, un choix de langue et un choix de devise.',
      ],
    },
    {
      id: 'acces',
      title: '2. Accès au site',
      paragraphs: [
        'Le site est gratuit et s’ouvre depuis un navigateur. Nous faisons le maximum pour qu’il reste disponible, mais il peut parfois être interrompu (maintenance, panne, problème chez l’un de nos prestataires).',
        'Cela ne limite pas les droits que la loi vous donne quand vous passez une commande.',
      ],
    },
    {
      id: 'catalogue',
      title: '3. Bien utiliser le site',
      paragraphs: ['Le catalogue, les fiches produits et les textes du site sont destinés à votre usage personnel. Merci de ne pas :'],
      items: [
        'gêner le fonctionnement du site ou chercher à contourner ses protections ;',
        'utiliser des outils automatiques pour passer des commandes ou copier le catalogue ;',
        'envoyer de fausses commandes ou des informations qui ne sont pas les vôtres ;',
        'choisir, pour le classement du jeu, un pseudo injurieux ou qui contient des informations personnelles, ni envoyer de faux scores : nous pouvons masquer un pseudo ou un score qui ne respecte pas ces règles.',
      ],
    },
    {
      id: 'exactitude',
      title: '4. Des informations exactes',
      paragraphs: [
        'Les informations du formulaire de commande (nom, téléphone, destination, adresse) doivent être exactes : elles servent à vous contacter et à vous livrer. Une information fausse peut retarder ou empêcher la livraison.',
      ],
    },
    {
      id: 'propriete',
      title: '5. Propriété des contenus',
      paragraphs: [
        `Sauf mention contraire, le nom ${storeName}, le logo, les textes, les photos et les visuels du site appartiennent à la boutique ou sont utilisés avec l’accord de leurs propriétaires. Les copier ou les réutiliser sans autorisation écrite est interdit.`,
      ],
    },
    {
      id: 'langue-devise',
      title: '6. Langue et devise',
      paragraphs: [
        'Le site est écrit en français. Si vous choisissez une autre langue, le texte est traduit automatiquement par Google Traduction : cette traduction est indicative et peut contenir des erreurs. Le texte français fait foi.',
        'Si vous choisissez une autre devise (euro, dollar…), les prix sont convertis de façon approximative pour vous informer. Les prix en FCFA font foi et le paiement se fait toujours en FCFA.',
      ],
    },
    {
      id: 'retours-clientes',
      title: '7. Retours de clientes',
      paragraphs: [
        'La page d’accueil présente des retours de clientes : des messages écrits, signés d’un prénom ou d’un pseudo, et des captures d’écran de conversations. Ce sont leurs mots, ils ne sont pas une promesse de résultat : chaque chevelure réagit à sa manière.',
        'Si vous apparaissez dans un retour publié et que vous souhaitez le faire retirer, contactez-nous : nous le retirons.',
      ],
      showContact: true,
    },
    {
      id: 'responsabilite',
      title: '8. Erreurs et liens vers d’autres sites',
      paragraphs: [
        'Nous apportons le plus grand soin aux informations du site, mais nous ne pouvons pas garantir qu’il ne contienne aucune erreur. En cas d’erreur évidente sur une fiche produit, notre équipe vous prévient avant de confirmer votre commande.',
        'Les liens vers d’autres services (WhatsApp, Instagram, TikTok, Facebook) mènent à des sites que nous ne contrôlons pas : leurs règles leur sont propres.',
      ],
    },
    {
      id: 'donnees',
      title: '9. Données personnelles et cookies',
      paragraphs: ['Ce que nous collectons, et vos choix sur la mesure d’audience, sont expliqués dans deux pages dédiées.'],
      link: { href: PUBLIC_ROUTES.privacy, label: PRIVACY_TITLE },
    },
    {
      id: 'droit',
      title: '10. Contact et loi applicable',
      paragraphs: ['Pour toute question sur l’utilisation du site, contactez-nous. Ces conditions sont soumises au droit ivoirien.'],
      showContact: true,
      link: { href: PUBLIC_ROUTES.cookies, label: COOKIES_TITLE },
    },
  ];
}

export function legalNoticeSections({ storeName }: { storeName: string }): LegalSection[] {
  const { publicationDirector } = LEGAL_DETAILS;
  return [
    {
      id: 'editeur',
      title: 'Qui publie ce site ?',
      paragraphs: [`Le site ${storeName} est publié par la boutique dont l’identité figure ci-dessous.`],
      showIdentity: true,
    },
    ...(publicationDirector
      ? [{ id: 'publication', title: 'Responsable de la publication', paragraphs: [publicationDirector] } satisfies LegalSection]
      : []),
    {
      id: 'contact',
      title: 'Nous contacter',
      paragraphs: [],
      showContact: true,
    },
    {
      id: 'hebergeur',
      title: 'Où le site est-il hébergé ?',
      paragraphs: [`Le site est hébergé par ${HOST.name}, l’entreprise qui le garde accessible sur internet. Adresse : ${HOST.address}. Site web : ${HOST.website.replace('https://', '')}.`,
        'Pour fonctionner, le site s’appuie aussi sur d’autres services : Neon (la base où sont enregistrées les commandes), Cloudinary (l’affichage des photos), Resend (l’envoi des emails) et Vercel Web Analytics (la mesure d’audience, si vous l’acceptez). Leur rôle est détaillé dans la politique de confidentialité.',
      ],
    },
    {
      id: 'conception',
      title: 'Qui a conçu le site ?',
      paragraphs: [`Le site, le jeu et les images en 3D ont été conçus par ${AKATECH_NAME}.`],
      link: { href: PUBLIC_ROUTES.credits, label: 'Voir les crédits' },
    },
    {
      id: 'propriete',
      title: 'Propriété des contenus',
      paragraphs: [
        `Sauf mention contraire, le nom ${storeName}, le logo, les textes, les photos et les visuels du site appartiennent à la boutique ou sont utilisés avec l’accord de leurs propriétaires. Les copier sans autorisation écrite est interdit.`,
      ],
    },
    {
      id: 'donnees',
      title: 'Vos données personnelles',
      paragraphs: ['Ce que nous faisons de vos informations et vos choix de mesure d’audience sont expliqués dans la politique de confidentialité et sur la page de gestion des cookies.'],
      link: { href: PUBLIC_ROUTES.privacy, label: PRIVACY_TITLE },
    },
  ];
}
