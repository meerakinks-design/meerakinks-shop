import { CART_TTL_MS } from '@/lib/shop/cart';
import { CONSENT_COOKIE_DAYS, type ConsentState } from '@/lib/consent';
import { CURRENCY_COOKIE_DAYS } from '@/lib/currency';
import { ANALYTICS_DETAIL_RETENTION_DAYS, ANALYTICS_VISITOR_COOKIE_DAYS } from '@/lib/constants/retention';
import { PUBLIC_ROUTES } from '@/lib/constants/routes';
import { SMASH_COOKIE } from '@/lib/constants/smash-board';

// Textes de la bannière et de la page /cookies (landing §27, v1.3). 🟡 PROPOSÉS : à valider par notre équipe et par un
// professionnel — ceci n'est pas un avis juridique. Page réécrite le 28 novembre 2026 en langage simple (plus de noms techniques
// de cookies). Ils décrivent ce qui est RÉELLEMENT mesuré : tant que l'analytique maison (étape 10) n'existe pas
// (`homeAnalytics` = false), seul Vercel Web Analytics est mentionné (D-22, RM-42).

export interface LegalSection {
  id: string;
  title: string;
  paragraphs: string[];
  items?: string[];
  /** Affiche, sous la section, les moyens de contact configurés dans les paramètres (jamais inventés). */
  showContact?: boolean;
  /** Lien interne sous la section. */
  link?: { href: string; label: string };
  /** Affiche, sous la section, l'identité du vendeur : seulement les éléments confirmés (jamais inventés). */
  showIdentity?: boolean;
}

export const COOKIES_TITLE = 'Gérer mes cookies';
export const COOKIES_INTRO =
  'Cette page explique ce que nous mesurons, ce que fait chaque choix et ce qui est gardé dans votre navigateur. Vous pouvez changer d’avis à tout moment.';

export const CONSENT_ACCEPT_LABEL = 'Accepter';
export const CONSENT_REFUSE_LABEL = 'Refuser';
export const CONSENT_LEARN_MORE_LABEL = 'En savoir plus sur les cookies';
export const CONSENT_BANNER_LABEL = 'Mesure d’audience et cookies';

export function bannerText(homeAnalytics: boolean): string {
  const measured = homeAnalytics
    ? 'pays et ville approximatifs, pages vues, boutons touchés et durée de visite'
    : 'pays et ville approximatifs, pages vues et provenance de la visite';
  return `Nous mesurons l’audience du site pour l’améliorer : ${measured}. Aucune adresse IP n’est conservée. Vous pouvez refuser, cela ne change rien à votre commande.`;
}

export const CHOICE_STATUS: Record<ConsentState, string> = {
  pending: 'Vérification de votre choix…',
  unset: 'Vous n’avez pas encore fait de choix : aucune mesure n’a lieu.',
  granted: 'Vous avez accepté la mesure d’audience.',
  denied: 'Vous avez refusé la mesure d’audience : rien n’est mesuré.',
};

export const CHOICE_TITLE = 'Votre choix actuel';

const days = (milliseconds: number) => Math.round(milliseconds / (24 * 60 * 60 * 1000));

