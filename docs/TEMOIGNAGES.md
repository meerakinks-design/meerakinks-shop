# Témoignages : captures d'écran de retours clients

Livré le 26 novembre 2026. La vendeuse dépose des captures d'écran dans l'admin ; elles défilent en slide sur la landing, **juste avant la FAQ**.

## Installation
`npx prisma migrate deploy` (migration `20261126000000_testimonials` : table `Testimonial`). Les variables `CLOUDINARY_*` sont les mêmes que pour les photos de produits.

## Dans l'admin : onglet « Témoignages » (`/admin/temoignages`)
- **Ajouter des captures d'écran** : plusieurs à la fois (JPG, PNG, WebP, GIF, AVIF, 8 Mo maximum chacune, 30 témoignages au maximum). Chaque capture part **directement chez Cloudinary** (dossier `boutique/testimonials`, séparé des photos de produits) ; la base ne garde que son adresse, son identifiant, sa description et sa place. L'ordre d'ajout est l'ordre d'affichage.
- Pour chaque capture : **description** (lue par les lecteurs d'écran, pré-remplie), case **« Affichée sur le site »** (masquer sans supprimer), **↑ Monter / ↓ Descendre**, **Supprimer** (avec confirmation ; la capture est aussi retirée de Cloudinary).
- Le site se rafraîchit tout de suite après chaque changement.

## Sur la landing (section `#temoignages`)
- Titre « Les retours de nos clientes. » (`LANDING.testimonials` dans `src/content/landing.ts`), puis le slide. **La section n'apparaît pas tant qu'aucune capture n'est publiée.**
- **Défilement automatique** (une capture toutes les 4,5 s) ; **flèches gauche et droite aux deux extrémités** ; le slide **boucle** dans les deux sens ; balayage au doigt ; flèches du clavier (la liste est atteignable au clavier).
- Le défilement s'arrête quand la visiteuse survole, touche, navigue au clavier ou clique une flèche (reprise après 9 s), quand le slide n'est pas à l'écran, quand l'onglet est caché, et **n'existe pas** si l'appareil demande « mouvement réduit ». Un bouton **Pause / Lecture** l'arrête à volonté (règle d'accessibilité).
- Chaque capture est montrée **entière** (jamais rognée) dans un cadre en hauteur (9/16) ; chargée à la demande et adaptée à la largeur d'écran (Cloudinary).

## Sécurité
Une capture n'est acceptée que si elle vient de **notre** compte Cloudinary, dans le dossier des témoignages (une photo de produit est refusée). Toutes les routes (`/api/v1/admin/testimonials…`) exigent un compte admin et la même origine. Un rangement fait sur une liste périmée (une capture ajoutée ou supprimée depuis un autre appareil) est refusé plutôt qu'appliqué à l'aveugle.

## Contrôles faits ici
Tests (`tests/unit/testimonials.test.tsx`) : validation, calcul du défilement et de la boucle, section, service (compte Cloudinary, dossier, plafond, ordre exact, suppression). Dans Chromium (390 et 1 440 px) : avance seul, flèches, boucle dans les deux sens, bouton Pause, aucune erreur console. **Non vérifié ici** : un vrai envoi chez Cloudinary et l'écran admin dans un navigateur (il est derrière la connexion ; typecheck et build passent).


## Retours écrits des clientes (ajoutés le 28 novembre 2026)
Une **seconde source**, sans rapport avec l'envoi de captures : des retours **écrits**, **en dur** dans `src/content/retours.ts` (dix retours reçus par la vendeuse entre le 27 mai et le 23 novembre 2026, repris du document « Retours clients Meëra Kinks »). Ils s'affichent **même quand aucune capture n'est publiée** ; la section n'est cachée que s'il n'y a ni retour écrit ni capture.
- **Une carte par cliente** : avatar rond à **initiales** (couleurs de la charte, jamais de photo), **prénom**, **date** (« 11 oct. 2026 » ; « Avant le 18 oct. 2026 » ou « Au plus tard le 9 oct. 2026 » quand la date exacte est inconnue) et le **message en bulle** — deux bulles quand la cliente a écrit deux messages à la suite. Les plus récents d'abord.
- Les mots sont **ceux des clientes, mot pour mot** (fautes et familiarités comprises ; seule l'apostrophe est typographique). **Aucune note, aucune étoile** : aucune n'a été collectée. Ni nom de famille, ni numéro, ni photo.
- Affichage : **boucle cinétique** depuis le 8 décembre 2026 (voir la section suivante). Toujours **sans épinglage** : le titre et le texte ne restent pas collés en haut de l'écran, ils défilent avec la page. Quand des captures existent aussi, elles suivent sous le sous-titre « Et en capture d'écran ».
- **Ajouter ou retirer un retour** : une entrée de `CLIENT_FEEDBACK` (`name`, `date` AAAA-MM-JJ, `dateKind` : `on` / `before` / `latest`, `messages`). Retirer l'entrée la dépublie.
- ⚠️ **Autorisation** : ce sont des messages privés écrits à la vendeuse. Avant la mise en ligne, elle doit s'assurer que chaque cliente accepte que **son prénom et son message** soient publiés. La liste `REVIEWS` (`src/content/avis.ts`, avis avec preuve d'autorisation) reste vide et inchangée.
- Aucun balisage `Review` / `AggregateRating` n'est ajouté pour le référencement : un avis publié par le site sur lui-même n'est pas valorisé par les moteurs, et rien ne doit être affiché en note qui n'ait été collecté.
- Contrôles : `tests/unit/client-feedback.test.tsx` (contenu fidèle au document, dates, avatars, tri, affichage) ; rendu vérifié dans Chromium à 390 et 1 280 px (`node e2e/testimonials-sheet.mjs`).

