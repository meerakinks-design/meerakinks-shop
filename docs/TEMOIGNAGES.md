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
