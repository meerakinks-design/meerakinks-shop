// Retours clientes écrits (section « Témoignages » de la landing). EN DUR : ces messages n'ont rien à voir avec les captures d'écran
// que la vendeuse publie depuis le back-office (onglet Témoignages) ; ils s'affichent même quand aucune capture n'est publiée.
//
// Source : le document « Retours clients Meëra Kinks » remis par la vendeuse (messages reçus par la vendeuse, 27 mai → 23 nov. 2026).
// Règles : les mots sont ceux des clientes, mot pour mot (fautes et familiarités comprises : seule l'apostrophe devient typographique) ;
// prénom ou pseudo seulement, jamais de nom de famille, de numéro ni de photo ; AUCUNE note chiffrée (aucune n'a été collectée) ;
// rien n'est inventé ni corrigé. Une cliente retirée de la liste disparaît de la page, sans autre changement.
//
// ⚠️ Avant la mise en ligne : la vendeuse doit s'assurer que chaque cliente accepte que son prénom et son message soient publiés
// (c'est elle qui détient la relation, et ce sont des données personnelles). Retirer une entrée suffit pour la dépublier.

/** « on » : message reçu ce jour-là. « before » : « avant le … » (date exacte inconnue). « latest » : « au plus tard le … ». */
export type FeedbackDateKind = 'on' | 'before' | 'latest';

export interface ClientFeedback {
  /** Prénom ou pseudo, tel que la cliente se présente. */
  name: string;
  /** Date du message (AAAA-MM-JJ). */
  date: string;
  dateKind: FeedbackDateKind;
  /** Un message, ou deux envoyés à la suite (la page les affiche en deux bulles). */
  messages: readonly [string, ...string[]];
}

/**
 * Affiche des soins (7 déc. 2026) : l'image que la marque a fournie (Elixir Winter, Mousse Kinky « Shampooing », Fluffy Kinks tenus dans deux mains).
 * Elle passe au milieu de la boucle des retours, dans la colonne du milieu, sur ordinateur seulement (jamais sur téléphone : voir testimonials.css).
 * Fichier du site (public/stage/), comme la photo du CTA : il n'a pas besoin de la synchro Cloudinary.
 */
export const VOICES_POSTER = {
  src: '/stage/affiche-soins.webp',
  width: 900,
  height: 1120,
  alt: 'Les soins Meëra Kinks tenus dans deux mains : Elixir Winter, Mousse Kinky (shampooing) et Fluffy Kinks.',
} as const;

/** Ordre de la source (le plus récent d'abord, comme sur la page) ; la page les trie de toute façon par date. */
export const CLIENT_FEEDBACK: readonly ClientFeedback[] = [
  {
    name: 'Miss Doumbia',
    date: '2026-11-23',
    dateKind: 'on',
    messages: [
      'Tchiii madame, vos produits ? Y’a rien à dire, mes cheveux ont cessé de casser, la pousse on en parle ? Mon frère même est fan, jusqu’à ce qu’il me demande : j’ai fait comment pour avoir ce résultat ?',
      'Mon Élixir pousse même est fini',
    ],
  },
  {
    name: 'Andrea',
    date: '2026-11-23',
    dateKind: 'on',
    messages: ['En deux semaines seulement, j’ai eu de la longueur et du volume. Merci'],
  },
  {
    name: 'Ayou',
    date: '2026-10-18',
    dateKind: 'before',
    messages: ['En termes de nutrition, votre crème est très qualitative. Mes cheveux ont pris 5 cm en 2 mois. Et ils sont moins cassants qu’avant. J’attends de finir ma boîte et d’en recommander.'],
  },
  {
    name: 'Inès',
    date: '2026-10-11',
    dateKind: 'on',
    messages: ['Merci pour l’efficacité de vos produits : en un mois d’utilisation, mes cheveux ont vraiment poussé. Merci beaucoup'],
  },
  {
    name: 'Rakia',
    date: '2026-10-11',
    dateKind: 'before',
    messages: ['Vos produits sont vraiment efficaces : en 1 mois d’utilisation, je vois un changement au niveau de ma casse'],
  },
  {
    name: 'Jusline',
    date: '2026-10-09',
    dateKind: 'latest',
    messages: ['Madame, votre produit est vraiment bon', 'Je voulais attendre après deux semaines pour venir témoigner, mais je peux pas, ton produit est vraiment bon'],
  },
  {
    name: 'Nellie',
    date: '2026-10-02',
    dateKind: 'on',
    messages: [
      'Franchement, y’a rien à dire de tes produits, pour quelqu’un qui ne respecte pas la posologie et n’est pas fréquente, le résultat, et waooo ! Mes cheveux poussent à une vitesse, moi-même je comprends pas, pourtant de base mes cheveux poussent très lentement. Je ne regrette pas d’avoir acheté tes produits, c’est plus qu’efficace même',
    ],
  },
  {
    name: 'Noëlle',
    date: '2026-08-14',
    dateKind: 'on',
    messages: ['J’ai reçu le colis et j’adore, merci. Si je finis et que ça me va, je vais en commander d’autres'],
  },
  {
    name: 'Angela',
    date: '2026-08-04',
    dateKind: 'on',
    messages: ['Merci madame, j’ai bien reçu'],
  },
  {
    name: 'Angelilique',
    date: '2026-05-27',
    dateKind: 'on',
    messages: ['La chantilly sent super bon', 'Et l’odeur de l’huile pousse aussi, pratiquement neutre. L’odeur n’est pas trop forte, j’aime bien'],
  },
];
