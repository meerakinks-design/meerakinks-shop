# Mini-jeu « Cosmetic Smash » : classement et pseudo (3 décembre 2026)

Ordre demandé : **durée tenue, puis score, puis date**. Tout est 🟡 à valider avec la cliente (textes, durées de conservation, départage par la date).

## Ce que voit le joueur
- Dans l'introduction du jeu : **Jouer** et **Classement**. Le classement s'ouvre sous le jeu : **podium des 3 premiers** (1er au centre, 2e à gauche, 3e à droite sur écran ; 1-2-3 pour un lecteur d'écran), puis un tableau jusqu'au 20e. Si le joueur est classé plus bas, sa place est rappelée sous le tableau.
- Au **premier « Jouer »** : choix d'un pseudo (3 à 16 caractères). Choix « **Jouer sans classement** » : aucune partie n'est enregistrée.
- Fin de partie : « Vous êtes 4e du classement Cosmetic Smash », « Nouveau record personnel ! ». Si le réseau a lâché : message clair et bouton **Réessayer**. **Le jeu ne dépend jamais du réseau** : la partie se joue et s'affiche toujours.
- Depuis le panneau Classement : **changer de pseudo** (les records sont gardés) ou **supprimer son pseudo et ses parties** (confirmation en deux temps, effacement immédiat).

## Règle de classement (`src/lib/smash/ranking.ts`)
1. **Durée tenue en secondes entières** (celles que le joueur voit), la plus longue d'abord.
2. À durée égale, le **meilleur score**.
3. À durée et score égaux, **le premier à l'avoir fait** passe devant (battre un record, c'est le dépasser). 🟡 Pour que le plus récent passe devant, changer `RANK_DATE_ORDER` en `'desc'` dans ce fichier.
4. Dernier recours, l'identifiant : jamais deux joueurs au même rang.
Chaque joueur n'apparaît **qu'une fois**, avec sa meilleure partie. Un joueur masqué n'est pas compté dans les rangs.

## Pseudo (`src/lib/smash/pseudo.ts`, `pseudo-words.ts`)
- 3 à 16 caractères, lettres latines (accents permis), chiffres, espaces, `-` et `_` ; au moins 2 lettres ; au plus 4 chiffres (pas de numéro de téléphone) ; pas de séparateur au début, à la fin ni deux de suite.
- **Unicité** sur une clé canonique (sans accent, majuscule ni séparateur ; `0 1 3 4 5 7` lus comme `o i e a s t`) : « Meëra », « MEE_RA » et « m33ra » sont le même pseudo.
- **Mots refusés** (insultes, haine, sexuel, etc.) détectés même déguisés (« c0nnard », « connnard »), sans refuser les noms ordinaires qui les contiennent (Nigeria, Cassandra, Monique, Chateau…). **Noms réservés** : boutique, équipe, administration, AKATech (« Meera », « Admin », « Support »…). Les listes sont dans `pseudo-words.ts` : à relire et compléter (🟡) ; un mot manquant se corrige en une ligne.
- Les mêmes règles tournent dans le navigateur (retour immédiat) et sur le serveur (qui fait foi).

## Identité du joueur, sans compte
- Un **repère aléatoire de 43 caractères** est posé dans un cookie `meera_smash` : `HttpOnly`, `SameSite=Lax`, `Secure` en https, limité à `/api/v1/smash`, **365 jours** (`SMASH_COOKIE`). Le serveur ne garde que son **hash SHA-256** (`GamePlayer.tokenHash`) : même une fuite de la base ne permet pas de se faire passer pour un joueur.
- Le pseudo est aussi gardé dans le navigateur (`meera_smash_pseudo`, non secret) pour le préremplir.
- Conséquence assumée : **le pseudo est lié à l'appareil et au navigateur**. Nouvel appareil ou données vidées = nouveau pseudo (l'ancien se supprime sur demande depuis l'admin, ou disparaît tout seul).