## Boucle cinétique des retours écrits (ajoutée le 8 décembre 2026)
Les retours ne sont plus balayés au doigt ni posés en colonnes fixes : ils **tournent en boucle**, au rythme du défilement de la page (Lenis).
- **Ordinateur (≥ 900 px)** : **deux colonnes verticales** (gauche et droite), avec **l'affiche fixe au milieu** (changé le 8 décembre, 2e lot : avant, trois colonnes dont celle du milieu tournait en sens inverse). Page défilée vers le **haut** : les deux colonnes **montent**. Page défilée vers le **bas** : les deux **descendent**. Au repos, la boucle continue doucement dans le dernier sens pris (34 px/s), puis accélère avec la vitesse de la page (plafonnée à 780 px/s). Un changement de sens ralentit, s'arrête, puis repart dans l'autre sens : jamais d'à-coup.
- **Téléphone (< 900 px)** : **inchangé**, trois **lignes horizontales** (celle du milieu à contre-sens), même fonctionnement (gauche/droite à la place de haut/bas), **sans affiche**.
- **L'affiche** (`public/stage/affiche-soins.webp`, 900 x 1120, ~90 Ko, les soins Elixir Wunter, Mousse Kinky et Fluffy Kinks dans deux mains) est posée **fixe au milieu, entre les deux colonnes** (elle ne tourne pas, elle n'est pas dans la boucle ; le fondu haut et bas ne la touche pas). Elle est **locale** (chemin `/stage/…`, comme `cta1.webp`) : **rien à envoyer sur Cloudinary**. Elle est décrite dans `VOICES_POSTER` (`src/content/retours.ts`) : changer l'image = remplacer le fichier et, si la taille change, `width` / `height` / `alt`.
- **Répartition** : un retour après l'autre sur les pistes (ordinateur, deux colonnes : 1er à gauche, 2e à droite, 3e à gauche… ; téléphone, trois lignes : 1er en haut, 2e au milieu, 3e en bas, 4e en haut…), les plus récents en haut ou à gauche (`splitLanes`). Le nombre de pistes est décidé **dans le navigateur** (`VoicesRegion`, `data-lanes`) ; le HTML du serveur garde la mise en page à trois pistes, sans affiche, avec chaque retour une seule fois.
- **S'arrête** : souris posée sur les retours (pas au doigt), clavier dans la zone, bouton « Mettre en pause » / « Lecture » sous la zone, zone hors de l'écran, onglet caché. **« Réduire les animations » activé : aucune boucle**, la mise en page reste fixe (deux colonnes complètes et l'affiche sur ordinateur, lignes qu'on balaie au doigt sur téléphone).
- **Accessibilité / référencement** : le HTML du serveur contient chaque retour **une seule fois** ; les copies qui servent à boucler naissent dans le navigateur et sont masquées aux lecteurs d'écran. En lecture linéaire, l'ordre suit les pistes (piste de gauche, puis de droite ; l'affiche, avec son texte alternatif, vient après).
- **Réglages** : `src/lib/shop/kinetic-loop.ts` (`IDLE_SPEED`, `SCROLL_GAIN`, `MAX_SPEED`, `EASE_SECONDS`) ; **sens** : `laneSign(piste, sens du défilement, nombre de pistes)` (pour l'inverser, il suffit d'échanger `1` et `-1` dans cette fonction ; à deux pistes, les colonnes vont en sens contraires : page défilée vers le haut, la colonne de droite monte et celle de gauche descend ; vers le bas, l'inverse. Pour échanger les deux colonnes, il suffit d'inverser `lane === 0` dans la fonction) ; hauteur de la fenêtre sur ordinateur : `.voices[data-loop='on'] .voices-window` (`src/styles/testimonials.css`).
- `useAutoSlide.ts` (ancien défilement automatique des retours) n'est plus utilisé : laissé en place, supprimable.
- Contrôles : `tests/unit/kinetic-loop.test.ts`, `tests/unit/voices-loop.test.tsx`, `tests/unit/testimonial-wall.test.tsx`, `tests/unit/client-feedback.test.tsx` ; rendu et sens vérifiés dans Chromium à 1 440 x 900 et 390 x 844.
