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
- Téléphone : les cartes se **balaient au doigt** (la zone est atteignable au clavier). Ordinateur : trois colonnes, **sans épinglage** (le titre et le texte ne restent plus collés en haut de l'écran : ils défilent avec la page et les retours se lisent en entier). Quand des captures existent aussi, elles suivent sous le sous-titre « Et en capture d'écran ».
- **Ajouter ou retirer un retour** : une entrée de `CLIENT_FEEDBACK` (`name`, `date` AAAA-MM-JJ, `dateKind` : `on` / `before` / `latest`, `messages`). Retirer l'entrée la dépublie.
- ⚠️ **Autorisation** : ce sont des messages privés écrits à la vendeuse. Avant la mise en ligne, elle doit s'assurer que chaque cliente accepte que **son prénom et son message** soient publiés. La liste `REVIEWS` (`src/content/avis.ts`, avis avec preuve d'autorisation) reste vide et inchangée.
- Aucun balisage `Review` / `AggregateRating` n'est ajouté pour le référencement : un avis publié par le site sur lui-même n'est pas valorisé par les moteurs, et rien ne doit être affiché en note qui n'ait été collecté.
- Contrôles : `tests/unit/client-feedback.test.tsx` (contenu fidèle au document, dates, avatars, tri, affichage) ; rendu vérifié dans Chromium à 390 et 1 280 px (`node e2e/testimonials-sheet.mjs`).