export function cookiesSections(options: { homeAnalytics: boolean }): LegalSection[] {
  const { homeAnalytics } = options;

  const measured: LegalSection = {
    id: 'mesure',
    title: 'Ce que nous mesurons',
    paragraphs: homeAnalytics
      ? [
          'Si vous êtes d’accord, nous mesurons l’audience du site : pays, région et ville approximatifs, appareil, navigateur, provenance de la visite, pages vues, boutons touchés et durée de visite.',
          'Le pays, la région et la ville sont déduits de votre connexion par l’hébergeur du site : nous ne gardons pas l’adresse de votre connexion, et ces statistiques ne sont pas reliées à votre commande ni à votre identité.',
          'À la première visite d’un navigateur qui a accepté, nous recevons un email d’alerte : zone approximative, provenance (Google, Instagram, Facebook…), page d’arrivée, type d’appareil et heure. Il ne contient ni adresse de connexion ni identité, et le nombre d’alertes est limité chaque jour.',
          'Un second outil, Vercel Web Analytics, compte aussi les pages vues et le pays ; il suit le même choix.',
        ]
      : [
          'Si vous êtes d’accord, nous utilisons Vercel Web Analytics, un outil qui mesure l’audience : il compte les pages vues et indique le pays, la région et la ville approximatifs, l’appareil, le navigateur et la provenance de la visite.',
          'Les mesures sont anonymes : elles ne sont reliées ni à une personne ni à l’adresse d’une connexion.',
        ],
  };

  const choices: LegalSection = {
    id: 'choix',
    title: 'Ce que fait chaque choix',
    paragraphs: [
      `« Accepter » active la mesure. « Refuser » l’arrête : rien n’est mesuré et, si des informations de mesure avaient été gardées pour ce navigateur, elles sont effacées${homeAnalytics ? ' (dans votre navigateur et chez nous)' : ''}.`,
      'Votre choix n’a aucune conséquence sur la navigation, le panier ou la commande.',
    ],
  };

  const stored: LegalSection = {
    id: 'navigateur',
    title: 'Ce qui est gardé dans votre navigateur',
    paragraphs: [],
    items: [
      `Votre choix (accepter ou refuser) : gardé ${CONSENT_COOKIE_DAYS} jours.`,
      `Votre panier : les produits et les quantités, gardés ${days(CART_TTL_MS)} jours pour que vous les retrouviez. Il est nécessaire au fonctionnement de la boutique et ne dépend pas de votre choix.`,
      'Un repère temporaire, effacé quand vous fermez l’onglet, qui permet de télécharger votre reçu juste après la commande.',
      `Votre devise d’affichage des prix (FCFA, euro, dollar…), seulement si vous la choisissez : gardée ${CURRENCY_COOKIE_DAYS} jours. Elle ne dépend pas de votre choix sur la mesure d’audience. Les paiements restent toujours en FCFA.`,
      'Un repère temporaire, effacé quand vous fermez l’onglet, qui évite de vous reproposer une devise à chaque page.',
      `Si vous choisissez un pseudo pour le classement du mini-jeu : un repère de jeu, gardé ${SMASH_COOKIE.days} jours, qui permet de vous retrouver et d’inscrire vos scores. Il n’est envoyé qu’aux pages du jeu, il est nécessaire au classement que vous avez demandé et ne dépend pas de votre choix sur la mesure d’audience. Supprimer votre pseudo l’efface.`,
      'Toujours pour le mini-jeu : votre pseudo, gardé dans votre navigateur pour ne pas vous le redemander, jusqu’à ce que vous le supprimiez ou que vous vidiez les données du site.',
      'Votre langue, seulement si vous choisissez une autre langue que le français dans le menu : un repère nommé « googtrans », lu par Google Traduction et effacé quand vous fermez le navigateur. Tant que vous restez en français, le site ne contacte pas Google.',
      ...(homeAnalytics
        ? [
            `Si vous acceptez : un numéro de visiteur choisi au hasard, gardé ${ANALYTICS_VISITOR_COOKIE_DAYS} jours, qui permet de reconnaître un navigateur qui revient. Il est effacé si vous refusez.`,
            'Si vous acceptez : un repère temporaire, effacé quand vous fermez l’onglet, qui évite de nous signaler deux fois la même arrivée.',
          ]
        : []),
      'Vercel Web Analytics ne dépose pas de cookie tiers (un cookie d’une autre entreprise) : il reconnaît un visiteur grâce à un code calculé à partir de sa demande, supprimé automatiquement au bout de 24 heures.',
    ],
  };

  const retention: LegalSection = {
    id: 'conservation',
    title: 'Combien de temps ?',
    paragraphs: [
      'Vercel Web Analytics ne garde pas de numéro de visiteur au-delà de 24 heures ; les statistiques regroupées sont conservées par Vercel.',
      'Le pseudo et les scores du mini-jeu ont leurs propres durées, indiquées dans la politique de confidentialité.',
      ...(homeAnalytics
        ? [`Le détail des visites que nous enregistrons (visites, pages vues, boutons touchés) est supprimé au bout de ${ANALYTICS_DETAIL_RETENTION_DAYS} jours.`]
        : []),
    ],
  };

  const rights: LegalSection = {
    id: 'droits',
    title: 'Vos droits',
    paragraphs: ['Vous pouvez demander à voir les informations que nous avons sur vous, à les faire corriger ou à les faire supprimer.'],
    showContact: true,
    link: { href: PUBLIC_ROUTES.privacy, label: 'Lire la politique de confidentialité' },
  };

  return [measured, choices, stored, retention, rights];
}
