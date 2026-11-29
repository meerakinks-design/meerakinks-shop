import { AKATECH_NAME } from '@/lib/constants/credits';

// Textes de la page « Crédits » (28 novembre 2026). Ils ne disent que ce qui est vrai du projet : AKATech Studio a conçu le
// site web, le jeu Cosmetic Smash et les images modélisées en 3D. Rien d'autre n'est attribué (ni photos, ni textes des produits).
// Langage simple, sans mot technique.

export const CREDITS = {
  title: 'Crédits',
  lead: 'Ce site est imaginé, conçu et réalisé par une même équipe.',
  intro: 'Le site, le jeu et les images en 3D viennent d’un seul et même studio.',
  teamTitle: AKATECH_NAME,
  teamRole: 'Conception du site, du jeu et des images en 3D',
  teamPlace: 'Abidjan, Côte d’Ivoire',
  visitCta: `Visiter ${AKATECH_NAME}`,
  newTab: ' (s’ouvre dans un nouvel onglet)',
  items: [
    {
      id: 'site',
      title: 'Conception du site web',
      text: 'Le parcours du site : découvrir les soins, remplir son panier et envoyer sa commande simplement, sur téléphone comme sur ordinateur.',
    },
    {
      id: 'jeu',
      title: 'Le jeu Cosmetic Smash',
      text: 'Une petite pause ludique au bas des pages : on tranche des pots de soins avec le doigt ou la souris.',
    },
    {
      id: 'images-3d',
      title: 'Les images en 3D',
      text: 'Les soins modélisés en 3D, dont ceux que l’on retrouve dans le jeu.',
    },
  ],
  backCta: 'Retour à l’accueil',
} as const;
