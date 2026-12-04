// Mots refusés dans un pseudo (le pseudo est affiché à tous sur un site de soins : pas d'insulte, de haine, de contenu sexuel ni de violence).
// 🟡 LISTE DE DÉPART, à compléter par la modération : aucune liste n'est exhaustive. Le dernier filet reste le bouton « Masquer » du
// back-office (page Classement) et la suppression d'un pseudo.
//
// Tous les mots sont écrits en minuscules, sans accent, comme la « clé » d'un pseudo (voir `pseudo.ts` : chiffres-lettres du type 4 → a,
// 3 → e, séparateurs retirés, lettres répétées réduites à une). Deux listes, pour éviter les faux positifs (le « problème de Scunthorpe ») :
//  - CONTAINED : le mot est refusé même COLLÉ à d'autres lettres (« xxconnardxx ») ; réservé aux mots qu'aucun prénom ou nom courant ne contient ;
//  - WHOLE : le mot n'est refusé que s'il est le pseudo entier ou un mot entier du pseudo (« Con » refusé, « Constance » accepté).

/** Insultes, haine, sexe, violence : refusés même collés à d'autres lettres. */
export const FORBIDDEN_CONTAINED: readonly string[] = [
  // insultes et grossièretés (français)
  'connard', 'connasse', 'salope', 'salaud', 'encule', 'putain', 'merde', 'batard', 'ordure', 'enfoire', 'branleur', 'branler',
  'couille', 'bordel', 'niquer', 'niquez', 'nique ta', 'ferme ta', 'abruti', 'imbecile', 'debile', 'mongol', 'pouffiasse',
  // grossièretés et haine (anglais)
  'fuck', 'bitch', 'asshole', 'bastard', 'whore', 'dickhead', 'retard', 'motherf',
  // injures racistes, homophobes, discriminatoires
  'negre', 'negresse', 'bougnoule', 'sale noir', 'sale blanc', 'sale arabe', 'tapette', 'fiotte', 'gouine', 'pedale', 'faggot',
  // sexe
  'sexe', 'porno', 'porn', 'sodomie', 'sucer', 'suceuse', 'baiser ta', 'penis', 'vagin', 'gangbang', 'orgasm',
  // violence, haine, extrémisme, drogues dures
  'pedophile', 'pedophilie', 'violeur', 'violer', 'terroriste', 'djihad', 'daech', 'hitler', 'nazisme', 'suicide', 'cocaine',
];

/**
 * Mots refusés collés à d'autres lettres, mais SANS réduire les lettres répétées : réduits, ils se confondraient avec des noms de lieux
 * (« nigger » → « niger »). Ils ne couvrent donc que l'orthographe exacte.
 */
export const FORBIDDEN_SPELLED: readonly string[] = ['nigga', 'nigger'];

/** Mots courts : refusés seulement quand ils forment le pseudo entier ou l'un de ses mots (sinon trop de prénoms les contiennent). */
export const FORBIDDEN_WHOLE: readonly string[] = [
  'con', 'cons', 'cul', 'bite', 'bites', 'pute', 'pd', 'pede', 'zob', 'nique', 'sex', 'sexy', 'anus', 'cock', 'dick', 'shit', 'fag', 'nazi', 'nazis',
  'pedo', 'viol', 'gnon', 'ntm', 'fdp', 'cocu', 'salop', 'suce', 'baise', 'putes', 'chatte', 'cunt', 'slut',
];

/**
 * Noms qui feraient croire à un message de la boutique ou de l'équipe (usurpation). « meera » seul est réservé (la marque) ; un fan peut
 * s'appeler « MeeraFan ». Les mots de CONTAINED sont refusés collés à d'autres lettres.
 */
export const RESERVED_CONTAINED: readonly string[] = ['admin', 'moderat', 'meerakink', 'officiel', 'official', 'akatech', 'cosmeticsmash'];
export const RESERVED_WHOLE: readonly string[] = [
  'meera', 'kinks', 'support', 'staff', 'boutique', 'vendeuse', 'vendeur', 'cosmetic', 'smash', 'owner', 'root', 'system', 'anonyme', 'anonymous',
  'joueur', 'player', 'guest', 'invite', 'null', 'undefined', 'nobody', 'personne',
];