## Anti-triche : ce que fait le serveur, et sa limite
Le jeu tourne dans le navigateur : **on ne peut pas prouver qu'un résultat est authentique**. Le serveur refuse ce que le jeu **ne peut pas produire** (`src/lib/smash/plausibility.ts`, toutes les bornes sont déduites des réglages du moteur `SMASH`) :
- le navigateur **annonce la partie** (`POST /session`, le serveur note l'heure), puis **envoie le résultat** (`POST /score`) ; la durée ne peut pas dépasser le temps réellement écoulé (+ 8 s de tolérance réseau) ni 2 h ;
- durée ≤ 4 s + 2 s par pot − 4 s par piège (sauf le dernier, qui arrête la partie) ; nombre de pots ≤ cadence maximale de lancers ; score entre 10 et 30 points par pot ; série ≤ nombre de pots ;
- chaque partie n'est comptée **qu'une fois** (réservation atomique) : renvoyer deux fois le même résultat ne fait rien de plus ; deux parties simultanées ne s'écrasent pas (mise à jour conditionnelle en une requête).
Un résultat impossible reçoit « Ce résultat n'a pas pu être validé » (sans dire quelle règle) et est gardé avec un motif court pour la modération. **Un tricheur patient qui envoie un résultat possible passe**. Garde-fou : l'écran **Admin → Classement du jeu** (voir plus bas).
Vérification faite : des robots (de débutant à joueur parfait) jouent des centaines de parties sur le **vrai moteur** (`tests/unit/smash-plausibility.test.ts`) ; **aucune vraie partie n'est refusée**.

## Limites de débit (`SMASH_RATE_LIMITS`)
Création de pseudo : 20 par heure et par adresse (brouillée), 10 par jour et par joueur pour les changements ; annonce de partie 240 par heure par joueur et 600 par adresse ; envoi de score idem ; lecture du classement 120 par minute. Le classement est mis en cache 30 s par le réseau de diffusion (`s-maxage=30`).

## Base de données (migration `20261203000000_smash_leaderboard`)
- `GamePlayer` : pseudo, clé canonique unique, hash du repère unique, masqué, meilleur résultat recopié (secondes, score, date), nombre de parties, dernière visite.
- `GameSession` : une ligne par partie annoncée (`STARTED` → `VALID` ou `REJECTED`), avec le résultat et le motif du refus. Supprimée en cascade avec le joueur.
- Le **classement lit la fiche du joueur** (index `hidden, bestSeconds, bestScore, bestAt`) : pas de calcul sur l'historique.
- La migration a été **exécutée sur un vrai PostgreSQL en mémoire** (PGlite) dans `tests/unit/smash-board.sql.test.ts`, qui confronte aussi le tri SQL et le calcul du rang à `compareRank` sur 300 joueurs avec égalités. **Prisma n'a pas pu valider `schema.prisma` hors connexion** : à lancer chez vous (voir « À faire »).

## Conservation (`SMASH_RETENTION`, 🟡 propositions)
| Donnée | Durée | Effacé par |
|---|---|---|
| Joueur (pseudo, record) | 24 mois après sa dernière partie, ou tout de suite sur demande | tâche quotidienne / bouton du jeu / admin |
| Historique des parties | 180 jours | tâche quotidienne |
| Partie annoncée jamais terminée | 48 heures | tâche quotidienne |
Les pages Confidentialité, Cookies, CGU et Mentions lisent ces valeurs dans les constantes : texte et comportement ne peuvent pas diverger (test).

## Modération : Admin → « Classement du jeu » (`/admin/classement`)
Liste des joueurs dans l'ordre du classement, recherche par pseudo, nombre de **parties refusées** par joueur (plusieurs = quelqu'un essaie d'envoyer de faux résultats), boutons **Masquer / Réafficher** (le joueur continue de jouer sans figurer au classement) et **Supprimer** (pseudo + parties, définitif, confirmation). Chaque action est écrite dans le journal d'audit (`SMASH_PLAYER_HIDDEN`, `SMASH_PLAYER_DELETED`) avec l'identifiant du joueur, **jamais le pseudo**.

## À faire de votre côté
1. `npx prisma migrate deploy` (ou `migrate dev` en local) pour appliquer `20261203000000_smash_leaderboard`, puis `npx prisma generate`. Si Prisma signale une erreur dans le schéma, me l'envoyer telle quelle.
2. `npm test` ; `npm run build`.
3. Jouer : choisir un pseudo, finir une partie, vérifier la place ; essayer « Jouer sans classement », le changement et la suppression du pseudo ; ouvrir `/admin/classement`.
4. Faire valider les textes (🟡) et les durées de conservation ; relire les listes de mots dans `pseudo-words.ts`.
