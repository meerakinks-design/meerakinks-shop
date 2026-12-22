# Rapport des modifications : 22 décembre 2026 — Onglet « Reçu » : montant de la livraison en champ libre

- **Formulaire** (`WalkInReceipt.tsx`) : après le choix de la destination, champ « Montant de la livraison (FCFA) » prérempli avec le tarif de la zone (rappelé dessous), modifiable librement, 0 accepté. Changer de destination remet le tarif proposé. Champ vidé : message « Indique le montant de la livraison (0 si gratuite). ». Le total, l'encaissement proposé, le reste à régler et la ligne « Frais de livraison » se recalculent à la frappe.
- **Serveur** : `walkInSaleSchema` accepte `deliveryFee` (entier de 0 à 10 000 000, facultatif ; exception voulue au « aucun prix dans la requête », route réservée aux comptes admin). `createWalkInSale` l'utilise à la place du tarif de la zone seulement s'il y a livraison ; sans lui, comportement inchangé. Le total, l'acompte et le statut de paiement sont recalculés par le serveur avec ce montant. Journal `ORDER_WALK_IN_CREATED` : `deliveryFee` et `deliveryFeeEdited`.
- **Fichiers** : `src/components/admin/WalkInReceipt.tsx`, `src/lib/validation/walk-in-sale.schema.ts`, `src/lib/constants/walk-in.ts`, `src/server/services/walk-in-sale.service.ts`, `tests/unit/walk-in-sale.test.ts` (nouveau bloc « montant de la livraison en champ libre »).
- **Vérifié ici** : le schéma (script exécuté : valeurs acceptées et refusées) ; pas d'erreur de type nouvelle. **NON exécuté** : `vitest`, l'affichage du formulaire. À lancer chez vous : `npm test`, puis faire une vente avec livraison et changer le montant.

---

# Rapport des modifications : 19 décembre 2026 — Analytics : export des données et interrupteur des e-mails « Nouvelle visite »

- **Interrupteur** : colonne `StoreSettings.visitorAlertsEnabled` (booléen, `true` par défaut ; migration `20261219000000_visitor_alerts_switch`). `recordArrival` lit le réglage après avoir posé la marque `arrivalAlertSentAt` et renvoie `alerts_off` sans créer d'e-mail : la visite reste comptée. `setVisitorAlertsEnabled` change le réglage, supprime les alertes `NEW_VISITOR` encore `PENDING` quand on éteint, et écrit `VISITOR_ALERTS_TOGGLED` au journal (état et nombre d'alertes annulées, jamais de contenu d'e-mail). Les e-mails de commande, de paiement et de surveillance ne passent pas par ce réglage.
- **Écran** (`/admin/analytics`, vue des statistiques, propriétaire) : `VisitorAlertsSwitch` (vrai interrupteur `role="switch"`, annonce vocale, retour à l'état précédent si l'enregistrement échoue, affiche l'adresse qui reçoit les alertes) et `AnalyticsExportButtons`.
- **Export** : `GET /api/v1/admin/analytics/export?jours=7|30|90&format=xlsx|csv`, propriétaire seulement, généré à la demande, `Cache-Control: private, no-store`, journal `ANALYTICS_EXPORTED` écrit AVANT l'envoi du fichier (si le journal échoue, rien ne sort). Excel = 4 feuilles (Résumé avec classements et parcours d'achat, Par jour, Visiteurs, Événements) ; CSV = feuille Visiteurs (UTF-8 BOM, « ; », CRLF, comme l'export des commandes). Plafonds : 20 000 visiteurs et 50 000 actions (les plus récents), signalés dans la feuille Résumé si dépassés. Cellules de texte protégées contre les formules Excel (`neutralizeFormula`). Dates à l'heure d'Abidjan. Les visiteurs sont reliés entre feuilles par une référence de 8 caractères.
- **Nouveaux fichiers** : `src/lib/constants/analytics-export.ts`, `src/lib/analytics/export.ts` (calculs purs), `src/lib/analytics/export-xlsx.ts`, `src/server/services/analytics-export.service.ts`, routes `analytics/export` et `analytics/alerts`, composants `AnalyticsExportButtons` et `VisitorAlertsSwitch`. **Modifiés** : `schema.prisma`, `audit.ts`, `analytics.service.ts`, `admin-api.ts`, `admin.css`, page Analytics.
- **Vérifié ici** : construction des feuilles, CSV, neutralisation des formules et références (script TypeScript exécuté), types des fichiers neufs (aucune erreur hors modules absents de cet environnement). **NON exécuté ici** (pas de `node_modules`, pas de réseau) : `vitest`, l'écriture réelle du `.xlsx` multi-feuilles par `write-excel-file`, le rendu de la page dans Next. Tests ajoutés : `tests/unit/analytics-export.test.ts` (neuf, relit le vrai `.xlsx`), `tests/unit/analytics.service.test.ts` (étendu). À lancer chez vous : `npx prisma generate` puis `npm test`, puis cliquer une fois sur « Excel » dans Analytics.

---

# Rapport des modifications : 19 décembre 2026 — loader toujours affiché, d'abord, avant la page

- **Comportement** : le loader se joue à chaque ouverture / rechargement, sur toutes les pages (plus « accueil, une fois par session »). La navigation interne ne le relance pas (le layout reste monté).
- **« D'abord »** : `(boutique)/layout.tsx` devient synchrone et rend `<IntroLoader>` en tout premier, puis `<Suspense>` autour de `ShopShell` (l'ancien corps du layout, avec ses requêtes). Le calque part ainsi dans le premier morceau de HTML, sans attendre la base de données ; marron plein écran dès la première image ; l'animation GSAP démarre à l'hydratation. Serveur et navigateur rendent la même chose au départ (pas de décalage d'hydratation).
- **Sécurité** : `<noscript>` masque le calque sans JavaScript ; `intro-failsafe` (ui.css) le retire seul après 15 s si le JavaScript n'arrive jamais ; « moins d'animations » : version calme.
- **Perf** : images du loader en `fetchPriority="low"` (elles ne passent pas devant la photo principale).
- **Vérifié** dans Chromium (hydratation du vrai composant, GSAP simulé) : écran marron avant le JS, page recouverte, `is-intro`, retrait à la fin, version calme, sans JS, filet de sécurité, aucune erreur d'hydratation. L'animation GSAP elle-même est inchangée. Tests : `tests/unit/loader-toujours.test.ts` (neuf), `shop-render.test.tsx` (mis à jour) : `npm test` chez vous.

---

# Rapport des modifications : 18 décembre 2026 — fiche produit : zoom photo

- **Composant** `ProductZoom` (`<dialog>` natif : focus piégé, Échap, fond inerte, focus rendu à la loupe) ouvert depuis `ProductGallery` par la loupe ou un toucher sur une photo ; à la fermeture la galerie se cale sur la dernière photo vue.
- **Gestes** : pincement, glisser, double-toucher / double-clic, molette vers le curseur, glisser de côté (non zoomé) pour changer de photo, flèches ← →, touches + − 0, miniatures ; image bornée à ses bords ; page figée derrière (`data-lenis-prevent`).
- **Calculs** isolés dans `src/lib/shop/zoom-math.ts` (testés).
- **Sobriété** : contenu monté seulement à l'ouverture, photo `c_limit,w_2000`, voisines préchargées.
- **Vérifié** dans Chromium (ordinateur + tactile) : ouverture, molette, bornes, double-clic, flèches, miniatures, Échap, swipe, pincement, retour de focus. Tests ajoutés : `tests/unit/zoom-math.test.ts`, `tests/unit/product-zoom.test.tsx` (à lancer chez vous : `npm test`).

---

# Rapport des modifications : 18 décembre 2026 — vidéo du coffret : fin du mélange ancienne / nouvelle vidéo

- **Cause probable** : les images portaient toujours les mêmes noms (`0001.webp`…) et vivaient à trois endroits (Cloudinary, son cache de diffusion, `public/scroll` du site). Dès qu'une seule copie périmée restait servie quelque part, elle se mêlait à la nouvelle série ; de plus, au premier échec Cloudinary, le composant lisait toutes les images SUIVANTES sur le site, d'où un mélange possible entre deux sources.
- **Correctif** : dossier versionné `public/scroll/<version>/` (`SEQUENCE_VERSION` dans `src/content/unboxing.ts`, `basePath` en découle) ; une seule source par série, décidée sur la première image (`ScrollUnboxing.tsx`), un seul nouvel essai par image puis saut ; le canvas est effacé avant chaque image.
- **Outils** : `scripts/check-scroll.js` (contrôle en ligne image par image : existence et taille en pixels) ; `--delete-remote` dans `scripts/upload-cloudinary.js` ; `scripts/extract-scroll-frames.sh` exige `OUT_DIR=public/scroll/<version>`.
- **Tests** : `tests/unit/unboxing.test.tsx` mis à jour (dossier versionné, source unique). Non lancés ici (pas de `node_modules`) : `npm test` chez vous.
- Aucune migration, aucune dépendance, aucune variable. Marche à suivre : voir A_LIRE.txt.

---

# Rapport des modifications : 13 décembre 2026 — vidéo du coffret au scroll (nouvelles vidéos, sans noms ni flèches)

Base : **boutique-27.zip**. **Aucune migration, aucune dépendance, aucune variable d'environnement.** Un fichier à supprimer (facultatif) : voir `A_LIRE_fichiers-a-supprimer.txt`.

## Ce qui change
- **Nouvelles images** : les deux vidéos fournies sont découpées à **12 images par seconde** (même réglage que la version précédente, `scripts/extract-scroll-frames.sh`). Portrait : 108 images, 1080 × 1920. Ordinateur : 84 images, 1080 × 608. `public/scroll/manifest.json` donne ces deux nombres au composant.
- **Vidéo paysage recadrée** : le fichier fourni est une vidéo 16:9 posée au milieu d'un cadre vertical 1080 × 1920 (grandes bandes noires en haut et en bas). Le script la recadre sur la bande utile (`LANDSCAPE_CROP=1080:608:0:656`) : les images de l'ordinateur sont donc de vraies images 16:9, sans noir.
- **Fins de vidéo** : la vidéo portrait se terminait par une image noire (retirée automatiquement). La vidéo paysage se terminait par un fondu au noir, précédé d'une main qui passe devant les soins : la séquence s'arrête à 7,0 s (`LANDSCAPE_END=7.0`) pour que le bas du scroll montre le coffret ouvert et les soins bien visibles. Pour garder plus de vidéo : relancer le script avec une autre valeur.
- **Plus de noms ni de flèches** sur la vidéo : `ScrollUnboxing.tsx` ne dessine plus que le canvas (et la consigne « Faites défiler : le coffret s'ouvre », qui s'efface au premier défilement). Retirés : les noms néon, les flèches, les liens vers les fiches Mousse Kinky / Velvet / Brume posés sur la vidéo, le calage des étiquettes au redimensionnement, la « planche » `.unboxing-art`. `src/content/unboxing.ts` ne contient plus que le texte et les réglages de la section ; `src/styles/unboxing.css` est allégé en conséquence. Le reste (épinglage, plein écran, titre, chargement par proximité, « moins d'animations ») est inchangé.
- **Lecture depuis Cloudinary** : les images passent toujours par `cld()` (`meera/public/scroll/portrait|landscape/NNNN`). Nouveau : `?v=` + `UNBOXING.version` (`2026-12-13`) à la fin de chaque adresse. Les images gardent les mêmes noms (0001, 0002…) : sans cela, un visiteur qui a déjà vu l'ancienne vidéo garderait ses anciennes images en cache et verrait un mélange. À la prochaine vidéo, changer cette date dans `src/content/unboxing.ts`.

## À faire chez vous
1. `npm run media:sync -- --include scroll/portrait --include scroll/landscape` : envoie les nouvelles images (elles remplacent les anciennes aux mêmes noms, cache de Cloudinary vidé par l'envoi). **Avant** de déployer : le manifest local (nombre d'images) et Cloudinary doivent être à jour en même temps.
2. Déployer. Une fois les images sur Cloudinary, `public/scroll/portrait` et `public/scroll/landscape` peuvent être retirés du projet (seul `public/scroll/manifest.json` doit rester local) ; les tests le prévoient.
3. `docs/SCROLL-COFFRET.md` (non fourni dans ce zip) décrit encore les étiquettes : à mettre à jour si vous le gardez.

## Vérifications
- Test automatisé `tests/unit/unboxing.test.tsx` réécrit (23 tests, tous réussis) : plus aucune image, aucun lien, aucune étiquette dans le HTML du coffret ; images lues par `cld()` avec `?v=` ; manifest cohérent avec les images (nombre et taille) ; section toujours juste avant les chiffres clés ; épinglage, plein écran et « moins d'animations ».
- Contrôle dans Chromium avec le vrai composant (ordinateur 1440 × 900 ; téléphone 390 × 844 en 2×) : les 84 et 108 images sont demandées à `res.cloudinary.com` avec `?v=2026-12-13`, aucune au site lui-même ; à 0, 10, 25, 50, 75, 90 et 100 % du défilement, l'image affichée est exactement celle attendue ; scène épinglée sur tout l'écran ; mode « moins d'animations » : pas d'épinglage. Non testé : le site complet (base de données), `npm run build`.

---

# Rapport des modifications : 11 décembre 2026 — Duo jaune (photo et contenance 300 ml)

Base : le projet complet du 10 décembre. **Aucune migration, aucune dépendance, aucun fichier à supprimer.**

## Ce qui change
- **Photo du duo** : `public/products/duo-jaune-1.webp` remplacée par la nouvelle photo (Elixir Wunter 50 ml à côté de Mousse Kinky **300 ml**, 864 × 1152). Même nom de fichier, obligatoire : le catalogue et la retouche le cherchent sous ce nom. `duo-jaune-2.webp` (la goutte) ne change pas.
- **Contenance** : la fiche du duo affichait « Contenu : Mousse Kinky (250 ml) + Elixir Wunter (50 ml) » parce que la base en ligne gardait l'ancien texte. Le dossier (`src/content/catalogue.ts`) disait déjà 300 ml ; c'est la base de production qu'il fallait réaligner. La **Gamme Kinks complète** avait le même défaut dans son « Contenu » : elle est réalignée aussi.
- **Poids** : le poids du colis d'un duo est la somme de ses soins : Mousse Kinky 380 g (300 ml, flacon à pompe) + Elixir Wunter 110 g = **490 g** (`src/content/poids.ts`, déjà à jour, aucun changement de code). Un poids saisi à la main dans la fiche produit du back-office l'emporte toujours sur cette estimation : si vous en aviez saisi un pour la Mousse Kinky ou le duo avant le passage à 300 ml, corrigez-le dans l'onglet Produits.

## Comment c'est appliqué en production
- Une **2e retouche unique**, `2026-12-11-duo-jaune-300ml-photo` (`src/lib/shop/catalogue-patches.ts`), réaligne `duo-jaune` et `gamme-kinks-complete` sur le dossier au prochain déploiement de production, puis s'inscrit au journal d'audit et ne se rejoue plus. Même mécanisme que la Mousse Kinky : voir le chapitre précédent.
- Elle réaligne le nom, les textes, les prix, l'ordre et les photos du seed de ces deux offres. **Un prix que la vendeuse aurait retouché sur le duo jaune ou sur la gamme complète est donc remis au prix du dossier, une seule fois** (duo jaune : 10 500 FCFA barré, 10 000 FCFA). Le stock n'est jamais touché. Si la vendeuse a elle-même envoyé la photo du duo depuis le back-office, cette photo est gardée.
- Dans le journal de build Vercel, cherchez : « Retouche « 2026-12-11-duo-jaune-300ml-photo » : appliquée et inscrite au journal ». Sans Cloudinary valide, la photo ne part pas : les textes sont alignés quand même et la retouche est retentée au déploiement suivant. À la main : `npm run db:patch:catalogue`.
- **Le dossier `public/products/` de votre dépôt doit contenir** `duo-jaune-1.webp` (nouvelle), `duo-jaune-2.webp` et `mousse-kinky-1.webp`. Sans eux, l'envoi de la photo échoue.

## Vérifications
- `catalogue-patches` 11/11 (dont : « Contenu » du duo et de la gamme passe à 300 ml, la photo du dossier est enregistrée, le stock reste, le poids du duo vaut 490 g), `shipping-weight` 14/14, `product-sheet` 13/13, `llms-txt` 13/13, `seo-geo-improvements` 13/13.
- Non vérifié ici : l'envoi réel de la photo chez Cloudinary (pas de réseau) ; le rendu de la page en ligne.

---

# Rapport des modifications : projet complet du 10 décembre 2026 — fusion SEO / AEO / GEO

Base : **boutique-20** + MAJ du 10 décembre (4e lot : retouche du catalogue, témoignages, icône Avis) + zip **SEO-AEO-GEO fichiers modifiés**. Ce zip est le **projet complet** (pas un différentiel). **Aucune migration, aucune dépendance, aucun fichier à supprimer.**

## Ce qui est fusionné (détail dans `SEO-AEO-GEO.md`)
- Aperçu de partage (WhatsApp, Instagram, Facebook, X) : carte de marque `/og` en 1200 × 630, carte Twitter, nom du site, langue et adresse de page, sur toutes les pages.
- Données structurées : `OnlineStore` complet (fondatrice, 2024, slogan, logo, zones, réseaux, contact), `Person` (fondatrice), `CollectionPage` + `ItemList` (catégories), fiches produit enrichies. Aucune note, aucun avis ni adresse postale inventés.
- GEO : `/llms-full.txt` (fiches complètes des soins, FAQ, biographie) et renvoi depuis `/llms.txt`.
- Titres (60 caractères au plus) et descriptions (160 au plus) : accueil, À propos, Aide.
- Fichiers nouveaux : `src/lib/shop/social-meta.ts`, `structured-data.ts`, `llms-full-txt.ts`, `src/app/og/route.tsx`, `src/app/llms-full.txt/route.ts`, tests `seo-geo-improvements` et `og-image`, `SEO-AEO-GEO.md`.

## Fusion à la main (le zip SEO venait d'une base plus ancienne)
Reprendre ses fichiers tels quels aurait **supprimé** des travaux récents. Les ajouts SEO ont donc été reportés sur la version actuelle :
- `layout.tsx` : on garde le bouton Avis (`FeedbackFab`) et les feuilles `unboxing.css` / `feedback.css` ; on ajoute seulement l'aperçu de partage par défaut.
- Page d'accueil : on garde le coffret au scroll, les avis clients et leur moyenne ; on ajoute l'aperçu de partage et l'`OnlineStore` complet.
- `llms-txt.ts` : on garde **l'absence de noms de sociétés de livraison** (demande de la cliente) et la mention WhatsApp pour l'international ; on ajoute le lien vers `/llms-full.txt`.
- `tests/unit/llms-txt.test.ts` : on garde les attentes actuelles (frais 6 500 à 12 000 FCFA, aucune société de livraison citée) ; on ajoute le lien `/llms-full.txt` et la correction `/#boutique`.
- Fichiers repris sans changement du zip SEO (identiques à la base ancienne, donc sans risque) : fiche produit, À propos, catégorie, catégories, `seo.ts`. `aide/page.tsx` : fusion automatique propre.

## Vérifications
- Suites passées ici (maquette de test sans réseau) : `llms-txt` 13/13, `seo-geo-improvements` 13/13, `aide-page` 9/9, `catalogue-patches` 9/9, `feedback-fab-icon` 2/2, `legal-pages` 24/24. L'ensemble des tests exécutables ici donne les mêmes résultats que la base d'origine, sauf 3 suites qui passent en plus.
- Les attentes lues dans le code source par les tests `.tsx` (cookies, coffret avant les chiffres clés, pied de page, accordéon de livraison, À propos) ont été revérifiées à la main sur les fichiers fusionnés : toutes tenues.
- **Non exécutés ici** : les tests de rendu `.tsx` et `og-image` (besoin de `next/og` et de React, absents ici). Lancez `npm test` puis `npm run build` chez vous avant de déployer.

## Ce zip ne contient pas
- **`.env`** : clés secrètes, volontairement retiré. Gardez le vôtre.
- `docs/` et `public/` (hormis `public/products/mousse-kinky-1.webp`) : absents de votre zip boutique-20, donc non repris.

---

# Rapport des modifications : MAJ du 10 décembre 2026 (4e lot) — retouche du catalogue en production, témoignages sans arrêt au survol, icône du bouton Avis

Base : **boutique-20**. Zip différentiel : seulement les fichiers touchés, à leurs chemins. **Aucune migration, aucune dépendance, aucun fichier à supprimer.**

## 1. Mousse Kinky en production : la retouche s'applique enfin au déploiement
- **Constat** : le seed de production (`prisma db seed`, lancé par `npm run build:vercel`) réalignait déjà `mousse-kinky` à chaque déploiement, mais (a) un échec d'envoi de la photo chez Cloudinary faisait tomber **toute** la mise à jour, y compris la contenance, et le déploiement continuait quand même (« ATTENTION : le seed a échoué ») ; (b) le réalignement se rejouait à **chaque** déploiement, donc le prix ou le texte retouchés par la vendeuse étaient écrasés.
- **Nouveau** : les **retouches** (`src/lib/shop/catalogue-patches.ts`). Une retouche = « réaligner ces produits sur le dossier, **une seule fois** ». Une fois faite, elle s'inscrit au journal d'audit (`CATALOGUE_PATCH_APPLIED`, `details.patch` = identifiant) et ne se rejoue plus : plus aucun écrasement des prix de la vendeuse. Première retouche : `2026-12-10-mousse-kinky-300ml`.
- **Photo qui ne part pas** : les textes (300 ml…) sont réalignés quand même, les anciennes photos restent, l'échec est écrit en clair dans le journal du déploiement, et la retouche n'est **pas** marquée : elle est retentée au déploiement suivant.
- **Photos de la vendeuse** : si elle a elle-même envoyé la photo de ce produit depuis le back-office, elle est conservée (le texte est réaligné, la photo non).
- **À la main** (sans attendre un déploiement) : `npm run db:patch:catalogue` (simulation : `-- --dry-run`) avec `DATABASE_URL` de production et les trois clés Cloudinary dans `.env.local`.
- **Où vérifier** dans le journal de build Vercel : la ligne « Retouche « 2026-12-10-mousse-kinky-300ml » : appliquée et inscrite au journal ». Si elle manque, chercher plus haut « Seed échoué » (ADMIN_EMAIL / ADMIN_PASSWORD absents, par exemple : le seed s'arrête avant le catalogue) ou « photo NON envoyée ». Rappel : `public/products/mousse-kinky-1.webp` doit être dans le dépôt (même nom que l'ancienne photo, sinon le seed ne la reconnaît pas).
- Pour une prochaine retouche du dossier : ajouter UNE entrée (identifiant nouveau) dans `CATALOGUE_PATCHES`, modifier `src/content/catalogue.ts`, déployer.
- Fichiers : `src/lib/shop/catalogue-patches.ts` (nouveau), `prisma/catalogue-seeder.ts`, `prisma/seed.ts`, `prisma/seed-catalogue.ts`, `package.json` (script `db:patch:catalogue`), `src/lib/constants/audit.ts`. Tests : `tests/unit/catalogue-patches.test.ts` (base simulée : une seule application, stock et autres produits intacts, photo refusée, photo de la vendeuse).

## 2. Témoignages : plus d'arrêt au survol, aucun bouton pause
- Le mur des retours écrits (`VoicesRegion`) et le carrousel des captures (`TestimonialsSlider`) **ne s'arrêtent plus quand la souris les survole**. Ils s'arrêtent toujours : au clavier (focus visible), hors de l'écran, onglet caché ; et n'existent pas si « moins d'animations » est demandé.
- **Aucun bouton pause** n'existait dans cette version (recherche faite dans les composants, les styles et les tests, qui l'interdisent) : rien à retirer. Si vous en voyez un en ligne, c'est une ancienne version encore en cache ou en production.
- Attention accessibilité : sans bouton pause ni arrêt au survol, seul le clavier et « moins d'animations » arrêtent le mouvement.
- Fichiers : `src/components/shop/VoicesRegion.tsx`, `TestimonialsSlider.tsx`. Tests : `testimonial-wall.test.tsx`, `voices-loop.test.tsx`.

## 3. Bouton flottant des avis : bonne icône
- La bulle à **trois points** (qu'on prenait pour Messenger / « fb ») devient une **bulle avec une étoile** : « donner son avis ». Le bouton reste nommé « Donner mon avis » et affiche « Avis » au survol.
- Fichier : `src/components/shop/FeedbackFab.tsx`. Test : `tests/unit/feedback-fab-icon.test.ts`.

## Limites
- Seules les suites sans rendu React tournent ici : `catalogue-patches` (9 tests) et `feedback-fab-icon` (2 tests) passent. Les tests `.tsx` modifiés (`testimonial-wall`, `voices-loop`) n'ont pu être lancés ici : leurs nouvelles vérifications portent sur le code source et ont été rejouées à la main. À lancer chez vous : `npm test`.
- Je n'ai pas accès au journal de build Vercel ni à votre base : la cause exacte du non-passage en production n'est pas observée ; les deux défauts ci-dessus (échec de photo qui bloque tout, rejouée à chaque déploiement) sont corrigés et tracés.

---

# Rapport des modifications : MAJ du 9–10 décembre 2026 (3e lot) — expédition internationale (poids du colis, frais confirmés par la vendeuse, tout par WhatsApp) ; coffret en plein écran ; témoignages en sens contraires ; fusion de vos deux zips (sauvegardes / retours / emojis, puis ticket POS-58 et vente sur place)

Base : **la livraison du 8 décembre (2e lot, témoignages sur deux colonnes)**. Zip différentiel : seulement les fichiers touchés, à leurs chemins. **Une migration** (`20261209000000_parcel_weight`, une colonne facultative), **une dépendance** à installer (`@napi-rs/canvas`, pour le ticket 58 mm de votre zip), rien à supprimer. Détail du flux international : `docs/EXPEDITION-INTERNATIONALE.md`.

## 1. Expédition internationale (décisions du 8 décembre, mises en œuvre)
- **Toute commande hors de Côte d'Ivoire** (Afrique comprise) : la commande est **enregistrée**, puis la cliente est **envoyée sur le WhatsApp de la vendeuse** avec un message prérempli (référence, coordonnées, articles, poids estimé, fourchette, « frais et total à confirmer »). Le paiement en ligne (SasPay) est coupé pour l'international.
- **WhatsApp ET e-mail obligatoires** pour commander (formulaire, contrôle du navigateur et du serveur).
- **Fourchette indicative** annoncée partout : **de 6 500 à 12 000 FCFA jusqu'à 1 kg ; à partir de 12 000 FCFA, selon le poids, au-delà**. Remplace « à partir de 6 000 FCFA » dans le panier, le formulaire, la confirmation, les e-mails, le reçu, les conditions de vente, la politique de confidentialité, la FAQ, la page Aide, `llms.txt` et le back-office (zones de livraison).
- **Poids du colis** : calculé par le serveur (jamais par le navigateur) à partir du **poids saisi dans la fiche produit** (Produits › Poids) ou, à défaut, d'une **estimation** (`src/content/poids.ts`) ; un duo ou la gamme complète pèse la somme de ses soins ; **150 g de carton** par colis. Enregistré sur la commande (`Order.parcelWeightGrams`). Un article sans poids connu rend le colis « à peser » : aucun poids inventé.
- **Abidjan** : le total est précédé de **« environ »** (les frais vont de 1 000 à 2 500 FCFA selon la commune).
- **Back-office** : sur une commande internationale, la fiche montre le pays, la ville, le **poids du colis** et la fourchette ; la section **« Frais d'expédition »** permet à la vendeuse de **saisir le montant confirmé** ; le **total, le reçu et le statut de paiement se recalculent**, l'historique et le journal d'audit gardent la trace. Corrections possibles tant que la commande n'est pas livrée, **sans descendre sous ce qui est déjà encaissé**.
- **Vente sur place** (votre nouvel onglet « Reçu ») : une expédition à l'étranger est saisie avec le **minimum de la grille (6 500 FCFA)**, que la vendeuse corrige ensuite depuis la fiche de la commande.
- **Anciennes commandes** : celles enregistrées à 6 000 FCFA gardent leur affichage « à partir de 6 000 FCFA » (rien n'est modifié en base).
- Fichiers principaux : `src/content/livraison.ts`, `src/content/poids.ts`, `src/lib/shop/shipping-weight.ts`, `order-message.ts`, `whatsapp.ts`, `online-payment.ts`, `order-admin.ts`, `src/server/services/orders.service.ts`, `quote.service.ts`, `orders-admin.service.ts`, `src/app/api/v1/admin/orders/[id]/delivery-fee/route.ts`, `CartModal.tsx`, `CheckoutForm.tsx`, `OrderSummary.tsx`, `OrderSideForms.tsx`, `DeliveryZonesManager.tsx`, `commandes/[id]/page.tsx`.

## 2. Coffret au scroll : plein écran sur ordinateur et téléphone
- La vidéo du coffret occupe **tout l'écran** (cadre « cover », hauteur dynamique du téléphone), avec les noms des produits repositionnés pour rester dans le cadre visible (`fitLabels`). Détail et réglages : `docs/SCROLL-COFFRET.md`.
- ⚠️ Les images actuelles font 640 × 360 (16/9) et 360 × 640 (9/16) : agrandies en plein écran, elles paraissent un peu douces. Des images plus grandes (1280 × 720 et 720 × 1280) règlent cela sans toucher au code.

## 3. Témoignages sur ordinateur : colonnes en sens contraires
- La colonne de gauche et celle de droite vont **dans des sens opposés** et **s'inversent selon le sens du défilement** ; téléphone inchangé. Réglage : `laneSign` dans `src/lib/shop/kinetic-loop.ts` ; description dans `docs/TEMOIGNAGES.md`.

## 4. Fusion de vos deux zips
- **Sauvegardes Neon, retours clients, emojis du classement** (zip du 8 décembre) : fusionnés avec mon travail ; quelques corrections de compatibilité (ordre du coffret avant les chiffres clés, tests de route qui rechargent les modules, tests dont les libellés avaient changé).
- **Ticket POS-58 et vente sur place** (zip du 10 décembre, 62 fichiers) : fusionné. Conflits résolus à la main sur 6 fichiers (`unboxing.ts`, `email-templates.ts`, `orders.service.ts`, `receipt-ticket.ts`, `legal-pages.test.ts`, `llms-txt.test.ts`), en gardant **vos** changements (ticket PNG, onglet Reçu, menu mobile du back-office, logos cliquables, plus aucun nom de transporteur, Mousse Kinky 300 ml) et **les miens** (international). Le ticket du reçu affiche aussi le poids du colis pour une expédition internationale.
- Deux tests de votre zip réparés : celui des étapes numérotées du courriel (le texte compte **trois** étapes, le test en attendait quatre) et celui des notifications (un simulacre d'échec de l'image du ticket fuyait d'un test à l'autre).
- Poids estimé de la **Mousse Kinky passé à 380 g** (300 ml au lieu de 250 ml).

## À faire chez vous (dans cet ordre)
1. Extraire le zip par-dessus le projet.
2. `npm install` : ajoute `@napi-rs/canvas` (ticket 58 mm). Le fichier `package-lock.json` n'est pas dans le zip : c'est votre `npm install` qui le met à jour.
3. `npx prisma migrate deploy` (migration `20261209000000_parcel_weight`, colonne facultative ; rien n'est supprimé), puis `npx prisma generate`.
4. `npm run db:seed:catalogue -- --sync` (comme indiqué dans votre zip : photo et contenance 300 ml de la Mousse Kinky).
5. `npm run typecheck`, `npm test`, `npm run build`.
6. **Peser les six soins emballés** et saisir les poids dans Produits › Poids (les estimations de `poids.ts` sont à confirmer).
7. Variables d'environnement : ce lot n'en ajoute aucune. Celles de votre zip du 8 décembre (`BACKUP_ENCRYPTION_KEY`, facultatif `BACKUP_EMAIL_COPY_TO`, `NEXT_PUBLIC_FEEDBACK_ENABLED`) sont décrites dans `.env.example`, qui est dans le zip.

## Vérifié, et ce qui ne l'est pas
- Suite de tests complète comparée à la base : **aucun nouvel échec** ; tests ajoutés ou mis à jour pour le flux international, le poids (`shipping-weight.test.ts`), les frais saisis par la vendeuse (schéma, route, service) et les textes. Les tests de services qui dépendent de Prisma ont été exécutés avec un faux client Prisma (le vrai client ne peut pas être généré ici).
- **Non testé ici** : base de données réelle et migration, navigateur sur le panier / le formulaire / la fiche commande (vérifiés par rendu serveur et tests, pas à l'écran), envoi réel des e-mails (Resend), WhatsApp, déploiement Vercel, rendu du ticket sur l'imprimante. Rien n'est déployé.
- Échecs déjà présents dans votre base, sans rapport avec ce lot : `catalogue.test` (photo `elixir-wunter-1.webp` absente du dossier), `llms-txt` (liens absolus selon l'environnement), `showcase.test`, `order-message` (la note du client à plusieurs lignes est séparée par une virgule).
- À savoir : la cliente ne reçoit **pas** d'e-mail automatique quand la vendeuse confirme les frais (la suite se passe sur WhatsApp) ; `LEGAL_LAST_UPDATED` (« 5 décembre 2026 ») n'a pas été changé : à vous de décider si la date des pages légales doit bouger ; `public/loader/mousse-kinky.webp` et `public/about/mousse-kinky-sans-fond.webp` montrent encore l'ancienne étiquette 250 ml.

---

# Rapport des modifications : MAJ du 8 décembre 2026 (2e lot) — témoignages sur ordinateur en deux colonnes avec l'affiche fixe au milieu ; « Brume » rapproché du flacon dans le coffret ; trait orange du scroll retiré

Base : **la livraison du 8 décembre (témoignages en boucle)**. Zip différentiel : seulement les fichiers touchés, à leurs chemins. **Aucune migration, aucune dépendance ajoutée, rien à supprimer, rien à envoyer sur Cloudinary.**

## 1. Témoignages sur ordinateur : deux colonnes, l'affiche reste fixe au milieu
- **Ordinateur (≥ 900 px)** : il n'y a plus que **deux colonnes qui tournent** (gauche et droite) ; **l'affiche des soins ne bouge plus** : elle est posée **fixe au milieu**, centrée dans la fenêtre. Les retours de l'ancienne colonne du milieu sont **répartis dans les deux colonnes** (un retour après l'autre : le plus récent en haut à gauche, le suivant en haut à droite…).
- **Sens** : voir le chapitre « 3e lot » plus haut (les deux colonnes vont désormais en **sens contraires**). Réglage : `laneSign` dans `src/lib/shop/kinetic-loop.ts`.
- **Téléphone : rien ne change** (trois lignes horizontales, la ligne du milieu à contre-sens, pas d'affiche). Mesuré : **[+35, −35, +35] px/s** au repos, sens inversé quand on remonte.
- Le fondu en haut et en bas ne touche plus que les colonnes : **l'affiche reste entière**. Avec « Réduire les animations » : deux colonnes et l'affiche, à l'arrêt, sans aucune boucle.
- Le nombre de pistes est choisi **dans le navigateur** (il sait si l'écran est un ordinateur) : le HTML du serveur garde la mise en page sûre à trois pistes, avec chaque retour **une seule fois** ; sur ordinateur, la page passe à deux colonnes aussitôt après le chargement (la section est bien plus bas dans la page : rien ne se voit). Sans JavaScript sur ordinateur : trois colonnes de retours, sans l'affiche.
- Fichiers : `src/components/shop/VoicesRegion.tsx` (nombre de pistes, affiche à part), `ClientFeedback.tsx`, `src/lib/shop/kinetic-loop.ts` (`laneSign` accepte le nombre de pistes ; la valeur par défaut, 3, garde le téléphone tel quel), `src/styles/testimonials.css` (`data-lanes`). Détail : `docs/TEMOIGNAGES.md`.
- Au passage : **coquille corrigée** dans le texte alternatif de l'affiche et les docs : « Elixir **Wunter** » (et non « Winter »). ⚠️ L'**image** de l'affiche elle-même (fournie par la marque) porte « ELIXIR WINTER » sur le flacon : à faire corriger par la marque si ce n'est pas voulu, puis remplacer `public/stage/affiche-soins.webp`.

## 2. Coffret au scroll : « Brume » et sa flèche près du flacon (ordinateur)
- Le nom **Brume** et sa flèche étaient trop loin du flacon (coin bas-droit du cadre). Nouvelle position (`landscape` de `brume` dans `src/content/unboxing.ts`) : nom à x 80 % / y 89 % (avant 87 / 88), flèche à x 77 % / y 71 % (avant 83 / 69), comme Velvet par rapport à son pot. **Téléphone inchangé.**
- Si vous voulez la rapprocher ou l'éloigner encore : les deux chiffres `x` et `y` de cette ligne (en % du cadre).

## 3. Trait orange du scroll retiré (ordinateur et téléphone)
- La ligne orange en bas du cadre du coffret (barre de progression du scroll) n'existe plus : ni dans la page, ni dans la feuille de style, ni dans le composant (`ScrollUnboxing.tsx`, `unboxing.css`). Rien d'autre n'a changé dans le comportement du coffret.

## À faire chez vous
1. Extraire le zip par-dessus le projet.
2. `npm run typecheck`, `npm run build` (rien d'autre : pas de migration, pas d'envoi d'images).

## Vérifié
- Dans un vrai navigateur (Chromium, page de contrôle sans base de données) : ordinateur 1 440 x 900 : **deux colonnes + affiche** (affiche à 379 px du bord gauche de la fenêtre, **décalage identique à 0,1 px près pendant la boucle**), pause au survol (−1 px/s) et reprise à la sortie ; « Réduire les animations » : deux colonnes et l'affiche, aucun mouvement. Téléphone 390 x 844 : **trois lignes, affiche non affichée**. Coffret : **0 trait de progression** dans la page, nom Brume mesuré à x 80 % / y 89 % du cadre ; captures avant/après contrôlées à l'œil. Aucune erreur de console, aucune erreur d'hydratation.
- Tests : `kinetic-loop.test.ts`, `voices-loop.test.tsx` et `unboxing.test.tsx` mis à jour. Suite complète comparée à la base : voir le message de livraison.
- Non testé ici : l'affichage depuis Cloudinary (pas d'accès réseau) ; ce lot n'en dépend pas.

---

# Rapport des modifications : MAJ du 8 décembre 2026 — témoignages en boucle cinétique (colonnes sur ordinateur, lignes sur téléphone) avec l'affiche des soins ; chiffres clés centrés dans leur colonne sur ordinateur

Base : **la livraison du 7 décembre** (boutique-23.zip + coffret). Zip différentiel : seulement les fichiers touchés, à leurs chemins. **Aucune migration, aucune dépendance ajoutée, rien à supprimer, rien à envoyer sur Cloudinary** (la nouvelle image est locale).

## 1. Témoignages : boucle cinétique liée au défilement (Lenis)
- **Ordinateur** : trois colonnes verticales qui tournent en boucle sans fin. Page défilée vers le **haut** : colonnes de gauche et de droite **vers le haut**, colonne du milieu **vers le bas**. Page défilée vers le **bas** : les trois **inversent**. Au repos, elles continuent doucement dans le dernier sens ; elles accélèrent avec la vitesse du défilement ; un changement de sens ralentit puis repart, sans à-coup.
- **Téléphone** : trois **lignes horizontales**, même fonctionnement, **sans l'affiche** au milieu (pour rester lisible et fluide sur petit écran).
- **L'affiche** (image 2 : les soins Elixir Wunter, Mousse Kinky et Fluffy Kinks dans deux mains) **tourne dans la colonne du milieu**, entre les retours. Fichier : `public/stage/affiche-soins.webp` (900 x 1120, ~90 Ko), **local** : pas de `media:sync`.
- **Pause** : souris sur les retours, bouton « Mettre en pause / Lecture », clavier dans la zone, zone hors écran, onglet caché. Avec **« Réduire les animations »** : aucune boucle, la mise en page reste fixe.
- Le HTML du serveur contient chaque retour **une seule fois** (référencement et lecteurs d'écran) ; les copies de la boucle naissent dans le navigateur.
- Fichiers : `src/lib/shop/kinetic-loop.ts` (calculs), `src/components/shop/VoicesRegion.tsx` (boucle), `VoiceCard.tsx` (carte), `ClientFeedback.tsx`, `src/content/retours.ts` (`VOICES_POSTER`), `LandingSections.tsx` (libellés du bouton), `src/styles/testimonials.css`. Détail : `docs/TEMOIGNAGES.md`.
- **Lecture de votre consigne** : « défiler vers le haut » = la page remonte. Si vous vouliez l'inverse, un seul endroit à changer : `laneSign` dans `src/lib/shop/kinetic-loop.ts` (échanger `1` et `-1`).
- `src/components/shop/useAutoSlide.ts` (ancien défilement automatique des retours) n'est plus utilisé ; laissé en place.

## 2. Chiffres clés sur ordinateur : centrés dans la colonne de droite
- Chaque bloc (« 50+ », anneau 98 %, globe, « environ 1 000 FCFA ») et sa légende sont **centrés dans la colonne de droite** (avant : alignés à gauche). Le titre et le texte d'introduction restent à gauche. Même règle sur téléphone (`src/styles/stage.css`).

## À faire chez vous
1. Extraire le zip par-dessus le projet.
2. `npm run typecheck`, `npm run build` (rien d'autre : pas de migration, pas d'envoi d'images).

## Vérifié
- Dans un vrai navigateur (Chromium) : ordinateur 1440 x 900 : 3 colonnes, deux copies par colonne, affiche dans la colonne du milieu ; vitesses mesurées par colonne : page vers le bas **[+188, −188, +188] px/s** (gauche/droite descendent, milieu monte), page vers le haut **[−182, +182, −182] px/s** (gauche/droite montent, milieu descend) ; pause au survol, reprise à la sortie ; bouton Pause/Lecture ; aucun saut au raccord ; aucune erreur. Mobile 390 x 844 : 3 lignes qui défilent côte à côte dans les mêmes sens, affiche absente. « Réduire les animations » : aucun mouvement. Chiffres clés : centre de chaque bloc = centre de la colonne (écart 0 px) à 1100, 1440 et 1920 px, aucun débordement.
- Tests : `kinetic-loop.test.ts` (15) et `voices-loop.test.tsx` (13) ajoutés ; `testimonial-wall`, `trust-mobile-approx` et `client-feedback` mis à jour. Suite complète comparée à la base : **0 nouvel échec** (les échecs restants existaient déjà : images, polices et modèles 3D absents du zip, client Prisma non généré). Typage : mêmes 270 erreurs qu'avant (client Prisma), aucune dans les fichiers touchés.
- Non testé ici : l'affichage depuis Cloudinary (pas d'accès réseau) ; ce lot n'en dépend pas.

---

# Rapport des modifications : MAJ du 7 décembre 2026 — vidéo du coffret refaite avec noms et flèches de la marque, avant les chiffres clés ; chiffres clés centrés sur téléphone ; « environ » devant les frais de livraison

Base : **boutique-23.zip**, tel que reçu (le scroll-driven y est lu depuis Cloudinary). Zip différentiel : seulement les fichiers touchés, à leurs chemins. **Aucune migration, aucun fichier à supprimer, aucune dépendance ajoutée.** Fusionné sur boutique-23 : les images de la séquence sont donc au chemin `public/scroll/{portrait,landscape}` et lues par `cld()`.

## 1. Vidéo scroll-driven refaite avec les deux nouvelles vidéos
- Les deux vidéos (16:9 640 x 360 et 9:16 360 x 640, 10 s) sont découpées en 120 images WebP chacune (12 i/s), `public/scroll/portrait`, `public/scroll/landscape`, `manifest.json` inchangé (mêmes nombres et mêmes tailles). **Ces 240 fichiers remplacent les anciens aux mêmes noms : à renvoyer sur Cloudinary** (voir plus bas).

## 2. Vos noms et flèches posés par-dessus les produits, à la place des cartes génériques
- Les trois dessins (MOUSSE KINKY, VELVET, BRUME) sont détourés à partir de votre image : le nom et la flèche sont séparés, fond transparent, `public/scroll/etiquettes/<soin>-nom.webp` et `-fleche.webp`.
- Une fois le coffret ouvert, le nom de chaque soin apparaît sur la vidéo, puis sa flèche, qui pointe vers le bon flacon. Position, taille et rotation réglées séparément pour l'ordinateur et pour le téléphone (`src/content/unboxing.ts`). Le nom est un lien vers la fiche produit ; la flèche ne bloque aucun clic.
- Les cartes génériques et le décor de secours sont supprimés.

## 3. Pendant le chargement : rien n'est dessiné
- Tant que la première image n'est pas arrivée, la scène est transparente : l'espace reste vide. Elle apparaît en fondu avec la première image. Si l'image ne vient jamais, la section est masquée.

## 4. La vidéo passe AVANT les chiffres clés
- Ordre de la landing : héros → bandeau → **coffret** → chiffres clés → guide → boutique (`src/app/(boutique)/page.tsx`).

## 5. Chiffres clés sur téléphone : tout est centré
- Sous 900 px (une seule colonne) : « 50+ », l'anneau 99 %, le globe, le tarif et leurs légendes sont centrés. Le titre et le texte d'introduction restent à gauche, l'ordinateur ne change pas (`src/styles/stage.css`).

## 6. « environ » devant les prix de livraison estimés
- Tuile des chiffres clés : « **environ** 1 000 FCFA » (le mot vient de `DELIVERY_FEE_APPROX` dans `src/content/livraison.ts`, le montant de la table des frais ; le compteur défile toujours jusqu'au tarif).
- Panier : l'international (simple minimum, selon le poids) s'écrit « environ … ». Abidjan garde sa fourchette « de 1 000 à 2 500 FCFA » et l'intérieur du pays son tarif fixe : une fourchette dit déjà que le prix n'est pas arrêté.

## À faire chez vous
1. Extraire le zip par-dessus le projet.
2. Envoyer les nouvelles images et les étiquettes : `npm run media:sync -- --include scroll/portrait --include scroll/landscape --include scroll/etiquettes`. Sans l'envoi des étiquettes, les noms et flèches n'apparaissent pas. Les navigateurs qui avaient les anciennes images demandent un rechargement forcé (Ctrl+Maj+R).
3. `npx prisma generate`, `npm run typecheck`, `npm run build`.

## Vérifié
- Dans un vrai navigateur (Chromium) : ordinateur 1440 x 900 et mobile 390 x 844 : espace vide pendant le chargement (première image retenue volontairement), noms puis flèches dans l'ordre Mousse, Velvet, Brume, les trois liens cliquables, chiffres clés centrés sur mobile (centre du visuel et de la légende à l'axe de l'écran) et alignés à gauche sur ordinateur, « environ 1 000 FCFA » affiché après le compteur.
- Tests : `tests/unit/unboxing.test.tsx` réécrit (23) et `tests/unit/trust-mobile-approx.test.tsx` (11) : passent. Suite complète comparée à boutique-23 : **0 nouvel échec** (les échecs restants existaient déjà : images, polices et modèles 3D absents du zip, client Prisma non généré, tests de la section chiffres clés qui cherchent encore `<Trust>` à l'intérieur de `<Why>`). Typage : 0 nouvelle erreur.
- Non testé ici : l'affichage depuis Cloudinary (pas d'accès réseau) ; les URL sont couvertes par un test (`cld()`), le rendu navigateur l'a été avec les fichiers locaux.
- Dans votre `.env`, `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` est défini : en local, les images viennent donc de Cloudinary tant qu'elles n'y sont pas.

---

# Rapport des modifications : MAJ du 6 décembre 2026 — coffret au scroll qui s'affiche, liens du menu qui ne naviguaient qu'un clic sur deux, nettoyage des commandes de test

Base : **7d4dafc3-boutique.zip**, tel que reçu. Zip différentiel : seulement les fichiers touchés, à leurs chemins. **Aucune migration, aucun fichier à supprimer, aucune dépendance ajoutée.**

## 1. La vidéo « scroll driven » ne s'affichait pas sur la landing
- **Cause** : `src/components/shop/ScrollUnboxing.tsx` et `src/styles/unboxing.css` n'étaient PAS dans l'archive (alors que `docs/SCROLL-COFFRET.md` les décrivait) et rien ne les branchait dans `page.tsx` ni dans `(boutique)/layout.tsx`. Les 2 x 120 images WebP et `manifest.json` de `public/scroll/meera-kinks/` étaient bien là.
- **Correction** : composant et feuille de style créés ; `<ScrollUnboxing />` ajouté dans `page.tsx` juste après `<Why />` ; `import '@/styles/unboxing.css'` ajouté au layout ; `src/content/unboxing.ts` complété (`titleGhost`, slugs des 3 soins, tailles).
- **Fonctionnement** : scène épinglée en `position: sticky` (pas de GSAP : rien à enregistrer, compatible Lenis), 4 écrans de défilement, images dessinées sur un canvas (format qui suit l'orientation, chargement par proximité), cartes MOUSSE KINKY / BRUME / VELVET (liens vers leurs fiches) qui apparaissent à 50 %, 62 % et 74 %. Sans image : décor CSS de secours. « Moins d'animations » : pas d'épinglage, coffret ouvert, cartes visibles.
- **Vérifié dans un vrai navigateur (Chromium)** : scène épinglée (haut de scène à 0 sur toute la durée), images qui changent avec le défilement, cartes aux bons seuils, ordinateur 1440x900, mobile 390x844 et mouvement réduit. 
- **Limite** : les images font 640 x 360 (vidéo 360p) : un peu molles sur grand écran. Pour plus de netteté, ré-extraire la 16:9 en 720p ou plus avec `scripts/extract-scroll-frames.sh` (voir `docs/SCROLL-COFFRET.md`).

## 2. Menu (tiroir) : Boutique, Contact, Notre histoire ne naviguaient qu'un clic sur deux
- **Cause** : le clic sur un lien du menu appelait `close`, qui fait `history.back()` (asynchrone) pendant que le routeur lançait sa propre navigation : les deux s'annulaient selon le timing. Reproduit dans un vrai navigateur : depuis l'accueil, Boutique et Contact fermaient le menu sans rien faire, et les clics suivants dépendaient de l'historique. Le même défaut existait dans le panier et la commande (« Découvrir la boutique », « Continuer mes achats », nom d'un produit, « En savoir plus »).
- **Correction** : `useModal` expose `leave` (retire l'ancre sur place, sans reculer, + `replace`) ; `MenuModal`, `CartModal`, `CheckoutModal` et `DeliveryInfo` l'utilisent. `PageTransition` remplace l'entrée `#menu` au lieu d'en ajouter une : « Retour » ne rouvre plus le menu.
- **Vérifié dans un vrai navigateur** (ordinateur, mobile, mouvement réduit) : 8 clics d'affilée Boutique / Contact / Notre histoire / Collections tombent tous au bon endroit, avec ou sans la transition de page ; « Retour » revient à la page précédente menu fermé ; « Découvrir la boutique » du panier vide mène à `/#boutique`.
- **Règle à retenir** : ne jamais mettre `onClick={close}` sur un `<Link>` d'un modal ; utiliser `{...leave}` (test `tests/unit/modal-links.test.ts`).

## 3. Supprimer les commandes de test dans Neon : `scripts/purge-orders.ts`
Je n'ai pas accès à Neon depuis mon environnement : rien n'a été supprimé. Le script se lance chez vous.
1. **Faire d'abord une branche Neon (ou une sauvegarde)**, voir `docs/SAUVEGARDES-NEON.md`.
2. **Aperçu, sans rien écrire** : `npx tsx scripts/purge-orders.ts` (base visée, liste des commandes avec nom et téléphone masqués, nombre de lignes touchées). Préférez l'URL directe : `--url "<DIRECT_URL>"`.
3. **Suppression** (une seule transaction, tout ou rien) : `npx tsx scripts/purge-orders.ts --yes`.
- Si des commandes de test ont un paiement ou un reçu enregistré, le script s'arrête (code 2) par prudence : relancer avec `--include-paid`. Pour garder de vraies commandes récentes : `--before 2026-12-01`. `--keep-customers` garde les fiches clients.
- Supprimé : commandes, lignes, paiements, tentatives de paiement en ligne, reçus, historique de statuts, e-mails liés, puis les clients restés sans commande. **Le stock retiré par ces commandes est remis en rayon** (mêmes règles que l'annulation ; duos et gamme = un exemplaire de chaque soin). Non touchés : produits, réglages, journal d'audit, statistiques de visite, abonnés, joueurs du jeu.
- **Sécurité** : le `.env` contenu dans le zip partagé porte les identifiants Neon. Changer le mot de passe du rôle Neon et le mettre à jour dans Vercel et dans votre `.env` local.

## Tests
`tests/unit/unboxing.test.tsx` (9) et `tests/unit/modal-links.test.ts` (7) : nouveaux, passent. Suite complète comparée à l'archive d'origine : **0 nouvel échec**. 37 tests échouaient DÉJÀ dans l'archive reçue et échouent toujours (par ex. `trust-and-smash-layout.test.tsx`, qui attend un autre ordre de sections) : à traiter séparément.
`prisma generate` n'a pas pu tourner ici (pas d'accès au réseau) : lancer chez vous `npx prisma generate`, `npm run typecheck`, `npm run build`. `scripts/purge-orders.ts` n'a donc été relu qu'à l'œil pour l'API Prisma.
Note : `public/fonts` (Poppins, Modak) est absent du zip reçu ; ne pas écraser votre dossier de polices avec ce zip.

---

# Rapport des modifications : FUSION dans boutique-13 (6 décembre 2026) — emoji de paiement, « prochain mouvement », demande de réception, selects habillés (sans le rappel de paiement à 2 h)

Base : **boutique-13.zip**, tel que reçu. Fusionné dedans : **boutique-MAJ-2026-12-06-paiement.zip** (zip différentiel, 33 fichiers, fait sur l'ancienne base `boutique.zip`, donc sans les quartiers de boutique-13), **moins sa partie « paiement non reçu »**, retirée à ta demande (plan Vercel Hobby). **Rien à migrer, aucun fichier à supprimer** : redéployer suffit.

## Ce qui est repris
- **Back-office, paiement** : emoji devant le statut de paiement (⏳ attente, 💰 payé : acompte, partiel ou intégral, ❌ annulé, 💸 remboursé). `PAYMENT_STATUS_EMOJI` dans `order-status.ts`, `OrderBadges.tsx`, styles dans `admin.css`.
- **« Prochain mouvement »** devant les badges de statut : liste des commandes, tableau de bord, fiche commande, fiche client, recherche (`order-next-move.ts`, composant `NextMove`). Rien n'est affiché quand la commande est terminée.
- **Demande de réception** : une fois la commande partie (statut « expédiée »), la fiche commande propose « Demander par WhatsApp » et « Demander par e-mail » avec un message déjà rédigé (absent si le client est anonymisé), puis la vendeuse confirme la livraison sur le site. La confirmation « livrée » rappelle de s'assurer que le client a bien reçu.
- **Boutique** : tous les `<select>` habillés en CSS (flèche maison, liste ouverte aux couleurs de la boutique, choix d'option de la fiche produit) dans `ui.css`.
- **Tests** : `order-next-move.test.ts` et `select-style.test.ts` (nouveaux).

## Retiré du zip (« paiement non reçu »)
Rappel e-mail au client 2 h après la commande, puis annulation automatique 30 min plus tard. Ne sont PAS dans boutique-14 : la route `api/cron/unpaid-orders`, les trois fichiers `payment-deadline*` (délais, calculs, service), la migration `20261206000000_payment_deadline` (deux valeurs d'enum `EmailType`), l'étape correspondante de la tâche quotidienne, les deux e-mails (`email-templates.ts`, `notifications.service.ts`), l'annulation « par le système » de `orders-admin.service.ts`, la ligne du `README.md`, l'entrée de `vercel.json` et les 5 fichiers de tests qui s'y rapportent. Ces fichiers sont revenus à l'état exact de boutique-13.
- **Pourquoi** : la tâche passait toutes les 10 minutes, ce que le plan Hobby refuse. Le rattrapage quotidien seul aurait été presque inopérant : une commande de plus de 12 h jamais relancée n'était ni relancée ni annulée, donc une commande passée à 14 h, vue à 6 h le lendemain, aurait été ignorée.
- **Conséquence** : une commande dont le paiement n'arrive pas reste « en attente » jusqu'à ce que la vendeuse la relance ou l'annule elle-même (le « prochain mouvement » le lui indique).
- **Si cette migration avait déjà été appliquée sur une base** : sans effet, les deux valeurs d'enum restent inutilisées. Rien à défaire.
- **Pour la remettre un jour** (plan Pro, ou planificateur externe qui appelle la route toutes les 10 minutes avec `Authorization: Bearer <CRON_SECRET>`) : redemander le zip paiement d'origine, qui contient tout.

## Méthode de fusion
Les fichiers repris ont été comparés un par un à boutique-13 : toute différence vient du zip paiement, rien de boutique-13 n'est perdu, et aucun fichier lié aux quartiers, à l'expédition internationale ou aux moyens de paiement n'est touché. `A_LIRE.txt` : nouvelle entrée en tête. Vérification faite ici : les imports des fichiers repris pointent tous vers des fichiers et des exports qui existent. **Non lancés** (pas de `node_modules` ni de réseau ici) : `npm run typecheck`, `npm test`, `npm run build`.

---

# Rapport des modifications : FUSION dans boutique-12 (6 décembre 2026) — quartiers, frais internationaux, moyens de paiement

Base : **boutique-12.zip** (le plus gros zip, version de référence), tel que reçu. Fusionné dedans : **boutique-maj-livraison-whatsapp** (nouvelle version, 45 fichiers, qui remplace celle déjà fusionnée plus bas). **À appliquer : `npx prisma migrate deploy` (migration `20261206000000_quartiers`), puis `npx prisma generate`, puis déploiement.** Aucun fichier à supprimer.

Le petit zip avait été fait sur l'ancien contact (au choix « WhatsApp ou e-mail ») ; boutique-12 l'a remplacé par deux champs obligatoires. Les fichiers touchés des deux côtés ont donc été fusionnés à la main, **boutique-12 l'emportant sur tout ce qui touche au contact et à la mise en page**.

## Repris du petit zip
- **Quartiers par commune** : nouveau modèle `Neighborhood` + `Order.neighborhoodId` (migration, `schema.prisma`, `seed.ts`), liste de départ `src/content/quartiers.ts` (157 quartiers, 15 communes), sélecteur « Quartier » du formulaire (avec « Autre » : le texte saisi est gardé, jamais public tant que la vendeuse ne l'a pas validé), validation serveur (`neighborhoods.service.ts`, routes `api/v1/admin/neighborhoods`), gestion dans l'admin Livraison (`NeighborhoodsManager`). Williamsville et Abatta ne sont plus des communes ; Brodofoumé est ajoutée.
- **Adresse** : obligatoire seulement si aucun quartier de la liste n'est choisi (`order.schema.ts`, `checkout-form.ts`, `orders.service.ts` : l'adresse figée sur la commande est le nom du quartier choisi, ou la saisie).
- **Expédition internationale** : « à partir de 6 000 FCFA, selon le poids » (n'est plus un forfait) : choix de zone, grille, accordéon, aide, FAQ, CGV, `llms.txt`, admin Livraison, reçus, e-mails et message WhatsApp (tous passent par `deliveryFeeText`). Un montant différent fixé par l'équipe s'écrit tel quel.
- **Moyens de paiement** : texte unique `PAYMENT_METHODS_TEXT` (SasPay en Côte d'Ivoire et en Afrique ; TapTap Send ou autre moyen proposé hors d'Afrique ; pas de carte bancaire) dans la FAQ, les CGV et l'accordéon ; `ORDER_NOTICE_OUTSIDE` (e-mails, reçus, `llms.txt`) remplace « Wave (ou TapTapSend) au numéro communiqué ». Politique de confidentialité : SasPay ajouté, « TapTap Send » orthographié ainsi (**à faire relire**).

## Conservé de boutique-12 (non repris du petit zip)
- Contact en **deux champs obligatoires** (numéro WhatsApp + e-mail) : le choix « WhatsApp ou e-mail », `contactChannel` et ses textes (confirmation, aide, FAQ, CGV, confidentialité, « Et maintenant ? ») ne sont pas repris.
- Pied collant du formulaire, bloc « Livraison » de la confirmation, « Total estimé » à Abidjan, logo de l'en-tête du modal, barre de défilement du panier.
- L'API des frais de `livraison.ts` : `deliveryFeeRange` renvoie `{ min, max }` (ou `null`), comme l'attendent `CartModal` et `OrderSummary` ; le petit zip la redéfinissait en texte. Le plafond reste `DELIVERY_FEE_MAX` (et non `DELIVERY_FEE_CEILING`). Ajouts : `DELIVERY_FEE_DEPENDS_ON` (« la commune » / « le poids »), `PAYMENT_METHODS_TEXT`, `CHECKOUT_ADDRESS`.

## Tests
- Mis à jour : `delivery-fees`, `aide-page`, `legal-pages`, `llms-txt`, `shop-content`, `checkout-render` (+ bloc « quartier de la commune »). Nouveau : `neighborhoods.test.ts` (adapté au contact de boutique-12 : numéro **et** e-mail).
- Suite complète, client Prisma **simulé** (la génération du vrai client n'est pas possible dans l'environnement de fusion) : **boutique-12 : 2 493 réussis, 59 échecs ; fusion : 2 514 réussis, 59 échecs, les mêmes**. Aucun nouvel échec. Les 59 existaient déjà dans boutique-12 (dossier `public/` absent, tests périmés).
- `tsc` : 7 erreurs de plus que boutique-12, toutes dues au client Prisma non généré (« no exported member », types implicites) ; à confirmer par `npm run typecheck` après `npx prisma generate`.
- **Non fait ici** : migration rejouée sur Postgres, rendu dans un navigateur. À passer : `npm ci && npx prisma migrate deploy && npx prisma generate && npm run typecheck && npm test && npm run build`, puis à regarder à l'écran (sélecteur Quartier avec « Autre », admin Livraison).

## Points à décider
- **« Total estimé » à l'international** : le total compte 6 000 FCFA (le minimum) mais s'écrit encore « Total » (seul Abidjan passe en « Total estimé »). Si le poids coûte plus, un complément est à encaisser (paiement « solde » côté admin). Étendre « Total estimé » à l'international se fait dans `OrderSummary.tsx`.
- **Frais exacts par commune** : le total d'une commande à Abidjan utilise encore le minimum (1 000 FCFA) ; la grille se contredit (« minimum 1 500 hors Yopougon » dans le texte, 2 000 dans le tableau).
- Libellé « Expédition internationale (Afrique et Europe) » : à revoir (hors Afrique = aussi Amérique, Asie…).
- Date « dernière mise à jour » des pages légales (`LEGAL_LAST_UPDATED`, 5 décembre 2026) : inchangée alors que les CGV et la confidentialité ont changé (paiements).
- **Sécurité** : boutique-12.zip contenait un fichier `.env` (adresses de base de données avec identifiants, clé API SasPay, réglages d'accès admin). Il n'est **pas repris** dans boutique-13 (le MANIFEST et le `.gitignore` l'excluent) : garder votre `.env` local. Si ce zip a circulé ou été déposé ailleurs (y compris dans une conversation), changer le mot de passe Neon, la clé SasPay et `ADMIN_PASSWORD`. Un fichier parasite `jjé` (commandes git collées, deux entrées identiques dans le zip) n'est pas repris non plus.

---

# Rapport des modifications : landing (chiffres clés avant le guide, textes larges) + commande (UI/UX) + barres de défilement (6 décembre 2026)

Base : **boutique.zip** tel que reçu. Aucune migration, aucune dépendance, aucun fichier à supprimer. **Fait à partir de la lecture du code ; non lancé ni testé dans un navigateur** (pas de `node_modules` ni de réseau ici) : à passer par `npm run typecheck && npm test && npm run build`, puis à regarder à l'écran (ordinateur + téléphone).

## 1. Landing
- **Chiffres clés avant le guide.** Le bloc « La confiance se tisse avec le temps » sort de la section guide : c'est maintenant sa propre section (`Trust`, `id="chiffres-cles"`, titre en `h2`), placée juste après le bandeau défilant et **avant** « Vos cheveux ont des besoins. Notre gamme vous guide. ». Même mise en page qu'avant (titre et texte fixes à gauche, chiffres qui défilent à droite). Le CSS retire la marge haute propre du bloc et le padding bas de la section pour que l'écart avec le guide ne double pas. `#pourquoi-nous .why-steps` n'a pas bougé (test `guide-stack`).
- **Textes d'accroche aussi larges que les pages légales.** Les trois textes (guide « Choisir un soin ne devrait pas être compliqué… », boutique « Parcourez les soins disponibles… », retours « Quelques-uns de leurs messages… ») prennent la classe `lead-wide` : de la gouttière gauche à la gouttière droite, comme le texte des pages légales. Les titres ne sont pas touchés. Le texte reste centré comme son titre ; la taille de police n'a pas changé. Sur téléphone, rien ne change (la colonne était déjà pleine largeur).

## 2. Commande (formulaire) et confirmation
- **Rythme régulier** : l'ancien cumulait la marge de chaque champ et l'écart de la grille (≈ 32 px entre deux champs) ; champs un peu moins hauts (3,375 rem au lieu de 3,75 rem), écart de 1 rem dans une rubrique.
- **Rubriques lisibles** : « Vos coordonnées » et « Livraison » en titre gras avec un filet pointillé dessous.
- **Placeholder dans la charte** (marron) au lieu du gris système ; le pays détecté sous l'indicatif (« Pays : Côte d'Ivoire ») est en marron semi-gras, l'obligation WhatsApp reste en texte discret.
- **Choix de livraison en cartes** : la carte choisie est cerclée de marron et teintée d'orange (`:has(input:checked)`), plus facile à toucher.
- **Pied collant** (`.checkout-submit`) : le total estimé et « Confirmer ma commande » restent visibles pendant la saisie. Quand un champ a le focus (clavier ouvert sur téléphone), le pied reprend sa place normale en bas du formulaire. `scroll-padding-bottom` empêche un champ en erreur d'être caché derrière.
- **Confirmation** : articles séparés par des filets pointillés, **bloc « Livraison »** à part (destination + délai) au lieu de deux lignes de texte coincées entre les articles et les totaux, total entre deux filets, **acompte à régler dans une pastille orange**.
- **« Total estimé »** dans la confirmation quand les frais sont la fourchette d'Abidjan (« de 1 000 à 2 500 FCFA ») : le total n'inclut que le minimum, un simple « Total » laissait croire que la livraison était fixée. **À confirmer** ; pour revenir en arrière, retirer `totalIsEstimate` dans `OrderSummary.tsx`. Le reçu PNG, le PDF et l'e-mail disent encore « Total » (non touchés).

## 3. Barres de défilement des modals
Menu, panier, commande et confirmation reprennent **exactement la barre de la landing** (piste marron, curseur beige arrondi détaché par un liseré marron, 14 px ; Firefox : couleurs seulement). Le panier avait son propre réglage (`scrollbar-width: thin`) qui, dans Chrome récent, annule tout style `::-webkit-scrollbar` : retiré.

## Fichiers modifiés
`src/app/(boutique)/page.tsx` · `src/components/shop/LandingSections.tsx` (nouveau `Trust`, `lead-wide`) · `CheckoutForm.tsx` · `OrderConfirmation.tsx` · `OrderSummary.tsx` · `src/styles/ui.css` · `stage.css` · `shop.css` · `globals.css` · `A_LIRE.txt` · ce rapport.

---

# Rapport des modifications : FUSION dans boutique-9 (6 décembre 2026) — « livraison / WhatsApp hors Afrique » + boutique-12

Base : **boutique-9.zip** tel que reçu (contenu = boutique-11). Deux zips partiels, tous deux faits sur cette même base, sont fusionnés dedans :
- `boutique-maj-livraison-whatsapp` (18 fichiers) : confirmation sans la boîte « Paiement et livraison », accordéon « Infos livraison et expéditions » refait, WhatsApp seulement pour une livraison hors d'Afrique ;
- `boutique-12-fichiers-modifies` (65 fichiers, qui est en fait boutique-12 + lot 3 cookies) : contact en deux champs obligatoires, livraison à Abidjan de 1 000 à 2 500 FCFA, chiffres clés animés, textes alignés, cookies par catégories.

Aucune migration, aucune dépendance, aucun fichier à supprimer. **Préparé et vérifié par tests et typecheck (comparés à boutique-9) ; pas déployé.**

## Comment la fusion a été faite
- 65 fichiers touchés par un seul des deux zips (9 du zip livraison, 56 de boutique-12) : repris tels quels.
- 8 fichiers de code ou de test touchés par les deux : fusion à trois voies (base = boutique-9), 11 conflits résolus à la main (liste plus bas). Ce rapport est fusionné de la même façon : les deux chapitres sont conservés ci-dessous, tels quels.

## Règles qui se rencontraient, et ce qui a été retenu
1. **Contact** : les **deux champs obligatoires** de boutique-12 (numéro WhatsApp + e-mail) ; `contactChannel` disparaît du type `OrderCreated`. `emailOnly` est conservé côté serveur pour les **anciennes** commandes « e-mail seulement » (pas de numéro, donc aucun lien WhatsApp).
2. **WhatsApp** : la règle du zip livraison — il ne s'ouvre vers la vendeuse que pour une livraison **hors d'Afrique** (`WHATSAPP_HANDOFF_ENABLED = true`, `shouldHandOffToWhatsapp`). Le rapport boutique-12 disait « reste à `false` » : il ne connaissait pas cette décision. **À confirmer si ce n'est pas ce que tu veux** (mettre `false` coupe toute ouverture automatique).
3. **Accordéon** : la version refaite (grille puis texte par rubriques). La ligne `ORDER_NOTICE_CONTACT` que boutique-12 ajoutait à l'ancien accordéon n'a plus de place ; son contenu vit dans la rubrique « Paiement et suivi » (`DELIVERY_INFO_COMMON`), qui ne disait plus vrai (« e-mail si vous avez renseigné une adresse, sinon WhatsApp ») : *« un e-mail vous tient informé(e) à chaque étape… WhatsApp n'est utilisé qu'en cas de souci, et pour vous proposer un moyen de paiement si vous livrez hors d'Afrique »*. **Texte à faire relire.**
4. **Tarif d'Abidjan** : la fourchette « de 1 000 à 2 500 FCFA » de boutique-12 (source unique `livraison.ts`) s'applique aussi à la grille et à la rubrique « Livraison à Abidjan » du nouvel accordéon (le zip livraison annonçait « à partir de 1 000 FCFA »).
5. **Confirmation (« Et maintenant ? »)** : Abidjan, intérieur du pays et Afrique → le texte de boutique-12 (`CONFIRMATION_NEXT.standard` : e-mail de confirmation puis un e-mail à chaque étape, WhatsApp seulement en cas de souci). Hors Afrique → WhatsApp s'ouvre vers l'équipe **et** l'e-mail de confirmation est annoncé ; sans lien (numéro de la vendeuse non configuré, ancienne commande « e-mail seulement ») → l'équipe contacte le client sur WhatsApp. Plus de variante « vous avez choisi l'e-mail ».
6. **Formulaire** : l'aide sous le numéro devient la note « Livraison hors d'Afrique : après votre commande, WhatsApp s'ouvre vers notre équipe… » dès que le pays saisi n'est pas africain ; sinon l'aide de boutique-12. `CHECKOUT_CONTACT_HELP` fusionné en un seul objet (`phone`, `email`, `whatsappOutsideAfrica`).
7. **Boîte « Paiement et livraison » de la confirmation** : retirée (zip livraison). `ORDER_NOTICE_CONTACT` reste utilisé par les e-mails et `llms.txt`.

## Les 11 conflits
`CheckoutForm.tsx` (2), `DeliveryInfo.tsx` (2), `OrderConfirmation.tsx` (3), `OrderSummary.tsx` (2), `order-types.ts` (1), `orders.service.ts` (1). `livraison.ts` et `checkout-render.test.tsx` se sont fusionnés sans conflit de texte mais **se contredisaient** : doublon de `CHECKOUT_CONTACT_HELP`, textes de confirmation, test de l'encadré retiré, assertions « à partir de » ; corrigés.

## Tests
- Ajustés : `checkout-render` (encadré retiré, textes de la confirmation, plus de `contactChannel`, fourchette de frais dans l'accordéon) ; `orders.service` (Abidjan et intérieur du pays : plus de lien WhatsApp ; ajout du cas hors Afrique — France : lien et `outsideAfrica`, Ghana : ni l'un ni l'autre).
- **Réparé au passage** : l'aide `input()` de `orders.service.test.ts` oubliait `infoConfirmed: true`, donc ces tests échouaient déjà dans boutique-9 (ils sont maintenant exécutés pour de bon).
- Suite complète comparée à boutique-9 d'origine (dépendances installées avec `npm ci --ignore-scripts`, client Prisma non généré) : boutique-9 **2 265 tests, 91 échecs** ; fusion **2 339 tests, 42 échecs, aucun nouvel échec** (les 42 restants sont déjà dans boutique-9 : client Prisma, `public/` absent, tests périmés). `tsc --noEmit` : **251 erreurs des deux côtés, aucune nouvelle**.
- **Non fait** : `next build` (client Prisma impossible à générer ici), rendu dans un navigateur, envoi réel d'e-mail, déploiement.

## Toujours ouvert (déjà noté dans les deux rapports)
- `ORDER_NOTICE_OUTSIDE` (« Wave ou TapTapSend ») est encore utilisé par les e-mails, le reçu et `llms.txt` : à aligner sur SasPay / TapTap Send une fois les textes validés.
- Expédition internationale à 6 000 FCFA fixes : à confirmer par la cliente.
- Le formulaire de la page Contact garde son choix WhatsApp / e-mail (il répond à un message, pas à une commande).

# Rapport des modifications : boutique-12 (5 décembre 2026) — contact en deux champs, livraison à Abidjan de 1 000 à 2 500 FCFA, chiffres clés animés, textes alignés, fusion du lot 3

Base : **boutique-11** (le zip `boutique-9.zip` reçu, dont le contenu est celui de boutique-11), plus le **lot 3 (cookies par catégories)** fusionné. **Aucune migration, aucune dépendance, aucune variable d'environnement** : seul un commentaire de `prisma/schema.prisma` change.

## 1. Formulaire de commande : WhatsApp ET e-mail, tous deux obligatoires
- Le choix « Comment vous contacter ? » (WhatsApp ou e-mail) **disparaît**. Deux champs séparés : **Numéro WhatsApp** (avec indicatif) et **Adresse e-mail**, tous deux obligatoires, chacun avec une aide en dessous.
  - E-mail : « vous y recevez la confirmation de votre commande, puis un e-mail à chaque étape ».
  - WhatsApp : « notre équipe vous écrit sur WhatsApp, à ce numéro, seulement en cas de souci avec votre commande ».
- La case « offres par e-mail » est maintenant toujours proposée (une adresse est toujours donnée), jamais cochée d'avance.
- **Validation** (`order.schema.ts`) : numéro valide ET adresse valide exigés, les deux erreurs sortent en même temps, chacune sous son champ (« Indiquez votre numéro de téléphone. » / « Indiquez votre adresse e-mail. »). Le focus va au champ en erreur (numéro d'abord). Un ancien navigateur qui enverrait encore `contactChannel` : la clé est ignorée, mais la commande n'est acceptée que si les deux coordonnées sont là.
- **Données** : la fiche client est toujours identifiée par le **vrai numéro** (plus de fausse fiche `email:…` pour les nouvelles commandes) ; l'adresse y est rangée et **mise à jour à chaque commande** (c'est elle qui reçoit le suivi). `Customer.email` reste nullable en base pour les anciennes fiches : pas de migration. Les anciennes commandes « e-mail seulement » restent lisibles (aide `isEmailOnlyPhone` conservée côté admin et e-mails).
- **E-mails** : le client reçoit **toujours** l'accusé de réception, et les e-mails de suivi (changements d'état, paiement) partent donc **pour toute commande**. Le texte de l'Aide ne dit plus « seulement si vous avez choisi ce moyen de contact ».
- Retiré : le CSS du select de contact du formulaire de commande (le formulaire de la page Contact, lui, garde le sien).

## 2. Textes alignés sur le fonctionnement réel (plus de « premier contact par WhatsApp »)
- **FAQ** : « Comment passer une commande ? » (deux coordonnées obligatoires, confirmation par e-mail, WhatsApp seulement en cas de souci) et « Comment contacter… ? ».
- **Note de paiement du panier** et **encadré de la confirmation** (même source `livraison.ts`) : « Après réception de la commande, vous recevez un e-mail de confirmation et notre équipe se charge de : … », puis la phrase « Un e-mail vous prévient à chaque étape… WhatsApp qu'en cas de souci » (nouvelle constante `ORDER_NOTICE_CONTACT`). La nouvelle introduction se retrouve aussi dans le reçu imprimé et `llms.txt` ; l'e-mail au client a sa propre version (« notre équipe se charge de : … » + la phrase sur WhatsApp).
- **« Et maintenant ? »** de la confirmation : un seul texte pour toutes les commandes (e-mail de confirmation, puis un e-mail à chaque étape, WhatsApp en cas de souci). Message de repli du modal : « regardez votre boîte e-mail ».
- **Texte d'introduction du formulaire de commande**, **pastille de la fiche produit** (« Confirmation par e-mail », nouvelle icône enveloppe) et **page Aide** (étape 1 : « Numéro WhatsApp et adresse e-mail (les deux sont obligatoires) » ; étape 2 : e-mail de confirmation ; étape 4 : « Un e-mail vous informe de chaque étape »).
- **Délai** : « L'équipe vous confirme le délai exact sur WhatsApp. » devient « L'équipe vous confirme le délai exact. » (partout : FAQ, Aide, CGV, e-mails, admin).
- **E-mail à la vendeuse** : « Le client a reçu sa confirmation par e-mail. Écrivez-lui sur WhatsApp seulement en cas de souci. » (les étapes à faire restent celles de l'annexe B).
- **Pages légales** (date « Dernière mise à jour » passée au **5 décembre 2026**) : CGV §5 (e-mail obligatoire et suivi, WhatsApp seulement en cas de souci) et §7 (« un numéro WhatsApp où l'on peut vous joindre ») ; confidentialité : données collectées à la commande (« numéro WhatsApp et adresse email, tous deux obligatoires »), finalités (confirmation et suivi par e-mail, WhatsApp en cas de souci) et Resend (confirmation et suivi). Je n'ai rien écrit que je ne puisse lire dans le code ; **textes à faire relire** comme les autres.

## 3. Livraison à Abidjan : « de 1 000 à 2 500 FCFA » selon la commune
- **Correction** : un premier essai avait mis « à partir de 1 500 FCFA » ; c'était faux. Le bon tarif est une **fourchette** : de **1 000 à 2 500 FCFA** à Abidjan, selon la commune (intérieur du pays 2 500 FCFA et international 6 000 FCFA restent des tarifs fixes).
- **Une seule source** : `src/content/livraison.ts`. `DELIVERY_FEES.ABIDJAN = 1000` (le minimum, celui qui entre dans le total estimé et dans la commande) et **`DELIVERY_FEE_MAX.ABIDJAN = 2500`** (nouveau). Nouvelle fonction `deliveryFeeRange(zone)` ; `deliveryFeeDisplay`, `deliveryFeeTag`, `deliveryFeeLine`, `deliveryFeeText` et `DELIVERY_FEES_NOTE` en dérivent. Plus aucun « à partir de » pour Abidjan.
- **Ce que le client lit** : « de 1 000 à 2 500 FCFA » dans le choix de la zone du formulaire, l'accordéon « Paiement et livraison », la FAQ, l'Aide, les CGV, `llms.txt`, le message WhatsApp, l'e-mail, le reçu et le PDF ; « Livraison à Abidjan : de 1 000 à 2 500 FCFA, selon la commune. » Dans le panier, la ligne des frais affiche la fourchette en deux montants, chacun dans la devise choisie.
- **Sur une commande** : tant que la commande porte le minimum (1 000), le reçu et l'e-mail disent la fourchette ; si l'équipe fixe un autre montant dans l'admin (par exemple 1 800), c'est **ce montant exact** qui s'affiche. Avant, « à partir de » restait collé même après un montant fixé.
- **Total estimé** : il continue de compter le minimum (1 000). Rien ne change côté calcul, base de données ou paiement : l'acompte reste plafonné à la valeur de la commande.
- **Traque** : aucune autre écriture à la main du tarif dans `src`, `prisma`, `docs` (hors cahiers des charges) ; un test (`delivery-fees.test.ts`) vérifie que la FAQ, l'Aide et les pages légales ne contiennent aucun montant de livraison écrit à la main. Les données d'exemple de quelques tests (admin, export, reçu PDF) gardent leurs montants arbitraires.
- **Commandes déjà passées** : elles gardent leur montant (copie figée). L'équipe peut toujours ajuster les frais d'une commande dans l'admin.
- Les cahiers des charges (`docs/cahier_des_charges_*`) ne sont pas modifiés ; ils disent encore « email facultatif » (P-07, §RGPD) : à corriger dans la prochaine version.

## 4. Chiffres clés : le tarif de livraison défile comme le « 50+ »
- Le **« 50+ clientes livrées »** défilait déjà (0 → 50). Le **tarif de livraison** défile maintenant lui aussi, de 0 à **1 000 FCFA** (« à partir de ce tarif » : le tarif le plus bas, toutes zones confondues) quand la carte arrive à l'écran, dans la devise choisie (chaque étape passe par le même `format` que tous les prix). Même règles que les autres compteurs : le HTML du serveur contient déjà le tarif final, aucun défilement si « mouvement réduit » est demandé, les lecteurs d'écran lisent toujours le tarif final.
- J'ai gardé « clientes livrées » (texte donné par la marque) ; dis-moi si tu veux « clients ». La carte montre le tarif le plus bas, pas la fourchette d'Abidjan : si tu préfères « de 1 000 à 2 500 FCFA » avec les deux chiffres qui défilent, dis-le-moi.

## 5. En-tête des modals commande et confirmation : le logo comme le panier
- Les deux modals prennent l'en-tête du panier : **logo à gauche, ✕ à droite**. Le titre d'affichage (« Vos informations de livraison », « Merci pour votre confiance ! ») ouvre le contenu, juste dessous, avec son mot en ghost. Le titre reste le nom accessible de la boîte de dialogue.
- `CurtainModal` : quand `logoSrc` et `displayTitle` sont donnés ensemble, le titre passe dans le corps (`curtain-title-body`) ; les autres cas (menu, panier) sont inchangés. `CheckoutModal` reçoit `storeName` (texte alternatif du logo).
- Le test qui imposait « pas de logo » est réécrit en conséquence. **Je n'ai pas vu le rendu dans un navigateur** : regarde l'espacement du titre sous le logo.

## 6. Lot 3 (cookies par catégories) fusionné
- Fichiers repris tels quels (19) : `ConsentRow`, `CookieBanner`, `CookieChoice`, `CurrencyChoice/Provider/Select`, `LanguageSelect`, `NewsletterForm`, `TranslateRuntime`, `useConsent`, page `/cookies`, `content/cookies.ts`, `content/devises.ts`, `lib/consent.ts`, `docs/CONSERVATION-DONNEES.md` et 4 tests (`consent-categories`, `preferences-gating`, `cookie-ui`, `currency-ui`).
- **Fusionnés à la main** (le lot 3 est plus ancien que boutique-11) :
  - `ui.css` : seuls la bannière (boutons qui passent à la ligne, défilement dans l'écran) et le bloc des interrupteurs (`consent-*`) sont ajoutés. Le fichier du lot 3 aurait effacé les boutons « blob », les pictogrammes de contact et le centrage de l'état vide du panier.
  - `privacy.ts` : les trois phrases du lot 3 (préférences, Google Traduction, durées) sont ajoutées ; la ligne **TapTapSend** de boutique-10 est conservée.
- Contrôle automatique : aucun fichier du projet n'importe un nom supprimé ou renommé par le lot 3 (0 problème). `src/lib/consent.ts` (lot 3) importe `TRANSLATE_COOKIE` sans l'utiliser : sans effet ici (pas de `noUnusedLocals`), à retirer si ton lint le signale.
- Son chapitre de rapport est reproduit juste en dessous.

## Fichiers (hors lot 3)
Code : `components/shop/CartModal.tsx` (fourchette des frais), `lib/validation/order.schema.ts`, `lib/shop/checkout-form.ts`, `lib/shop/order-types.ts`, `lib/shop/delivery-delay.ts`, `lib/shop/llms-txt.ts`, `server/services/orders.service.ts`, `server/services/email-templates.ts`, `app/api/v1/orders/route.ts`, `app/(boutique)/layout.tsx`, `components/shop/` (`CheckoutForm`, `CheckoutModal`, `ConfirmationModal`, `CurtainModal`, `OrderConfirmation`, `OrderSummary`, `DeliveryInfo`, `ProductBadges`, `TrustStats`), `content/` (`livraison`, `faq`, `aide`, `legal-pages`, `legal-status`, `privacy`, `product-page`), `styles/` (`ui`, `stage`, `titles`), `prisma/schema.prisma` (commentaire seulement).
Tests ajoutés : `delivery-fees`. Tests modifiés : `order-message`, `order.schema`, `checkout-form`, `checkout-render`, `orders.service`, `orders.route`, `email-templates`, `legal-pages`, `llms-txt`, `aide-page`, `delivery-delay`, `trust-and-smash-layout`, `modal-logo-cart-landing`, `page-polish-2026-12-05`, `product-cart-render`.

## Ce qui n'a PAS été vérifié
- **`npm test`, `npm run typecheck` et `next build` n'ont pas tourné** : pas de `node_modules` ni de réseau ici. À lancer chez toi, dans cet ordre.
- Ce que j'ai pu exécuter avec un petit exécuteur maison (hors vitest) : `order.schema` 26/26, `checkout-form` 20/20, `aide-page` 9/9, `legal-pages` 23/23, `delivery-fees` 5/5, `shop-content` 9/9, `order-amounts` 5/5, `count-up` 6/6 ; un rendu serveur du formulaire, des deux modals, de la confirmation et des chiffres clés (tout ce que j'attendais y est, dont « 1 000 FCFA » et le logo avant le ✕). Les quelques échecs restants (`llms-txt` liens absolus, `reading-pages`, `order-message` note, 3 tests d'e-mails sur les logos) **échouent à l'identique sur la base d'origine** : ils viennent de l'environnement (dossier `public/` absent du zip, variables d'environnement), pas de ces modifications.
- Les tests de rendu (`checkout-render`, `modal-logo-cart-landing`, `page-polish`, `trust-and-smash-layout`) et `orders.service`/`orders.route` n'ont pas pu être lancés : je les ai écrits avec soin mais **ils sont à confirmer par `npm test`**.
- Le comportement dans un vrai navigateur (animation du tarif, en-tête des modals) n'est pas vu.

## À faire de ton côté (essai de 5 minutes)
1. Panier → Commander : vérifier les deux champs obligatoires (envoyer vide : deux erreurs, focus sur le numéro) et le logo dans l'en-tête, avec le titre dessous.
2. Passer une commande test à Abidjan : total estimé = produits + **1 000** (le minimum), frais annoncés « de 1 000 à 2 500 FCFA », e-mail de confirmation reçu, puis changer l'état dans l'admin : un e-mail part.
3. Landing → chiffres clés : le « 50+ » et « 1 000 FCFA » défilent à l'arrivée à l'écran ; changer la devise : le tarif suit.
4. Lire la FAQ, l'Aide, les CGV et la confidentialité : rien ne parle plus d'un premier contact par WhatsApp, et Abidjan est partout « de 1 000 à 2 500 FCFA ». Dans le panier, ouvrir l'accordéon et changer de zone : la ligne des frais suit.

## Pas touché, à décider
- Le **formulaire de la page Contact** garde son choix de canal de réponse (WhatsApp ou e-mail) : il sert à répondre à un message, pas à une commande. Dis-moi si tu veux aussi deux champs obligatoires là.
- `WHATSAPP_HANDOFF_ENABLED` reste à `false` (ouverture automatique de WhatsApp désactivée) ; les textes du reçu qui l'annoncent ne s'affichent que si on le rétablit.


# Rapport des modifications : 4 décembre 2026 (lot 3 du plan : cookies par catégories) — FUSIONNÉ dans boutique-12 le 5 décembre 2026

> Ce lot avait été fait sur `boutique__3_.zip`, plus ancien que boutique-11. Ses 19 fichiers propres (composants, contenus, `lib/consent.ts`, tests, doc) sont repris tels quels ; `ui.css` et `privacy.ts` sont **fusionnés à la main** (voir le chapitre boutique-12), car les prendre entiers aurait effacé des changements de boutique-10 et 11.

Base : la dernière version fournie (`boutique__3_.zip`), qui contient déjà les lots 1, 2 et 4. Ce lot ne touche que le navigateur et les textes : **aucune migration, aucune variable d'environnement, aucun changement côté serveur.**

## Ce qui est fait
- **Trois catégories** : *Nécessaires* (toujours actives : choix mémorisé, panier, reçu, repère du jeu, animation d'ouverture), *Préférences* (devise d'affichage et langue), *Mesure d'audience* (analytique maison, Vercel Web Analytics, alerte de nouvelle visite). Les **offres par e-mail** ne sont pas un cookie : bloc à part sur `/cookies`, avec l'inscription (double confirmation) et la désinscription en un clic.
- **Bannière** : **Tout accepter**, **Tout refuser** et **Personnaliser**, les trois de même poids. « Personnaliser » ouvre un interrupteur par catégorie, **tous éteints** au départ (jamais précochés), avec « Enregistrer mes choix ». Elle ne bloque rien.
- **Page `/cookies`** : « Vos choix » avec un interrupteur par catégorie et l'état courant écrit en toutes lettres (« Activé » / « Désactivé », jamais la couleur seule). Chaque interrupteur s'applique tout de suite. « Tout accepter » / « Tout refuser » aussi. Le sélecteur de devise est conservé.
- **Deux cookies** : `boutique_consent` (mesure d'audience, **inchangé**) et `boutique_consent_prefs` (préférences). Un visiteur qui avait déjà choisi **ne revoit pas la bannière** ; ses préférences sont « jamais interrogées ».
- **Préférences activées** : la devise (`boutique_devise`) et la langue (`googtrans`) sont gardées d'une visite à l'autre, comme avant.
- **Préférences refusées** : devise et langue valent pour la visite en cours (en mémoire), **rien n'est écrit** ; ce qui avait été gardé est **effacé** (devise, repère « pays vérifié », langue sous tous ses domaines) ; Google Traduction **n'est pas chargé** ; aucune proposition de devise. Une traduction active s'arrête : la page se recharge en français.
- **Au moment de choisir** : une autre langue sans préférences activées ouvre une phrase avec un seul bouton « Activer et traduire » (ou « Rester en français ») ; une devise choisie sans préférences affiche « Ce choix vaut pour cette visite seulement » avec un bouton « Activer les préférences ». Un geste explicite, pour **cette seule catégorie**.
- **Textes** : bannière, page `/cookies` (nouvelle section « Offres par e-mail », nouveaux paragraphes sur chaque choix) et politique de confidentialité mis à jour ; `docs/CONSERVATION-DONNEES.md` complété. **Textes proposés : à faire valider.**

## Choix à connaître
1. **Visiteur d'avant la mise à jour** : s'il avait déjà choisi une devise ou une langue, elles sont **conservées** (il l'avait demandé lui-même) mais rien de nouveau n'est écrit tant qu'il n'a pas activé les préférences. S'il refuse ensuite, tout est effacé.
2. **La traduction est rattachée aux préférences**, car elle installe un cookie et charge un service tiers (Google). Revenir au français ne demande jamais d'accord.
3. **Correction d'un texte inexact** : la page disait que le cookie de langue était « effacé quand vous fermez le navigateur » alors qu'il est gardé un an. Le texte dit maintenant « gardé un an ».
4. Le repère « pays déjà vérifié » (stockage de l'onglet) n'est écrit que si les préférences sont activées ; sinon il reste en mémoire pour la visite.
5. Refuser **la mesure d'audience** ne touche pas aux préférences, et inversement.

## Fichiers
Nouveaux : `ConsentRow.tsx`, `tests/unit/consent-categories.test.ts`, `preferences-gating.test.tsx`. Modifiés : `lib/consent.ts`, `useConsent.ts`, `content/cookies.ts`, `content/devises.ts`, `content/privacy.ts`, `CookieBanner.tsx`, `CookieChoice.tsx`, `CurrencyProvider.tsx`, `CurrencySelect.tsx`, `CurrencyChoice.tsx`, `LanguageSelect.tsx`, `TranslateRuntime.tsx`, `NewsletterForm.tsx` (titre masquable), page `/cookies`, `ui.css`, `docs/CONSERVATION-DONNEES.md`, et les tests `cookie-ui`, `currency-ui`.

## Tests
`consent-categories` (noms et formats des cookies, lecture indépendante, règle « lit / écrit », visiteur d'avant, refus qui efface devise + repère + langue sans toucher au panier ni à la mesure d'audience, repli sans cookies), `preferences-gating` (rendu du sélecteur de langue, garde-fous de la traduction et de la devise dans les sources, textes sans nom technique de cookie, durée de la langue), `cookie-ui` (bannière à trois boutons, panneau replié, visiteur d'avant sans bannière, interrupteurs par catégorie, bloc « Offres par e-mail »), `currency-ui` (phrase et bouton « Activer les préférences »).

## Ce qui n'a PAS été vérifié
Rien n'a été exécuté dans mon environnement (ni `node_modules` ni réseau) : à lancer chez toi, dans cet ordre : `npm run typecheck`, `npm test`, `npx next build`. Le comportement dans un vrai navigateur n'est pas vu non plus : essai à la main ci-dessous.

## À faire de ton côté (essai de 5 minutes, navigation privée)
1. Ouvrir le site : la bannière montre trois boutons de même taille. « Personnaliser » : deux interrupteurs éteints + les nécessaires verrouillés.
2. « Tout refuser » : choisir la langue English → la phrase « Activer et traduire » apparaît, rien n'est chargé chez Google. Choisir l'euro → « Ce choix vaut pour cette visite seulement ».
3. Aller sur `/cookies` : activer « Préférences » ; recharger : l'euro est gardé. Désactiver : la devise redevient FCFA au rechargement, une langue traduite repasse en français.
4. Vérifier dans les outils du navigateur (Application > Cookies) : `boutique_consent` et `boutique_consent_prefs` présents ; `boutique_devise` et `googtrans` absents après un refus.


# Rapport des modifications : MAJ du 5 décembre 2026 — confirmation, accordéon « Infos livraison et expéditions », WhatsApp hors Afrique

Base : le zip reçu (boutique-9 / A_LIRE : boutique-11). Aucune migration, aucun fichier à supprimer. **Préparé et validé par typecheck + tests, pas encore déployé.**

## Page de confirmation (modal « Merci pour votre confiance ! »)
- La boîte **« Paiement et livraison »** (grille + liste d'étapes) est retirée de « Et maintenant ? » (`OrderConfirmation.tsx`). Le composant `OrderNotice` et ses règles CSS sont supprimés.
- « Et maintenant ? » dépend de la destination : Abidjan, intérieur du pays et Afrique → « L'équipe vous contactera sur WhatsApp… » (ou e-mail si choisi) ; **hors Afrique** → texte dédié + rappel « les paiements bancaires ne sont pas encore disponibles sur le site ».

## Accordéon « Infos livraison et expéditions » (`DeliveryInfo.tsx`, textes dans `src/content/livraison.ts`)
- Ordre : pastilles de zone (panier) → **grille « Zone / Frais / Paiement demandé »** (zone choisie en évidence) → **texte par rubriques** : rubrique de la zone, « Paiement et suivi », « Moyens de paiement ».
- Montants (frais, acompte) lus dans la table des frais et dans les réglages : jamais écrits à la main dans le texte.

## WhatsApp : seulement pour une livraison hors d'Afrique
- Nouveau `src/lib/shop/destination-region.ts` : `isAfricanCountry` / `isOutsideAfrica` (comparaison sans accents, par mots entiers ; pays inconnu = hors Afrique, par prudence).
- `shouldHandOffToWhatsapp` (`whatsapp.ts`) : WhatsApp s'ouvre vers l'équipe **uniquement** si zone « international » + pays non africain + client n'ayant pas choisi l'e-mail. Le serveur (`orders.service.ts`) ne fournit `whatsappUrl` que dans ce cas ; la page le revérifie.
- Message prérempli hors Afrique : demande de proposer les moyens de paiement disponibles (`ORDER_MESSAGE_ASK_OUTSIDE_AFRICA`).
- Paiement en ligne SasPay **non proposé** hors Afrique (`onlinePaymentOffer`, contexte `outsideAfrica`), côté page ET côté démarrage du paiement.
- Aide du formulaire : « Livraison hors d'Afrique : après votre commande, WhatsApp s'ouvre vers notre équipe… » dès que le pays saisi n'est pas africain.

## Tests
- Nouveau `tests/unit/destination-region.test.ts` ; `checkout-render.test.tsx` mis à jour (boîte retirée, grille avant le texte, cas hors Afrique).
- Suite complète : aucun nouvel échec. Les ~90 échecs restants existaient déjà dans le zip (assets `public/` absents, tests périmés).

## Points ouverts (décisions de la marque)
- **Tarif Abidjan** : le site annonce « à partir de 1 000 FCFA » partout (table `DELIVERY_FEES`, testée) ; le texte reçu disait 1 500 FCFA. Pour passer à 1 500 : changer `DELIVERY_FEES.ABIDJAN`, puis les tests qui attendent 1 000.
- **Expédition internationale 6 000 FCFA fixe** : à confirmer par la cliente.
- Les e-mails, reçus et `llms.txt` utilisent encore `ORDER_NOTICE_OUTSIDE` (« Wave ou TapTapSend ») : à aligner sur SasPay / TapTap Send une fois les textes validés.

# Rapport des modifications : boutique-11 (5 décembre 2026) — guide, chiffres clés, contact, à propos, logo du pied de page, aide, modals

Base : **boutique_1.zip** (5 décembre), sans autre changement que ceux listés ici. Aucune migration, aucun fichier à supprimer.

## Guide de la landing (« Vos cheveux ont des besoins… »)
- **Étape 4** (`src/content/landing.ts`, `why.items[3]`) : « Une commande suivie à chaque étape » — *Passez votre commande sur le site : les modalités de paiement s'affichent dès le départ. Vous réglez en ligne, puis un e-mail vous prévient à chaque étape, de la confirmation à la livraison.* Texte à VALIDER par la marque.
- **Chiffres clés** : même mise en page que le Contact et la FAQ et que la référence VREX. Le titre et le texte restent **fixes à gauche** (sticky sur ordinateur, `top: 7rem`) ; les chiffres forment la colonne de **droite qui défile**. Téléphone : tout s'empile, chiffres alignés à gauche. Plus de cartes à contour : un filet pointillé marron entre deux chiffres.
- **Tailles** : le titre « La confiance se tisse avec le temps. » prend `--text-title` (Modak, comme tous les titres de section, mot-clé « confiance » en ghost) ; la description prend `--text-content` (la taille des accroches `.lead` de la landing). Avant : `--text-section` et `--text-desc`.
- **Nouvelle carte** : « 1 000 FCFA — Livraison et expédition, à partir de ce tarif ». Le montant vient de la table des frais (`DELIVERY_FEE_MIN` dans `src/content/livraison.ts`, jamais écrit à la main) et **suit la devise choisie** (même mécanisme `useCurrency` que tous les prix).

## Contact
- **« Écrivez-nous un message »** : même police (Modak) et même taille (`--text-title`) que les titres de section, aligné à gauche (`src/styles/titles.css`).
- **E-mail, Instagram, TikTok, Facebook** : pictogrammes ronds, les mêmes que ceux du pied de page (`SocialIcon`, `buildContactLinks`), en marron sur le beige. Le bouton orange « Nous écrire sur WhatsApp » reste un bouton. Un réseau sans lien n'apparaît pas.

## À propos
- **« Biographie de la marque »** : l'image reste **épinglée à gauche** (sticky, `top: 7rem`, jamais plus haute que l'écran) pendant que la colonne de droite défile. Ordinateur seulement (≥ 900 px) ; sur téléphone l'ordre reste titre, image, texte.

## Logo du pied de page
- **Cause** : le pied de page vit dans le layout et n'est pas remonté d'une page à l'autre ; le trajet du logo n'était mesuré qu'une fois, sur la première page affichée (la landing, très longue). Sur les autres pages il ne s'achevait jamais.
- **Correction** (`FooterMark.tsx`) : remesure à chaque changement de page (`usePathname`), quand la hauteur de la page change (observateur sur `document.body`) et une fois de plus 400 ms après l'arrivée. Le logo voyage maintenant sur toutes les pages.

## Page Aide
- **Parcours remis à jour** pour le paiement en ligne : « Vous passez commande » → « Votre commande est enregistrée » → « Vous réglez en ligne » → « Préparation et suivi » (confirmée, en préparation, en livraison, livrée). Les étapes des trois destinations sont alignées (on règle en ligne juste après la commande ; plus de Wave / TapTapSend dans ces étapes).
- **Étape 4 coupée** : les cartes de l'aide n'ont pas la même hauteur ; en se posant, une carte courte laissait dépasser le bas de la plus haute, et la dernière paraissait coupée. Maintenant : quatre cartes de **même hauteur** (`grid-auto-rows: 1fr`), plus compactes (pastille de 3,25 rem, marges réduites, quatre lignes courtes au plus), de l'air après la dernière, et un empilement plus serré sur un écran peu haut (≤ 760 px : onglets de 3 rem). L'empilement lui-même (`.why-step`, sticky) est inchangé.

## Modals commande et confirmation
- **« Vos informations de livraison »** et **« Merci pour votre confiance ! »** : le titre prend la police et le style des titres de section (Modak, `--text-section`), avec un mot-clé en ghost (« livraison », « confiance »). En-tête inchangé : titre à gauche, ✕ à droite, **pas de logo** (le test existant le veut ainsi). Nouveau réglage de `CurtainModal` : `displayTitle` et `titleGhost` ; menu et panier ne changent pas.

## Tests
- Mis à jour : `trust-and-smash-layout` (quatre cartes, plus de fond, mise en page), `spaghetti-render` (mot-clé ghost de plus), `checkout-render` (titre lu sans balises), `aide-page` (nouveau parcours, cartes compactes).
- Ajouté : `page-polish-2026-12-05.test.tsx` (icônes de contact, titre du formulaire, étape 4, titres des modals, image épinglée, logo du pied de page).
- Suite complète : **aucun nouvel échec** par rapport à boutique_1 (93 échecs de départ, liés à l'environnement — client Prisma, dossier `public/` absent du zip ; 91 après : deux tests de l'aide, déjà périmés, sont corrigés). Aucun rendu dans un navigateur n'a pu être fait ici : à vérifier à l'œil (empilement de l'aide, image épinglée, défilement du logo sur `/aide` et `/a-propos`).

## Non touché, à décider
- **E-mails de suivi** : ils ne partent que si l'e-mail est le moyen de contact choisi (le formulaire ne demande l'adresse que dans ce cas). Un client qui choisit WhatsApp n'en reçoit aucun. Le texte de l'aide le dit ; l'étape 4 de la landing reste générale. Pour tenir la promesse « un e-mail à chaque étape » : rendre l'adresse e-mail obligatoire.
- **Textes qui parlent encore d'un contact WhatsApp en premier** : la FAQ (`src/content/faq.ts`), « Et maintenant ? » de la confirmation (`OrderConfirmation.tsx`), la note de paiement du panier et du formulaire (`livraison.ts` : `ORDER_NOTICE_*`).

# Rapport des modifications : boutique-10 + lot « e-mails, boutons, classement, sidebar » (5 décembre 2026)

Base : **boutique-10** dans sa dernière version (`boutique.zip` du 5 décembre, qui ajoute la précision « hors d'Abidjan » / TapTapSend, reprise telle quelle). Ce lot avait d'abord été fait sur boutique-3, puis reporté sur boutique-10-complet, puis sur cette version : fusion sans conflit (aucun des 16 autres fichiers n'a été touché par la base ; le rapport est fusionné à trois voies).

## E-mails (Resend)
- **Logo de l'en-tête de la landing dans TOUS les e-mails** (commande vendeuse/cliente, statut, visiteur, confirmation newsletter, annonce de promotion, et les deux e-mails de paiement en ligne) : même fichier que `Header.tsx` (`/brand/logo-meera-kinks.png`), servi en **PNG** (le `f_auto` du site peut répondre en WebP/AVIF, illisible dans plusieurs messageries), adresse **absolue**, texte alternatif = nom de la boutique. Nouveau fichier `src/lib/shop/email-assets.ts`. **Sans `NEXT_PUBLIC_SITE_URL`**, aucune image n'est fabriquée : le nom de la boutique reste en lettres espacées.
- **Annonce de promotion** : bandeau marron (réduction, fin, périmètre) puis **une carte par produit en promotion** (photo carrée JPG, pastille −N %, **prix normal barré**, prix promotionnel, bouton « J'en profite »), 2 colonnes sur ordinateur, 1 sur téléphone, et un second bouton « Voir toutes les offres ». Maximum 20 produits (`PROMO_EMAIL_MAX_PRODUCTS`). Cartes avec photo d'abord. Produits épuisés ou déjà moins chers que la promotion (prix permanent) écartés. Lecture faite **une seule fois par lot** d'envoi ; si elle échoue, l'e-mail part sans cartes (une panne ne bloque jamais une campagne).
- **« Voir les offres »** : même forme (`--radius-blob`) et même inclinaison (−2°) que « Découvrir les soins », dans l'e-mail comme dans le bandeau du site. Les autres boutons d'e-mail prennent la forme, sans inclinaison.

## Boutons
- Tous les boutons à contour (et les pastilles-filtres, `.chip-row`, `.hs-chip`, filtres admin) prennent la forme `--radius-blob`. L'inclinaison (`--tilt-blob`) reste réservée au héros et au bouton de promotion. Laissés ronds exprès : boutons-icônes, bouton WhatsApp flottant, stepper, champs de saisie, étiquettes.
- **Panier vide** : le bloc est centré verticalement ; « Découvrir la boutique » prend la forme.

## Classement du jeu
- « Classement » (et le formulaire de pseudo) s'ouvre en **modal** posé par-dessus le jeu (`<dialog>` natif, `SmashModal.tsx` : fond assombri, Échap, clic sur le fond, focus piégé). « Fermer » devient une **icône** (mêmes dimensions de croix que le tiroir du panier).

## Back-office
- **Sidebar sur ordinateur** : plus de vide sous l'avatar en bas de page. Cause reproduite : `position: sticky` se décroche dès que la page est plus haute que la grille. Elle est maintenant `position: fixed` (la colonne de la grille reste réservée).

## Vérifications faites / non faites
- Tests ajoutés (logo dans chaque e-mail, cartes produit, prix barré, échappement, lot d'envoi, panne de lecture) : verts. Suite complète comparée à boutique-10 d'origine : **mêmes 108 échecs avant et après** (client Prisma non généré, `jar.glb` absent), **aucun nouveau**.
- Rendus contrôlés dans Chromium : e-mail (760 px et 360 px, sans débordement), modal du classement, panier vide, sidebar (avant : −900 px en bas de page ; après : toujours 0 → 760 px).
- **Non fait** : `tsc` complet et `next build` (le client Prisma ne peut pas être généré ici), envoi réel par Resend, déploiement.
- **Limite connue** : Gmail ignore l'inclinaison CSS (`transform`) ; la forme du bouton est gardée, l'inclinaison non. Apple Mail, Samsung Mail et la plupart des autres l'appliquent.
- Test préexistant en échec dès boutique-10 : « les étapes de la vendeuse et de la cliente sont numérotées » attend 4 étapes, l'e-mail n'en rend que 3 (non modifié ici).

---

# Rapport des modifications : boutique-10 (4 décembre 2026)

Base : **boutique-9** (le zip `boutique.zip` du 4 décembre, repris tel quel). Une demande : tester **SasPay** pour encaisser en ligne, en gardant le retour au lien Wave direct possible. Mise en route et essai sandbox : `docs/PAIEMENT-EN-LIGNE.md`.

## Paiement en ligne SasPay (facultatif, réversible)
- **Bouton « Payer en ligne »** sur la confirmation de commande (page et rideau) : à Abidjan l'acompte, ailleurs le reste à payer. Montant **recalculé par le serveur** ; le navigateur n'envoie que la référence. Au retour, « Nous vérifions votre paiement… » (jamais « payé » sur la seule redirection).
- **Webhook signé** `POST /api/v1/webhooks/saspay` : signature HMAC sur le corps brut, anti-rejeu 300 s, puis **vérification auprès de SasPay** (`GET /payments/{id}/verify/`) avant tout enregistrement. Paiement inscrit au registre en mode **En ligne** (`providerRef` unique : pas de doublon), statut recalculé, historique, audit, e-mail client « Paiement reçu » et alerte vendeuse.
- **« À vérifier »** (rien n'est crédité, la vendeuse est alertée) : montant ou devise différents, commande annulée ou déjà réglée, second paiement sur la même tentative. Encadré rouge dans la fiche commande.
- **Inactif par défaut** : sans `SASPAY_API_KEY` et `SASPAY_WEBHOOK_SECRET`, rien ne change. `SASPAY_ENABLED=0` le coupe. Textes validés (`livraison.ts`) : seules deux phrases changent (voir « Précision hors d'Abidjan et TapTapSend »).
- **Migration** `20261204000000_online_payments` (validée en rejouant les 15 migrations dans PostgreSQL/PGlite) : mode `ONLINE`, e-mails `PAYMENT_RECEIVED_CUSTOMER` et `PAYMENT_ALERT_SELLER`, table `PaymentAttempt`. **À appliquer : `npx prisma migrate deploy`.**
- Le mode « En ligne » n'est **pas saisissable** à la main dans le back-office (formulaire et validation limités à Wave, Espèces, Autre).

## Précision hors d'Abidjan et TapTapSend
- « Hors d'Abidjan » est précisé partout où il apparaît seul : **« hors d'Abidjan (ailleurs en Côte d'Ivoire) et à l'international (hors Côte d'Ivoire) »**, pour qu'on n'y lise pas une livraison dans un pays voisin. Une seule constante (`PAYMENT_OUTSIDE`) alimente le panier, le formulaire, le reçu, le message WhatsApp, les e-mails et les conditions ; la question de la FAQ (« Livrez-vous hors d'Abidjan (ailleurs en Côte d'Ivoire) et à l'étranger ? ») et l'intitulé de `llms.txt` sont aussi précisés.
- Le paiement se fait par **Wave (ou par TapTapSend depuis l'étranger)**, au numéro communiqué après confirmation : note de commande, FAQ « Moyens de paiement », conditions § 6, page Aide (livraison internationale), politique de confidentialité (liste des services), e-mail et `llms.txt`.
- Tests mis à jour : `checkout-render.test.tsx` et `llms-txt.test.ts` (non rejoués ici : pas de `node_modules` dans le zip). Cahier des charges, annexe B : à mettre à jour.

## Reçu « paiement reçu » (5 décembre 2026)
- Après un paiement en ligne **vérifié et enregistré**, le reçu de la confirmation passe de « PAIEMENT EN ATTENTE » à **« PAIEMENT REÇU »** (tampon vert, ligne « Paiement reçu », « Reste à régler », étapes adaptées ; à Abidjan, rappel du solde à la livraison). Il se télécharge une fois tout seul au retour du paiement (`recu-CMD-….-paye.png`), puis par le bouton.
- Jamais sur la seule redirection : le reçu lit le montant que le serveur a vérifié (`PayOnline` → `PaymentReceivedProvider` → `ReceiptPrinter`). Un paiement « à vérifier » (montant différent…) laisse le reçu « en attente ».
- Reçu de l'admin et reçu « commande confirmée » : inchangés.
- Limite : le reçu est dessiné dans le navigateur (canvas) ; l'e-mail « Paiement reçu » ne le joint pas.
- Tests ajoutés dans `receipt-ticket.test.ts` (non rejoués ici : pas de `node_modules`).

## WhatsApp client désactivé, trois zones d'Abidjan en plus (5 décembre 2026)
- **WhatsApp** : après le téléchargement du reçu, WhatsApp ne s'ouvre plus tout seul et le lien « Ouvrir WhatsApp avec ma commande » disparaît. L'équipe contacte le client (numéro ou e-mail de la commande). Les textes suivent (formulaire : « notre équipe vous contactera sur WhatsApp… » ; confirmation : « L'équipe vous contactera sur WhatsApp… »). Un seul interrupteur : `WHATSAPP_HANDOFF_ENABLED` dans `lib/shop/whatsapp.ts` (`false` ; `true` rétablit l'ancien comportement).
- **Zones** : Grand-Bassam, Williamsville et Abatta rejoignent la zone Abidjan (acompte, frais « à partir de 1 000 FCFA », paiement du solde à la livraison). Seed mis à jour, et migration `20261205000000_abidjan_extra_zones` pour la base en service (idempotente). La vendeuse peut les renommer ou les désactiver dans l'admin.

## Vérifications faites
- `tsc --noEmit` : aucune erreur nouvelle (les 2 erreurs de `newsletter.service.test.ts` existaient déjà).
- **115 tests ajoutés, tous verts** (règles pures, signature, client SasPay, service, deux routes, e-mails). Suite complète comparée à boutique-9 : **0 nouvel échec** (les 95 échecs existants viennent des assets `public/` absents du zip).
- **Non fait ici** : aucun appel réel à SasPay (pas de clé), pas de `next build`, pas de PostgreSQL de production. Le contenu exact de `data` dans les webhooks reste à calibrer au premier essai sandbox (voir la doc).

## À décider
- Frais SasPay : `DEDUCTED` (défaut, la cliente paie exactement le montant) ou `ADD_ON` (`SASPAY_FEE_MODE`).
- Règle RM-10 : un paiement peut être enregistré par le système, après vérification auprès du prestataire.
- Texte « paiement par Wave au numéro communiqué » : toujours affiché à côté du bloc « Payer en ligne ».
- Expiration des commandes non payées : pas faite.

---

# Rapport des modifications : boutique-9 (4 décembre 2026)

Base : **boutique-8** (le zip du 4 décembre, repris tel quel). Quatre demandes : l'onglet Infrastructure en diagrammes circulaires, les témoignages sur ordinateur (plus d'épinglage), les chiffres de confiance sans fond, et un vrai globe en ASCII. Fusion à trois voies (ancienne base, boutique-8, mes modifs) : 22 fichiers (dont 2 suppressions) repris tels quels, 2 fusionnés automatiquement (`LandingSections.tsx`, `admin.css`), **aucun conflit**. Aucune migration, aucune dépendance ajoutée (Recharts servait déjà à la courbe d'historique).

## Onglet Infrastructure : diagrammes circulaires (Recharts), bien sur ordinateur et téléphone
- **Consommation actuelle** (nouveau, en haut) : un anneau par mesure qui a une limite (six aujourd'hui), pourcentage au centre, couleur selon le niveau (Normal, Attention, Avertissement, Critique, Limite atteinte) **et** niveau, valeur sur limite écrits en toutes lettres. 2 colonnes sur téléphone, 3 puis 6 sur ordinateur selon la largeur de la carte. Légende des seuils (sous 70 %, dès 70, 85, 95, 100 %).
- **Bandeau « Tout va bien »** quand aucune alerte n'est active et qu'une mesure récente existe ; **pastilles vert / rouge** dans « Santé du site ».
- **Répartitions en anneau** dans les cartes : Cloudinary « Ce qui consomme les crédits » (stockage / bande passante / transformations, **estimation** à 1 crédit = 1 Go = 1 Go = 1 000 transformations) et Resend « Fiabilité des envois ce mois-ci » (envoyés / abandonnés, taux arrondi vers le bas : jamais 100 % tant qu'un e-mail est abandonné). Absentes si une mesure manque, est ancienne ou si le total est nul. Info-bulle au survol ou au toucher.
- Cas limites traités : 99,9 % s'affiche 99 % ; plus de 100 % = anneau plein, vrai pourcentage écrit ; consommation minime = au moins 1 % d'anneau visible ; mesure ancienne = anneau gris non qualifié ; mesure absente = anneau vide, « — ».
- Les barres horizontales des cartes sont remplacées par ces anneaux (le détail texte, la source et la date restent dans chaque carte).
- **Accessibilité** : `role="meter"` (valeur et texte) sur chaque jauge, `role="img"` avec phrase sur chaque répartition ; la couleur ne porte jamais seule l'information ; les anneaux ne prennent pas le focus clavier.
- **Hydratation** : le HTML serveur contient un anneau statique (cercles et tirets, sans trigonométrie) que Recharts remplace après chargement. Sans cela, Node et le navigateur arrondissent différemment le dernier chiffre des arcs et React 18 signale une différence en développement. Mesuré dans Chromium : l'anneau statique et celui de Recharts diffèrent de moins de 0,3 % des pixels (bords lissés). Console propre.
- Fichiers : `lib/monitoring/donut.ts` (modèles purs : jauge, répartitions, anneau statique), `components/admin/infrastructure/{UsageOverview,UsageDonut,SplitBlock}.tsx` (nouveaux), `ServiceCard`, `UsageBar` (ne garde que `LevelBadge`), page `infrastructure/page.tsx`, `styles/admin.css`. Doc : `docs/MONITORING.md` (« Lecture de la page »).

## Témoignages : plus d'épinglage sur ordinateur
- Le titre et la description ne restent plus collés en haut de l'écran (ils cachaient les retours) : ils défilent avec la page, puis le mur de retours en trois colonnes, entièrement lisible. Marges resserrées au-dessus de 900 px pour rapprocher le texte des retours.
- **Supprimés** : `components/shop/TestimonialsPin.tsx` et `lib/shop/testimonial-wall.ts` (plus aucune référence). `LandingSections.tsx` (`Testimonials`), `SmoothScroll.tsx` et `ClientFeedback.tsx` (commentaires), `titles.css` et `testimonials.css` (bloc `.tpin*` retiré) mis à jour. Téléphone inchangé.

## Chiffres de confiance : fonds retirés
- Les trois cartes (50+, 98 %, globe) n'ont plus de fond (transparentes) ; texte et anneau en brun de la charte. **Le contour brun des cartes est conservé** : dis-moi si tu veux aussi le retirer.

## Vrai globe en ASCII (à la place du globe SVG)
- `lib/shop/ascii-globe.ts` (fonction pure, testée) : sphère 44 × 22 caractères avec les **vrais continents** (masque Natural Earth 110 m, grille de 2°), relief par la lumière (mer `. : -`, terre `+ = # %`), routes Abidjan vers Paris et New York en `*`, destinations `O`, Abidjan `@`. Elle tourne doucement (environ 14 images par seconde, 9° par seconde) ; arrêt quand la carte n'est pas à l'écran, **image fixe** avec « réduire les animations ». Le HTML du serveur contient une image fixe (aucune différence d'hydratation).
- La sphère reste **ronde** quelle que soit la police : la largeur d'un caractère est mesurée dans le navigateur (`--g-adv`). Décoratif (`aria-hidden`), la légende « Livraison en Côte d'Ivoire et à l'international » reste lue.
- `TrustStats.tsx` (globe, rotation, mesure de la police), `styles/stage.css` (cartes transparentes, tailles de l'anneau et du globe). `count-up.ts` inchangé (la courbe `quadraticPoint` reste testée).

## Banc de démonstration (`E2E_FAKE_DATA=1`)
- L'accueil ne démarrait plus avec les fausses données (`getHeroMedia` et le service des promotions n'étaient pas simulés) : ajout de `getHeroMedia` dans `e2e/fakes/catalog.queries.ts`, de `e2e/fakes/promotions.service.ts` (aucune promotion) et de `'promotions.service'` dans `FAKED_SERVICES` de `next.config.mjs`. Sans effet hors de ce mode (qui reste interdit en production).

## Vérifications (exécutées)
- **Tests nouveaux ou mis à jour : 92 passent** (`ascii-globe` 17, `donut` 24, `infrastructure-render` 27, `testimonial-wall` 9, `trust-and-smash-layout` 15) + `count-up` 6. Suite complète : 2 031 réussis (1 978 avec boutique-8 seul), **93 en échec, exactement les mêmes 32 fichiers qu'avec boutique-8 tel que reçu** (assets `public/` manquants dans le zip, ex. `smash/jar.glb`, favicons, polices ; client Prisma non généré) : aucune régression.
- `tsc --noEmit` : 240 erreurs, **les mêmes qu'avec boutique-8 seul** (types du client Prisma absents) ; aucune dans les fichiers modifiés.
- Chromium à 1 440 et 390 px : onglet Infrastructure (calme et chargé : critique, limite, ancienne, absente), accueil (chiffres, globe qui tourne, témoignages), aucun défilement horizontal, aucun avertissement d'hydratation ni erreur console (hors polices `/fonts/poppins-*.ttf`, absentes du zip). L'aperçu temporaire utilisé pour la page Infrastructure (données fictives) n'est pas dans le zip.
- **Pas exécuté** : `npx next build`, `prisma generate/validate` (pas de réseau ni de base ici) ; à lancer chez toi.

## À savoir
- Copie par-dessus boutique-8 : **supprime** `src/components/shop/TestimonialsPin.tsx` et `src/lib/shop/testimonial-wall.ts` (liste dans `A_LIRE_fichiers-a-supprimer.txt`).
- Le zip complet ne contient ni `node_modules`, ni `.next`, ni `.env` (seulement `.env.example`).

---

# Rapport des modifications : boutique-8 (4 décembre 2026)

Base : boutique-7. Quatre chantiers : la recherche, les vidéos collées par lien, la fusion des lots 1 (promotions) et 2 (newsletter) venant de `boutique-6-lots1-2.zip`, et celle du classement du jeu et de la suite des pots 3D venant de `boutique-6-fusion-pots-classement-maj.zip`.

## Recherche de la boutique et du back-office
- La loupe du site lit les produits **publiés** dans la base à chaque frappe (dès une lettre), sans tenir compte des accents ni de la casse ; elle cherche dans le nom, la description, les caractéristiques, le conseil d'utilisation et la catégorie, donc « jaune », « marron » ou « orange » trouvent la gamme. Un clic ouvre la fiche (`/produit/<slug>`). Rien trouvé : « Aucun produit ne correspond ». Pendant une promotion, les résultats montrent le **prix promotionnel** (même calcul que la vitrine).
- La loupe de l'admin cherche commandes, clients, produits : référence (avec ou sans tiret), reçu, nom, e-mail, numéro (chiffres), ville, adresse, notes, produit commandé, références de paiement, montants. Plusieurs mots : chacun doit se retrouver quelque part.

## Vidéos du héro et « mode d'utilisation » : dépôt d'un fichier OU lien collé
- **Admin > Héro** et **fiche produit > Vidéo d'utilisation** : une zone « glisse la vidéo ici » (ou appuie pour choisir) et un champ « colle le lien ». Un lien glissé depuis la barre d'adresse sur la zone est aussi reconnu.
- Liens acceptés : YouTube (vidéos, Shorts), TikTok (y compris liens courts `vm.tiktok.com`, suivis côté serveur vers tiktok.com uniquement), Facebook, Instagram (fiche produit seulement : il ne démarre pas seul sur l'accueil), Vimeo, ou un fichier direct `.mp4` / `.webm` / `.mov` en https. La vidéo doit être **publique**. Le lien est nettoyé (suivi publicitaire retiré) avant d'être enregistré.
- **Site** : la fiche produit lit la vidéo dans un cadre au format de la vidéo (large ou vertical). L'accueil la lit en lecture automatique, sans son, en boucle, sans commandes, par-dessus l'affiche d'origine (visible tant que la vidéo n'a pas démarré, et en permanence si le visiteur a demandé de réduire les animations).
- **Aucune migration** : le lien est stocké dans les colonnes existantes (`Product.usageVideoUrl` avec `usageVideoPublicId` vide ; `HeroMedia.url` avec un identifiant `link:<plateforme>:<id>`). Supprimer un lien ne touche pas Cloudinary.
- **Sécurité** : nouvelle route `POST /api/v1/admin/video-link` (même origine + session admin). Le navigateur ne peut pas fournir lui-même un identifiant `link:`. La politique de sécurité (`config/security-headers.mjs`) nomme les cinq plateformes dans `frame-src` et accepte `https:` dans `media-src` pour les fichiers directs ; le test `csp.test.ts` est adapté.
- Fichiers : `lib/video-link.ts`, `server/integrations/video-link.ts`, route `admin/video-link`, `EmbedFrame`, `HeroEmbed`, `VideoDropZone`, `VideoLinkField`, `VideoPreview`, `embed.css`, tests `video-link.test.ts` ; modifiés : schémas produit et héro, services produit et héro, `VideoUploader`, `HeroManager`, `ProductForm`, `FicheSections`, `LandingSections`, `admin-api.ts`, `admin.css`.
- À savoir : Facebook affiche son propre lecteur (il peut montrer ses commandes) ; une vidéo privée ou supprimée chez la plateforme ne se lit pas (le visiteur voit le message de la plateforme, l'affiche d'origine reste derrière sur l'accueil).

## Fusion des lots 1 et 2 (promotions, newsletter)
Fusion à trois voies (boutique-6 d'origine, boutique-8, ton zip) : 100 fichiers repris tels quels, 6 fichiers fusionnés (`LandingSections`, `layout` boutique, `catalog.queries`, `admin-api`, `admin.css`, test du catalogue), tous en **gardant les deux côtés**. Le héros reçoit `media` (héro modifiable, y compris les liens vidéo) et `promo` (bandeau). Migrations : `20261201000000_promotions` et `20261201010000_newsletter` s'ajoutent aux précédentes. Détail des lots ci-dessous.

## Fusion du classement du jeu et de la suite des pots 3D
Fusion à trois voies : 56 fichiers repris, 5 déjà identiques (les pots 3D de la version précédente étaient déjà là), 8 fusionnés automatiquement, 5 conflits résolus à la main en **gardant les deux côtés** : textes de confidentialité (`privacy.ts` : inscription aux offres ET pseudo du jeu, dans les trois listes), `audit.ts` (actions des promotions, de la newsletter et du classement), `admin.css`, test de la tâche quotidienne (étapes newsletter ET purge du jeu), `api-client.ts` (version la plus complète : options de requête). Les 7 modèles 3D mis à jour sont dans `public/assets/smash/`. Migration en plus : `20261203000000_smash_leaderboard`. Détail ci-dessous (rapport d'origine, repris plus bas).

## Pas exécuté dans mon environnement
`npx prisma validate`, `npx prisma generate`, `npm run typecheck`, `npm test`, `npx next build` : à lancer chez toi (ni `node_modules` ni réseau ici). J'ai fait passer à part, par un petit lanceur compatible vitest, les tests purs (liens vidéo, prix des promotions, schémas, liens de newsletter, formulaire de commande) et vérifié l'interface dans un vrai navigateur.

---

## Lots 1 et 2 (reprise du rapport de `boutique-6-lots1-2.zip`)
Base fournie : `boutique-6.zip` (rapports « boutique-21 » du 3 décembre, surveillance des services du lot 4, héro modifiable, frais fixes par zone, e-mail ou WhatsApp). Fusion à trois voies entre boutique-14 (ma base d'origine), ta version et mes lots 1 et 2 : 12 fichiers en conflit, tous résolus en **gardant les deux côtés**, plus les points d'intégration ci-dessous.

### Fusion : ce qui a été décidé
1. **Tâche quotidienne** (`/api/cron/daily`) : nouvelle étape « newsletter » entre « emails » et « retention », à l'emplacement que tu avais réservé. Les e-mails de commande passent toujours avant ; la newsletter a un budget de 10 s dans ce passage ; une panne de la newsletter n'empêche ni la rétention ni le reste.
2. **Surveillance Resend** : le compteur « e-mails envoyés aujourd'hui » additionne maintenant la boîte d'envoi **et** les envois de la newsletter (sinon les seuils d'alerte seraient faux pendant une campagne) ; les échecs aussi.
3. **`service-limits.ts`** (le tien, conservé) : j'ai seulement ajouté `ORDER_EMAIL_DAILY_RESERVE` (40) et `NEWSLETTER_DAILY_CAP`, **dérivé de `RESEND_LIMITS.emails_day`** : changer la limite Resend change le plafond de la newsletter.
4. **`resend.ts`** : repris de ta version (classification des échecs) ; les en-têtes personnalisés et l'envoi par lot sont ajoutés par-dessus, et les échecs d'un lot sont classés comme les autres.
5. **E-mail OU WhatsApp** : la case « recevoir les offres » n'existe que pour le canal e-mail (formulaire de commande, schéma et route de commande ; contact déjà limité à la réponse par e-mail).
6. **Accueil** : le héros reçoit à la fois `media` (ton héro modifiable) et `promo` (bandeau de promotion).
7. **Migrations** : `20261201000000_promotions` et `20261201010000_newsletter` s'ajoutent à `usage_video_and_hero_media` et `monitoring` ; aucune dépendance entre elles et les tiennes. `prisma migrate deploy` applique celles qui manquent.
8. **Tests adaptés à ta version** : `daily-job` (étape newsletter, ordre, panne isolée), `monitoring.service` (comptage additionné), `checkout-form` et `orders.route` (canal e-mail).

Toujours **non exécuté** dans mon environnement : `npx prisma validate`, `npx prisma generate`, `npm run typecheck`, `npm test`, `npx next build` sont à lancer chez toi.


### 1er décembre 2026 : Lot 2, Newsletter (base : `boutique-14.zip` + lot 1)
**Ce que la vendeuse peut faire** : Admin > **Abonnées** (liste filtrée par statut, recherche, suppression définitive, export CSV réservé au compte propriétaire) et Admin > **Campagnes** (jauge d'envoi de chaque annonce). Dans « Nouvelle promotion », le bloc **« Prévenir les abonnées par e-mail »** : ne pas prévenir / tout de suite / au début de la promotion (promotion programmée). La fiche d'une promotion garde un bouton « Prévenir les abonnées » en rattrapage.

**Ce que voit la visiteuse** : formulaire « Recevoir nos offres » dans le pied de page ; case **non précochée** « Je veux recevoir les offres de Meëra Kinks par e-mail » dans le formulaire de contact et dans celui de commande (visible quand on répond ou on est joint par e-mail). **Double opt-in partout** : l'adresse est « en attente » tant que la personne n'a pas cliqué sur « Confirmer mon inscription » ; rien n'est envoyé avant. L'e-mail de confirmation est envoyé au plus **une fois par adresse et par 24 h**. Depuis une commande, **aucun e-mail en plus** : le bouton de confirmation est ajouté à l'accusé de réception déjà prévu.

**Désinscription** : lien en bas de chaque annonce + en-têtes `List-Unsubscribe` / `List-Unsubscribe-Post` (RFC 8058) : un clic dans Gmail ou Apple Mail suffit. Une adresse désinscrite n'est **jamais** réactivée par un ancien lien ; une ré-inscription demande un nouveau consentement et reçoit un **nouveau jeton**.

**Annonce d'une promotion** : « Tout de suite » prépare la campagne à la création de la promotion (une ligne d'envoi par abonnée **active**) et ouvre la page de la campagne, où la jauge **envoie par lots** tant que la page est ouverte (50 e-mails par lot via l'API de lot de Resend, ~25 s par appel). « Au début de la promotion » est lancée par la tâche planifiée. **Une seule annonce par promotion** (`NewsletterCampaign.promotionId` unique + `Promotion.notifiedAt` posé une fois) : prolonger ou relancer une promotion n'en renvoie jamais une deuxième. Une promotion arrêtée **annule** son annonce non terminée ; une promotion terminée n'est plus annoncée.

**Garanties d'envoi**
- **File séparée** (`NewsletterDelivery`) : une campagne ne retarde jamais une alerte de commande. La tâche planifiée traite d'abord les e-mails de commande, puis la newsletter dans son propre `try`.
- **Plafond du jour** = limite Resend du jour − réserve pour les commandes (`src/lib/constants/service-limits.ts` : 100 − 40 = **60 e-mails de newsletter par jour**). Une campagne plus grosse continue le lendemain (tâche quotidienne). À ajuster si l'offre Resend change.
- **Jamais deux fois le même e-mail** : clé unique (campagne, abonnée) ; chaque envoi est **réservé** par une mise à jour conditionnelle avant de partir (l'écran et la tâche planifiée ne peuvent pas envoyer le même e-mail en même temps) ; clé d'idempotence du lot tirée des identifiants des envois.
- **Reprises** avec attente croissante (5 min, 30 min, 2 h, 6 h), abandon après 5 tentatives ; un lot refusé pour une raison définitive (adresse invalide) bascule sur des envois un à un pour isoler la mauvaise adresse.
- Une abonnée **désinscrite entre-temps** est ignorée au moment d'envoyer.

**Protection du formulaire du pied de page** : contrôle d'origine, limite par visiteur (5 par heure, IP pseudonymisée), limite globale (300 par heure), limite par adresse (3 par jour), champ piège (faux succès), validation, et **réponse identique** que l'adresse soit nouvelle, en attente ou déjà inscrite. Journaux sans adresse ni jeton.

**Données et RGPD** : chaque inscription garde la date et la **version du texte** accepté (`NEWSLETTER_CONSENT_VERSION = '2026-12-01'` : la changer dès qu'une phrase de la case ou de la politique change). Inscription **jamais confirmée supprimée après 7 jours** (tâche de rétention, aussi dans la tâche e-mails). **Droit à l'oubli** : l'anonymisation d'un client supprime l'inscription de son adresse (et ses envois, en cascade) ; suppression à la demande dans Abonnées. Les désinscrites sont gardées marquées « désinscrite » (liste d'opposition) jusqu'à suppression sur demande. Journal d'audit : `SUBSCRIBER_DELETED`, `SUBSCRIBERS_EXPORTED`, `CAMPAIGN_CANCELLED` (jamais l'adresse). Textes mis à jour : politique de confidentialité (`src/content/privacy.ts`) et `docs/CONSERVATION-DONNEES.md`. **Textes proposés : à faire valider.**

**Migration** : `20261201010000_newsletter` (tables `NewsletterSubscriber`, `NewsletterCampaign`, `NewsletterDelivery`). Elle s'applique toute seule au déploiement.

**À faire avant le premier envoi réel** : (1) vérifier `meerakinks.com` dans Resend (SPF + DKIM) et mettre `EMAIL_FROM="Meëra Kinks <commandes@meerakinks.com>"` dans Vercel ; (2) renseigner `NEXT_PUBLIC_SITE_URL=https://meerakinks.com` (les liens d'e-mail sont toujours absolus ; sans elle, rien n'est envoyé) ; (3) faire un premier essai avec **deux adresses à toi** (inscription, confirmation, annonce, désinscription en un clic depuis Gmail) ; (4) vérifier dans la documentation de Resend le point suivant, que je n'ai pas pu consulter hors ligne : l'envoi par lot (`POST /emails/batch`, réponse `{ data: [{ id }] }`, en-têtes personnalisés acceptés). Si Resend le refuse, l'envoi bascule tout seul sur des envois un à un (plus lent, même résultat).

**Écarts par rapport au plan (à valider)**
1. **Confirmation par bouton** : le lien de l'e-mail mène à une page « Confirmer mon inscription » avec un bouton, au lieu de confirmer dès l'ouverture du lien (les scanners de liens des messageries ouvrent les adresses et confirmeraient à la place de la personne). Un clic de plus, mais le double opt-in est réel.
2. **Champ piège** : `companyFax` (comme les autres formulaires) au lieu de `hp_trap`.
3. **Annonce « au début de la promotion »** : la tâche planifiée est quotidienne (offre Vercel actuelle) : l'annonce part au premier passage après le début, donc jusqu'à 24 h de retard ; bouton « Prévenir les abonnées » sur la fiche de la promotion pour l'envoyer tout de suite.
4. **Quota** : `src/lib/constants/service-limits.ts` n'existait pas ; je l'ai créé (limite 100 par jour, réserve 40). Les e-mails de confirmation d'inscription et de commande puisent dans la réserve.
5. L'envoi d'une annonce « tout de suite » demande de **garder la page de la campagne ouverte** (ou de laisser la tâche quotidienne finir). Elle s'arrête seule en cas de plafond atteint ou de panne et reprend sans risque.
6. Le choix « recevoir les offres » n'apparaît que lorsque la réponse ou le contact se fait **par e-mail** (sans adresse, il n'a pas de sens). Une adresse déjà inscrite par le pied de page qui coche la case à la commande ne reçoit pas de second e-mail de confirmation.
7. Une personne qui confirme son inscription **après** la création d'une campagne ne reçoit pas cette annonce (la liste est figée à la création) ; elle recevra les suivantes.
8. Pas de route « liste » pour l'administration (la page est rendue côté serveur) ; export CSV réservé au compte propriétaire, comme l'export des commandes.

**Fichiers** : nouveaux : `newsletter.service.ts`, `newsletter-campaign.service.ts`, `newsletter-links.ts`, `constants/newsletter.ts`, `constants/service-limits.ts`, `validation/newsletter.schema.ts`, `content/newsletter.ts`, `NewsletterForm.tsx`, `NewsletterTokenAction.tsx`, `newsletter.css`, pages `newsletter/confirmation` et `newsletter/desabonnement`, routes `api/v1/newsletter` (+ `confirm`, `unsubscribe`), routes admin `newsletter/subscribers` (+ `export`, `[id]`), `newsletter/campaigns/[id]` (`send-batch`, `cancel`), `promotions/[id]/announce`, pages admin `abonnes`, `campagnes` (+ `[id]`), composants `SubscribersList.tsx`, `CampaignPump.tsx`. Modifiés : `schema.prisma`, `resend.ts` (en-têtes et `sendBatch`), `email-templates.ts` (confirmation, annonce, bouton dans l'accusé de réception), `notifications.service.ts`, `promotions.service.ts` et `PromotionForm` / `PromotionDetail` (annonce), `customer-data.service.ts` (oubli et rétention), tâche `send-emails`, `contact` et `orders` (routes, schémas, formulaires), `Footer.tsx`, `AdminNav.tsx`, `admin-api.ts`, `robots.ts` (`/newsletter/` non exploré), `privacy.ts`, `audit.ts`, `.env.example`.

**Tests ajoutés ou adaptés** : `newsletter.service`, `newsletter-campaign.service`, `newsletter.route`, `newsletter.schema`, `newsletter-links`, `newsletter-render`, lot Resend (`sendBatch`, en-têtes), modèles d'e-mail (confirmation, annonce, échappement, bouton de l'accusé de réception), `promotions.service` (annonce), `customer-data.service` (oubli, rétention), `cron.route` (les commandes d'abord, panne de la newsletter sans effet), `orders.route` et `contact.route` (case de consentement), `contact.schema`, `checkout-form`, `seo-indexation`.

**Non exécuté dans mon environnement** (ni `node_modules` ni réseau) : à lancer chez toi, dans cet ordre : `npx prisma validate`, `npx prisma generate`, `npm run typecheck`, `npm test`, `npx next build`. J'ai vérifié la syntaxe de tous les fichiers touchés et exécuté à part les tests purs du lot 1 et de `newsletter-links`.

**Essai à la main (10 minutes, deux adresses à toi)** : s'inscrire depuis le pied de page, recevoir l'e-mail, cliquer « Confirmer » ; vérifier dans Abonnées le statut « Active » ; créer une promotion avec « Tout de suite » ; regarder la jauge de la campagne et l'e-mail reçu (objet, bouton, désinscription) ; cliquer « Se désinscrire » dans Gmail ; vérifier le statut « Désinscrite » ; passer une commande de test en cochant la case avec une adresse e-mail et vérifier le bouton dans l'accusé de réception.

### 1er décembre 2026 : Lot 1, Promotions (base : `boutique-14.zip`)
**Ce que la vendeuse peut faire** : Admin > **Promotions** > « Nouvelle promotion » : nom interne, pourcentage (boutons 10 / 15 / 20 / 25 / 30 / 50 ou saisie libre), « Tout le site » ou « Certaines catégories », début (maintenant ou programmé), fin obligatoire, texte du bandeau facultatif. Un **aperçu des prix** se calcule en direct. Sur la liste : « Arrêter maintenant », détail avec statistiques, changement de la date de fin, du nom ou du texte du bandeau.

**Ce qui change sur le site**
- Les anciens prix sont barrés et le prix promo s'affiche partout (cartes, fiches, catégories, panier, devis), avec le **bandeau** en haut du héros (« −20 % sur Nos soins, jusqu'au 15 décembre à 23 h 59 » + un seul bouton « Voir les offres »). Le bandeau est rendu côté serveur (aucun décalage de mise en page) ; un petit composant le masque dès que la fin est dépassée.
- **Un seul calcul, côté serveur** : `src/lib/shop/promotion-pricing.ts` (fonction pure). Prix promo = prix normal × (1 − %) arrondi aux **50 FCFA**, jamais ≥ au prix normal, jamais < 50 FCFA. Pour un duo ou la gamme, on garde le **prix le plus bas** (pas de cumul). Les variantes sont calculées de la même façon.
- **Facturation** : `quote.service.ts` et `orders.service.ts` lisent les promotions **sans cache**, avec un seul `now` par requête (la commande les lit dans sa transaction). Un prix venu du navigateur n'est jamais utilisé. La commande garde `unitPriceSnapshot` (prix payé), `regularUnitPriceSnapshot` (prix normal) et `promotionId` (seulement si la promotion a vraiment baissé le prix). Les anciennes commandes ne bougent pas.
- **Fin de promotion** : aucune tâche planifiée. « Active » se calcule (non arrêtée, début inclus, fin exclue). Les pages publiques (accueil, fiches, catégories) se régénèrent toutes les **5 minutes** (`revalidate = 300`) et tout de suite au lancement, à l'arrêt et à la prolongation (`revalidatePromotions`). Décalage d'affichage au pire 5 minutes, facturation toujours exacte.
- **Filtre « offres »** (`listShopProducts`) : appliqué après le calcul des prix, donc un produit en promotion en fait partie ; le tri par prix voit le prix promo.
- **SEO** : le JSON-LD de la fiche affiche le prix promo et `priceValidUntil` (date de fin).

**Règles de validation** (messages en français, par champ) : pourcentage entier de 1 à 70 ; nom 1 à 60 caractères ; « catégories » exige au moins une catégorie non archivée ; fin dans le futur, après le début, durée de 90 jours au plus ; **une seule promotion active ou programmée à la fois** (`MAX_ACTIVE_PROMOTIONS`), message « Une promotion est déjà prévue du … au … : arrête-la ou choisis d'autres dates ». Le pourcentage et la portée ne se modifient plus après la création : on arrête et on recrée.

**Journal d'audit** : `PROMOTION_CREATED`, `PROMOTION_UPDATED`, `PROMOTION_STOPPED`. Chaque route : `assertSameOrigin` + `requireAdminApi`.

**Migration** : `20261201000000_promotions` (tables `Promotion` et `PromotionCategory`, colonnes `OrderItem.promotionId` et `OrderItem.regularUnitPriceSnapshot`). Elle s'applique toute seule au déploiement de production (`build:vercel` lance `prisma migrate deploy`). **Aucune nouvelle variable d'environnement.**

**Écarts par rapport au plan (à valider)**
1. Le badge « Offre » des cartes et des fiches reste réservé aux duos et à la gamme : une promotion ajoute prix barrés et bandeau, sans transformer un soin en « offre » (`isOffer` inchangé). Le filtre « offres » inclut bien les produits en promotion.
2. Le message « La promotion est terminée : les prix du panier ont été mis à jour » n'est **pas** livré : le serveur ne sait pas quel prix la visiteuse avait vu. Il faudrait que le panier retienne la promotion vue. La facturation, elle, est exacte. À faire dans un petit complément si tu le veux.
3. Le choix « annonce aux abonnés » n'apparaît pas dans le formulaire (lot 2). Les colonnes `notify` et `notifiedAt` existent déjà (valeur `NONE`) pour éviter une seconde migration ; la relation avec les campagnes arrivera avec le lot 2.
4. « Prolonger » est un champ « Changer la date de fin » (on peut aussi raccourcir) ; impossible sur une promotion terminée ou arrêtée.
5. L'aperçu des prix affiche le **prix actuel** (celui que la cliente paie aujourd'hui), pas le prix normal.
6. Tant que `SHOWCASE_ENABLED` vaut `true` (vitrine actuelle), le bouton « Voir les offres » mène à la section boutique mais ne filtre pas (la vitrine n'a pas de filtre) ; le filtre fonctionne en mode catalogue.

**Fichiers** : nouveaux : `src/lib/shop/promotion-pricing.ts`, `src/lib/constants/promotions.ts`, `src/lib/validation/promotion.schema.ts`, `src/lib/promotion-dates.ts`, `src/content/promotions.ts`, `src/server/services/promotions.service.ts`, `src/components/shop/PromoBanner.tsx`, `PromoClock.tsx`, `src/styles/promo.css`, `src/components/admin/PromotionForm.tsx`, `PromotionsList.tsx`, `PromotionDetail.tsx`, routes `api/v1/admin/promotions` (+ `[id]`, `[id]/stop`), pages `admin/promotions` (+ `nouveau`, `[id]`). Modifiés : `schema.prisma`, `catalog.queries.ts`, `quote.service.ts`, `orders.service.ts`, `catalog-cache.ts`, `LandingSections.tsx`, pages d'accueil, fiche, catégorie et catégories, `layout.tsx` (CSS), `AdminNav.tsx`, `admin-api.ts`, `api-client.ts`, `audit.ts`, `admin.css`.

**Tests ajoutés** : `promotion-pricing` (arrondi, bornes début inclus / fin exclue, plancher et plafond, duo sans cumul, portée, variantes), `promotion.schema`, `promotions.service` (dates, chevauchement, arrêt, prolongation, bandeau, statistiques), `promo-banner-render`, et des cas de promotion dans `quote.service`, `catalog.queries` et `orders.service` (adaptés).

**Non exécuté dans mon environnement** (ni `node_modules` ni réseau) : à lancer chez toi, dans cet ordre : `npx prisma validate`, `npx prisma generate`, `npm run typecheck`, `npm test`, `npx next build`. J'ai seulement vérifié la syntaxe des 38 fichiers touchés et exécuté les tests purs du calcul (26) à part.

**Essai à la main (5 minutes)** : créer une promotion −20 % « Nos soins » qui commence maintenant ; vérifier le bandeau, les prix barrés sur la landing et une fiche ; ajouter un soin au panier (prix promo) et passer une commande de test ; l'arrêter ; vérifier que le prix normal revient à la commande suivante (et sur le site au plus tard 5 minutes après) ; vérifier que la commande de test garde son prix promo.

---

# Rapport des modifications : 4 décembre 2026 (Cosmetic Smash : classement avec pseudo et podium)

Base : `boutique-6` + `boutique-6-pots-glb-maj` (dernière version reçue le 3 décembre 2026). **Une migration Prisma à appliquer** (`20261203000000_smash_leaderboard`). Aucune dépendance ajoutée. Livré en archive de fichiers modifiés ou ajoutés : rien à supprimer.

## Ce qui est fait
- **Classement** : tri **durée tenue (secondes entières) → score → date** (à égalité complète, le premier à l'avoir fait passe devant, `RANK_DATE_ORDER = 'asc'`), un seul passage par joueur (sa meilleure partie), podium des 3 premiers puis liste, place du joueur toujours visible même hors du haut du tableau. Lecture publique mise en cache 30 s.
- **Pseudo sans compte** : 3 à 16 caractères, lettres latines, chiffres, espace, `_` et `-`, au moins 2 lettres ; unicité insensible à la casse, aux accents et aux chiffres « déguisés » (0/o, 1/i, 3/e…) ; mots interdits et noms réservés (boutique, équipe, AKATech…) refusés sans bloquer les noms ordinaires (Nigeria, Cassandra…). Le pseudo est lié à l'appareil par un cookie HttpOnly (`meera_smash`, 365 jours, seul le hash est stocké). Changer de pseudo, supprimer son pseudo et ses parties, et **« Jouer sans classement »** sont possibles.
- **Anti-triche côté serveur** : chaque partie est annoncée (`/session`) puis envoyée (`/score`) une seule fois ; le serveur vérifie la durée (≥ 4 s, ≤ 2 h, cohérente avec l'horloge), un budget de pots cohérent avec la durée, et le rapport score / pots coupés / série. Une partie refusée est conservée avec sa raison. Limites de débit par IP et par joueur.
- **Base de données (PostgreSQL / Neon)** : tables `GamePlayer` et `GameSession` (+ enum `GameSessionStatus`), classement dénormalisé sur le joueur.
- **Interface** : formulaire de pseudo avant la première partie, fin de partie avec la place, bouton « Classement », panneau podium + liste + profil (changer / supprimer). « Annuler » dans le changement de pseudo ramène au classement.
- **Administration** : `/admin/classement` pour masquer, rétablir ou supprimer un joueur (journalisé), c'est le filet de sécurité si quelqu'un triche.
- **Conformité** : pages Confidentialité, Cookies, CGU et Mentions mises à jour (cookie de jeu, pseudo public, conservation) ; purge quotidienne ajoutée à la tâche existante ; `docs/CONFORMITE-LEGALE.md` et `docs/CONSERVATION-DONNEES.md` à jour. Détails dans `docs/JEU-CLASSEMENT.md`.

## Choix à confirmer (🟡 À VALIDER)
- Tous les **nouveaux textes** (`LANDING.smash.board`, pages légales).
- **Durées de conservation proposées** : joueurs inactifs 24 mois, historique des parties 180 jours, parties abandonnées 48 h (`SMASH_RETENTION`).
- **Égalité parfaite** : le plus ancien passe devant (pour l'inverse : `RANK_DATE_ORDER = 'desc'`).
- **Pseudo lié à l'appareil / navigateur** (pas de compte) : changer de navigateur ou vider les cookies = nouveau pseudo.
- Les **listes de mots** de `src/lib/smash/pseudo-words.ts` sont à relire et compléter.

## Limite connue (honnêteté)
Le jeu tourne dans le navigateur : **aucun contrôle serveur ne peut prouver qu'une partie a été jouée à la main**. Un robot parfait ne perdrait jamais (la partie n'a pas de fin naturelle, plafond de 2 h). Les contrôles rendent la triche grossière impossible ; la modération admin traite le reste.

## Tests et vérifications
- **197 nouveaux tests** (pseudo, plausibilité, classement, cookie, routes API, service, modération, rendu de l'interface, et **8 tests SQL exécutés sur un vrai moteur PostgreSQL (PGlite)** qui rejouent la migration et les requêtes de classement) ; 238 tests verts sur les 12 fichiers touchés (avec les tests légaux et de tâche quotidienne mis à jour).
- Sur la suite complète, **aucun nouvel échec par rapport à la base** : les échecs restants viennent de l'environnement de test (client Prisma non généré, variables d'environnement, dossier `public/` absent), identiques avant et après.
- Interface vérifiée dans Chromium, téléphone (390 px) et ordinateur : pseudo refusé, pseudo pris, partie, fin de partie, classement avec podium, changement, suppression. Un défaut trouvé et corrigé (« Annuler » fermait tout le panneau) ; un retour à la ligne au milieu d'un pseudo long sur le podium corrigé en CSS.

## Ce qui n'a PAS été vérifié
- **`prisma validate` / `prisma generate` n'ont pas pu tourner** (moteurs Prisma non téléchargeables ici). Le SQL de la migration est validé sur PGlite, mais pas par Prisma lui-même. Le typage du service n'est pas vérifié sans client généré (quelques `TS7006` de même nature que ceux déjà présents dans la base).
- **La migration n'est pas appliquée sur Neon**, rien n'est déployé.
- Le jeu n'a pas été joué sur un vrai téléphone ni testé avec de vrais joueurs ; l'interface a été testée avec une API simulée.

## À faire de ton côté
1. Copier les fichiers, puis `npx prisma migrate deploy` et `npx prisma generate` (m'envoyer l'erreur éventuelle), `npm test`.
2. Essayer sur téléphone : pseudo, partie, place, changer de pseudo, supprimer, puis `/admin/classement`.
3. Valider les textes, les durées de conservation, le départage par la date et les listes de mots.

---

# Rapport des modifications : 3 décembre 2026 (suite : coupe des pots sans doublon, plateau épinglé pendant la partie)

Base : `boutique-6.zip` + le lot « pots 3D » ci-dessous + le classement du 4 décembre (au-dessus), réunis dans la même archive. Aucune migration Prisma, aucune dépendance ajoutée, aucun `.glb` existant modifié.

## 1. Un pot coupé ne se duplique plus
**Cause** (reproduite image par image avec le vrai chargeur WebGL du jeu) :
- Les moitiés des fichiers `*-cut.glb` sont des **coques creuses**, sans face de coupe. Pour « montrer la coupe », chaque moitié pivotait de presque 90° (1,42 rad) : on regardait alors l'intérieur de la coque, qui porte la même étiquette que l'extérieur et occupe toute la largeur du pot. Résultat : deux pots entiers côte à côte, d'où l'impression de duplication.
- Deuxième défaut, qui masquait le premier : les **pots ronds** produits avec `--round` (Velvet, Fluffy Kinks 120 g, et le pot `jar` s'il vient du même outil) ont leurs faces tournées **vers l'intérieur** (volume signé -0,70 et -0,66 ; tous les autres modèles sont dans le bon sens). Le jeu compensait en retournant les normales, mais ne pouvait plus distinguer l'intérieur de l'extérieur.

**Corrections** (aucun fichier `.glb` retouché : cela marche aussi pour les pots déjà livrés) :
- `gl3d.ts` : au chargement, `signedVolume` détecte chaque groupe retourné (entier, moitiés, crème, séparément) ; `reverseWinding` et des normales inversées le remettent à l'endroit.
- `gl3d.ts` (shader) : ce qu'on voit de l'intérieur d'une moitié est désormais la **face de coupe**, une surface plate de crème teintée comme le disque de crème (`capAlbedo`), éclairée selon la normale du plan de coupe. Le bocal piège est exclu : il a ses propres faces de coupe. `render.ts` fournit la crème de la catégorie.
- `pose.ts` : `CUT.swingYaw` 1,42 → 0,85 rad et `CUT.spread` 0,16 → 0,28. Chaque moitié garde son étiquette visible sur la paroi extérieure, montre sa face de coupe en crème, et le disque de crème se voit entre les deux.

## 2. Plateau épinglé pendant la partie, page libre en dehors
- `smash.css` : tant que la partie tourne (`data-smash="running"`), le canvas passe en `touch-action: none` : un glissement dessus tranche sans faire bouger la page ni déclencher « tirer pour actualiser ». Accueil, pause et fin restent en `pan-y`. Rien d'autre n'est verrouillé : toucher en dehors du plateau (titre, compteurs, boutons, consigne, marges) fait défiler la page.
- **Cela remplace la décision de P-63 / D-33** (« le défilement n'est jamais bloqué », option « aucun défilement sous le doigt pendant la partie » écartée). `README.md`, le commentaire de `game.ts` et `docs/cahier_des_charges_boutique_ecommerce_v3_0.md` sont mis à jour ; les versions v2_8 et v2_9 du cahier des charges ne le sont pas. Conséquence : pendant une partie, on ne fait plus défiler la page en glissant sur le plateau (toucher à côté, ou mettre en pause).

## Tests
- Ajoutés : `smash-3d` (+5 : sens des faces, retournement, face de coupe, angle de coupe) et `smash-touch` (4 : pan-y hors partie, `none` sur le plateau seul pendant la partie, rien d'autre verrouillé, aucun `preventDefault` sur les gestes). Ces derniers échouent bien si l'on retire la règle ou si l'on verrouille toute la carte.
- **Exécutés ici** : 159 tests du jeu (`tests/unit/smash-*`) passent, `tsc` ne signale aucune erreur dans `src/lib/smash` ni dans ces tests.
- **Vérifiés dans Chromium** : coupe rendue image par image avec le vrai `gl3d.ts` (Velvet, Fluffy Kinks 120 g, SLIK, pompe) ; gestes tactiles émulés sur une page reproduisant la règle CSS : accueil → la page défile de 323 px, partie en cours sur le plateau → 0 px, pause → elle défile, partie en cours en dehors du plateau → elle défile de 323 px.

## Ce qui n'a PAS été vérifié
- `jar`, `dropper` et `bottle` (`.glb`) ne sont pas dans l'archive : je n'ai pas vu leur coupe. Le correctif traite les deux cas (à l'endroit ou retourné), mais le test « entier et moitiés dans le même sens » tourne sur tes vrais fichiers : s'il échoue pour l'un d'eux, c'est que ce modèle est incohérent.
- Le blocage du défilement n'a pas été essayé sur un vrai téléphone ni sur le site complet (Safari iOS compris), seulement sur une page de test avec la même règle CSS.

## À faire de ton côté
1. Copier les fichiers, `npm test`.
2. Sur téléphone : lancer une partie, glisser sur le plateau (la page ne bouge pas), toucher à côté (elle défile), couper les neuf pots (jar, dropper, bottle surtout) et regarder les moitiés.
3. Si l'angle ou l'écartement des moitiés ne te plaît pas, ce sont `CUT.swingYaw` et `CUT.spread` dans `pose.ts`.

---

# Rapport des modifications : 3 décembre 2026 (pots 3D du mini-jeu : Velvet, Fluffy Kinks 120 g, SLIK)

Base : `boutique-6.zip` (dernière version du projet reçue le 3 décembre 2026, qui contient déjà le lot boutique-21 et la mise à jour du 2 décembre). Aucune migration Prisma, aucune dépendance ajoutée. Livré en archive de fichiers modifiés : rien à supprimer.

## Ce qui est fait
- **Trois pots de plus dans le mini-jeu** (neuf contenants au lieu de six), chacun en deux fichiers (entier + coupé en deux avec le disque de crème), allégés avec `tools/optimize-product-glb.py` :
  - `velvet` : pot de Velvet (250 ml), 2 400 triangles, 215 Ko (source : 18 493 triangles, 11 Mo).
  - `fluffy` : pot de Fluffy Kinks 120 g (nouveau modèle), 1 680 triangles, 185 Ko (source : 18 164 triangles, 2,8 Mo).
  - `slik` : flacon de SLIK (250 ml), 3 786 triangles, 277 Ko (source : 30 816 triangles, 2,5 Mo).
  - Au total **+677 Ko** (6 fichiers), chargés comme les autres, au premier « Jouer » seulement. Une seule texture de couleur par pot (1 024 × 512 pour les pots ronds, 512 × 512 pour SLIK) ; rugosité et métal sont résumés par un facteur, les textures de normales sont abandonnées.
- **Câblage** : `POT_KINDS` (`engine.ts`), `POT_MODEL_FILES` et `TINT_CONFIG` (`gl3d.ts`, teint léger comme les autres produits), `POT_MATERIAL` (`pots.ts` : verre pour Velvet et Fluffy Kinks, plastique pour SLIK, ce qui règle l'éclat et le son de la coupe). Sans WebGL, le jeu dessine Velvet et Fluffy Kinks comme le pot de crème, SLIK comme le flacon.
- `public/assets/smash/README.md`, `docs/JEU-ENDURANCE.md` et les exemples de `tools/optimize-product-glb.py` sont à jour.

## Choix à connaître
- **Fluffy Kinks existe maintenant deux fois** dans le jeu : l'ancien pot (`jar`) et le nouveau (`fluffy`). Ils tombent tous deux au hasard. Pour n'en garder qu'un, retirer l'autre de `POT_KINDS`.
- **Velvet** : l'outil lit `meera_kinks_velvet_250ml_optimise`. Le fichier `…_detaille` (gltfpack) utilise le filtre meshopt `EXPONENTIAL`, que `tools/meshopt_decode.py` ne sait pas décoder ; les deux contiennent le même maillage.
- **Étiquette de Fluffy Kinks 120 g** : un peu plus floue que celle de Velvet, parce que sa texture d'origine est deux fois plus petite (2 048 px contre 4 096). Lisible à la taille du jeu ; on peut augmenter `ATLAS_W, ATLAS_H` dans l'outil si besoin, au prix du poids.
- Les noms de matériaux des trois fichiers indiquent Tripo : vérifier leurs conditions d'utilisation commerciale (déjà à faire pour les autres pots).

## Tests
- Mis à jour : liste des fichiers livrés (vingt `.glb`), nombre de contenants et matériaux (`smash-pots`), budget de poids de `smash-3d` (1,6 Mo → 2,3 Mo pour les neuf contenants), commentaire de `smash-streak`. Les contrôles existants s'appliquent aux nouveaux pots sans changement : moitiés recollées au plan x = 0, disque de crème, moins de 6 000 triangles.
- **Exécutés ici** (sur `boutique-6` + ces fichiers) : les 150 tests du jeu (`tests/unit/smash-*`) passent, `tsc` ne signale aucune erreur dans `src/lib/smash` ni dans ces tests. Sur la suite complète, les échecs restants viennent de l'environnement de test (variables d'environnement absentes, dossier `public/` absent de l'archive : favicon, `jar.glb`…), pas de ces fichiers. Les trois pots ont aussi été affichés avec le vrai chargeur WebGL du jeu (`gl3d.ts`) dans Chromium : entiers, penchés, et coupés avec leur disque de crème.

## Ce qui n'a PAS été vérifié
- `boutique-6.zip` n'a pas de dossier `public/` : les `.glb` déjà présents chez toi (`jar`, `dropper`, `bottle`, `tube`, `spray`, `pump`, `trap`) n'y étaient pas. J'ai testé avec ceux de `boutique-21` (tube, spray, pompe, piège) et des copies temporaires pour `jar`, `dropper` et `bottle`, non livrées. Le budget de 2,3 Mo suppose les ~1,5 Mo déjà présents chez toi (+ 677 Ko).
- Le jeu n'a pas été joué en entier (équilibre, fréquence d'apparition des neuf contenants, rendu sur un vrai téléphone).

## À faire de ton côté
1. Copier les fichiers (rien à supprimer, aucune migration), `npm test`.
2. Jouer quelques parties : vérifier que Velvet, Fluffy Kinks 120 g et SLIK apparaissent, face à l'écran, et se coupent proprement.
3. Décider si l'ancien pot `jar` reste à côté de `fluffy`.

# Rapport des modifications : 3 décembre 2026 (boutique-21 : recherche corrigée, prix de la fiche, e-mail OU WhatsApp, admin)

Base : `boutique-20-complet.zip` (surveillance des services, smash v2, logo/Lenis, gooey, mur de témoignages), à laquelle j'ai appliqué ce lot. Aucune migration Prisma.

## Ce qui est fait
- **Barre de recherche du header (landing) : on peut enfin écrire dedans.** Cause : le champ était masqué (`visibility: hidden`) au moment où le clic essayait d'y placer le curseur. Il reste maintenant simplement non cliquable tant que la barre est fermée, et le curseur y est posé **après** l'ouverture. Vérifié dans un navigateur (téléphone et ordinateur) : la saisie passe.
- **Fiche produit (slug)** : sous le titre, une offre garde son **ancien prix barré** et l'étiquette « Économie » ; les boutons (principal et barre collée) affichent **le prix réel seulement** (plus de montant barré dedans).
- **Panier / confirmation de commande : on choisit entre WhatsApp ou e-mail** (aucun choix présélectionné, message d'erreur si on ne choisit pas).
  - **WhatsApp choisi** : seul le numéro est demandé ; après la commande, WhatsApp s'ouvre automatiquement vers la vendeuse (comme avant).
  - **E-mail choisi** : seule l'adresse est demandée ; **aucune redirection WhatsApp** ; la vendeuse reçoit l'alerte par Resend (`NEW_ORDER_SELLER`, qui part toujours) et le client reçoit son accusé par e-mail ; la page de confirmation le dit clairement.
  - La validation est refaite côté serveur (`contactChannel` obligatoire).
- **Admin, en-tête** : sur ordinateur, plus d'en-tête visible (ni fond, ni logo, ni bouton) : seule la **loupe gooey** reste en haut à droite ; le bouton « Boutique » est retiré **sur ordinateur et téléphone** (le lien reste dans le menu du compte). Sur téléphone, le logo est à gauche et la loupe à droite ; en s'ouvrant, la barre efface le logo derrière elle.
- **Admin, recherche gooey** (même effet que sur le site) vers la nouvelle page `/admin/recherche?q=…` : commandes (référence CMD-…, nom, téléphone, e-mail, produit commandé, **montants** : total, sous-total, livraison, acompte, ligne, paiement), clients (nom, téléphone, e-mail) et produits (nom, adresse, **prix** normal ou promo). 12 résultats par groupe avec le total exact et un lien vers la liste complète.
- **Vidéo d'utilisation (admin)** : le formulaire produit/duo/gamme contenait déjà la section, mais elle était au milieu d'un long formulaire, sans repère. Ajouts : lien « ↓ Aller à la vidéo d'utilisation » en haut du formulaire, section encadrée en pointillés (`#video`), bouton « Ajouter une vidéo » plus visible, et **pastille « Vidéo ✓ / Sans vidéo »** sur chaque ligne de la liste des produits.
- **Analytics** : la liste « Derniers visiteurs » est **paginée** (15 par page, sur la période choisie, avec le nombre total) ; la page et la période se conservent d'une page à l'autre.
- **Corbeilles (compte propriétaire uniquement)** : « Corbeille des commandes annulées » (page Commandes) et « Corbeille des clients » (page Clients) : case de confirmation obligatoire, suppression définitive, journal d'audit (nombres seulement, jamais de donnée client).
  - Une commande annulée dont **de l'argent est encore encaissé sans remboursement n'est jamais supprimée** (elle est comptée « gardée »).
  - Un client n'est supprimé que s'il n'a **plus aucune commande** (la base l'impose déjà) : pour retirer aussi les clients dont toutes les commandes étaient annulées, vider d'abord la corbeille des commandes, puis celle des clients.
- **« Total à confirmer »** : les commandes anciennes sans total enregistré affichent maintenant sous-total + frais de la zone (frais fixes), suivi de « (estimé) », dans la liste, le tableau de bord et la fiche client. Les règles de paiement continuent d'utiliser le vrai total.

## Choix à connaître
- **Client « e-mail »** : la base exige un identifiant unique par client (`Customer.phone`). Sans WhatsApp, la fiche est identifiée par `email:<adresse>` (pas de migration). Partout où le numéro s'affiche, on lit « Non communiqué (e-mail) » ; aucun lien WhatsApp n'est tiré de cette valeur ; l'export Excel/CSV laisse la colonne vide. **Limite** : « Effacer un client » (page Données clients) se fait par numéro : pour un client « e-mail », l'effacement sur demande par numéro ne le retrouve pas.
- Si une même personne commande une fois par WhatsApp et une fois par e-mail, elle aura deux fiches clients.
- La recherche admin d'un montant cherche aussi des numéros contenant ces chiffres (ex. « 12500 »).

## Tests
- Ajoutés/mis à jour : choix du moyen de contact (schéma, formulaire, rendu, service de commande, confirmation, e-mails), prix de la fiche et boutons, recherche admin (lecture du texte, requêtes), montant estimé, en-tête admin, corbeilles (service simulé), pagination des visiteurs, aides « client e-mail ».
- **Exécutés ici** : seulement des vérifications de logique pure (lecture du texte de recherche, montant estimé, aides téléphone/WhatsApp) et la saisie dans la barre, dans un navigateur. **La suite complète (vitest) n'a pas pu tourner** (pas d'installation possible ici) : lance `npm test` de ton côté. Contrôle de types : aucune erreur propre aux fichiers modifiés, hormis celles dues à l'absence des types React/Node/Prisma dans mon environnement.

## Ce qui n'a PAS été vérifié
- Aucune page admin n'a été ouverte avec de vraies données (recherche, corbeilles, pagination) ; l'en-tête a été vérifié sur une page de test avec les vrais fichiers CSS.
- Le parcours de commande complet (WhatsApp / e-mail) n'a pas été joué contre une vraie base ni Resend.

## À faire de ton côté
1. Copier les fichiers (rien à supprimer, aucune migration), `npm test`, puis déployer.
2. Passer une commande test en choisissant **e-mail** (vérifier l'alerte vendeuse et l'absence de WhatsApp), puis une en choisissant **WhatsApp**.
3. Ouvrir `/admin/recherche?q=CMD`, la corbeille des commandes annulées et celle des clients.

# Rapport des modifications : 2 décembre 2026 (lot 4 du plan : surveillance des services, `/admin/infrastructure`)

Base : `boutique-19-smash-v2-complet.zip`, livré ici fusionné sous le nom **boutique-20**. **Cette base ne contient ni promotions ni newsletter** (aucune table, aucun service, aucune page ; sa dernière migration est `20261201000000_usage_video_and_hero_media`). Le lot 4 est donc fusionné seul, sans m'appuyer sur aucun lot précédent. Le lot 4 a été écrit sur `boutique-10` puis fusionné ici ; les fichiers touchés des deux côtés sont listés à la fin de cette section. Documentation complète : `docs/MONITORING.md`.

## Ce qui est fait
- **Page `/admin/infrastructure`** (compte propriétaire, entrée « Infrastructure » dans le menu) : quatre cartes (Neon, Cloudinary, Vercel, Resend) avec, pour chaque mesure, la valeur, la limite, la barre, le niveau écrit en toutes lettres (Normal, Attention, Avertissement, Critique, Limite atteinte), l'étiquette de source (API, Base, Comptage, Saisie) et la date. Un bandeau de santé (temps de réponse de la base, dernière collecte, dernier passage de la tâche quotidienne), un résumé de ce qui dépasse 70 %, un historique de 30 jours (mêmes courbes que le tableau de bord) et le bouton **Actualiser** (une collecte par minute au plus).
- **Un service qui ne répond pas n'empêche pas les autres** : la carte affiche « Erreur du fournisseur » avec la raison, ou « Non configuré » avec les variables manquantes. Aucun message ne contient de clé, d'adresse appelée ni de corps de réponse.
- **Alertes e-mail** à 70, 85, 95 et 100 %, **une par niveau, par mesure et par mois** (clé unique en base). L'alerte et sa ligne d'e-mail naissent dans la même transaction. Elles passent par la boîte d'envoi existante (nouveau type `MONITOR_ALERT`). Sans adresse de notification dans les paramètres, rien n'est « consommé » : l'alerte partira dès qu'une adresse existera.
- **Vercel** : lecture par l'API de facturation si `VERCEL_TOKEN` existe, sinon **saisie manuelle datée** (formulaire dans la carte). Rappel « offre Hobby : usage non commercial » tant que `VERCEL_PLAN` vaut `'hobby'`.
- **Tâche quotidienne unique `/api/cron/daily`** (06:00 UTC) : collecte, puis envoi des e-mails en attente, puis rétention. Une étape en échec n'empêche pas les suivantes.
- **Limites des offres gratuites relues sur les pages des fournisseurs le 2026-12-01**, toutes dans `src/lib/constants/service-limits.ts` (source et date à côté de chaque valeur). Rien n'est écrit en dur ailleurs.
- Migration `20261201020000_monitoring` : deux tables (`ServiceUsageSnapshot`, `ServiceAlert`), deux types, une valeur ajoutée à `EmailType`. Rien n'est supprimé.
- Fichiers : voir la liste à la fin de `docs/MONITORING.md`. Modifiés ailleurs : `notifications.service.ts` et `email-templates.ts` (alerte), `AdminNav.tsx`, `TrendChart.tsx` et `admin-chart-format.ts` (unités octets et décimales), `admin-api.ts`, `env.ts`, `audit.ts`, `admin.css`, `.env.example`, `vercel.json`.

## Écarts avec le plan, et pourquoi
- **`vercel.json` ne planifie plus que `/api/cron/daily`** (le plan le prévoyait). Les routes `send-emails` et `retention` restent appelables à la main. Jusqu'ici `vercel.json` ne planifiait que `send-emails` (la doc de rétention annonçait un cron de rétention qui n'y était pas) : **la rétention s'exécute donc désormais chaque jour**. La purge des clients reste fermée tant que `RETENTION_PURGE_ENABLED=1` n'est pas posé. Le test existant `cron.route.test.ts` vérifiait le contenu exact de `vercel.json` : je l'ai mis à jour.
- **Pas de nouvelle table pour l'état des services** : l'état de chaque service et le dernier passage de la tâche sont relus dans le journal d'audit (actions `MONITORING_COLLECTED` et `DAILY_JOB_RUN`).
- **`VERCEL_PROJECT_ID` non retenue** : les quotas Vercel sont par équipe, pas par projet. Variables ajoutées : `NEON_API_KEY`, `NEON_PROJECT_ID`, `VERCEL_TOKEN`, `VERCEL_TEAM_ID` (toutes facultatives).
- **Resend compte nos envois, pas ceux du formulaire de contact** : ce formulaire part directement chez Resend, sans ligne en base. Le compteur le dit sous la mesure. Le lot 2 (campagnes) devra ajouter ses envois au compteur ; l'emplacement est réservé dans `daily-job.service.ts`.
- **Mode « Simulation » (données de démonstration) non fait** : le plan le disait optionnel.
- **Neon Free : 1 Go**, d'après la FAQ du fournisseur (mise à jour le 2026-11-03). Certaines pages anciennes de Neon indiquent encore 0,5 Go : à confirmer dans ta console.

## Tests
- **142 tests exécutés ici, tous passés** : niveaux et bornes (37), collecteurs sur réponses simulées de chaque fournisseur (29), service de collecte et d'alertes sur une base simulée qui reproduit l'unicité et les transactions (34), tâche quotidienne (8), e-mail d'alerte (8), saisie manuelle (5), rendu des cartes (14), et le branchement `MONITOR_ALERT` dans la boîte d'envoi (7).
- **Écrits mais non exécutés ici** (ils utilisent `vi.mock` et demandent l'installation complète) : `monitoring.routes.test.ts` (routes Actualiser, saisie, cron quotidien), `notifications.monitor.test.ts` (le même scénario que les 7 ci-dessus, exécuté via une copie adaptée), et la modification de `cron.route.test.ts`. Le reste de la suite existante n'a pas été relancé.
- Contrôle de types TypeScript sur tous les fichiers du lot : aucune erreur propre au lot ; restent seulement celles dues à l'absence des types React, Node et Prisma dans mon environnement (dont une, `composeEmail`, identique dans l'archive d'origine).

## Ce qui n'a PAS été vérifié
- **Aucune des API Neon, Cloudinary et Vercel n'a été appelée pour de vrai** (pas de réseau). Les formats de réponse viennent de leur documentation et sont testés sur des réponses simulées. Le rapprochement des lignes de l'API de facturation Vercel se fait sur leur texte (« Fast Data Transfer », « Edge/CDN Requests », « Function Invocations ») : une ligne non reconnue est ignorée, jamais devinée.
- **La page n'a pas été ouverte dans un navigateur** : le rendu des cartes est testé, pas l'aspect visuel (mise en page, barre de menu mobile). Avec Infrastructure, le menu du bas du compte propriétaire compte 11 icônes : à regarder sur téléphone.
- La migration n'a pas été appliquée sur une vraie base.

## À faire de ton côté
1. Déployer : le build de production applique la migration (`prisma migrate deploy`) et régénère le client.
2. Vérifier sur Vercel que `CRON_SECRET` existe et que le cron `/api/cron/daily` apparaît dans l'onglet Cron Jobs.
3. Ouvrir `/admin/infrastructure` et cliquer sur **Actualiser** : c'est la première vraie lecture. Comparer les chiffres avec les consoles Neon (heures de calcul) et Cloudinary (crédits).
4. Facultatif : créer `NEON_API_KEY` et `NEON_PROJECT_ID` (heures de calcul, transfert) et `VERCEL_TOKEN`. Sans eux, la carte Neon montre la taille de la base et la carte Vercel passe par la saisie manuelle.
5. Vérifier que l'adresse de notification des paramètres est remplie : c'est elle qui reçoit les alertes.

# Rapport des modifications : 2 décembre 2026 (boutique-18 : mur de témoignages épinglé sur ordinateur)

Base : `boutique-17.zip` (ta dernière version + loupe et achat gooey). Aucune migration, aucune nouvelle dépendance.

## Ordinateur (900 px et plus, animations non réduites) : un écran épinglé
- La section **Témoignages** devient un **écran entier collé** (`position: sticky`) : le titre reste en haut, et trois colonnes de témoignages **montent au rythme du défilement**. Dans l'ordre : d'abord les **retours écrits** déjà là (du plus récent au plus ancien), puis les **captures d'écran** publiées dans le back-office. Les futures captures s'ajoutent à la suite, sans rien toucher.
- Tant que le dernier témoignage n'est pas passé, la page ne bouge pas ; ensuite elle reprend son cours. Remonter fait redescendre le mur. Une fine barre de progression sous le mur montre l'avancement.
- Le haut et le bas du mur s'effacent (masque) et chaque carte est inclinée d'un degré, comme des messages posés en vrac. Les colonnes ont leur propre course : elles arrivent en bas ensemble (colonnes équilibrées à l'avance d'après la hauteur estimée, puis mesurées dans le navigateur).
- **Lenis** : le mur lit les événements de défilement de la page, donc il suit le défilement doux sans y toucher (pas de seconde animation par-dessus).
- Durée de l'épinglage = course de la plus longue colonne, au moins 60 % de la hauteur de l'écran (même avec peu de témoignages, il y a un vrai arrêt).
- Le mur n'est monté qu'après l'affichage : le HTML du serveur ne contient pas de texte en double (SEO inchangé).

## Téléphone, petite tablette, « mouvement réduit » : inchangé
- Mêmes cartes balayées au doigt et même slide de captures (flèches, bouton Pause).
- **Défilement automatique toutes les 4 s** (avant 4,5 s pour les captures ; les retours écrits n'avançaient pas seuls) : `useAutoSlide` pour les retours écrits (`VoicesRegion`), `AUTOPLAY_INTERVAL_MS = 4000` pour les captures. Il s'arrête quand la visiteuse touche, survole ou navigue au clavier (reprise après 9 s), quand la rangée est hors écran, onglet caché, ou « mouvement réduit ».

## Fichiers
- Nouveaux : `lib/shop/testimonial-wall.ts` (répartition en colonnes, progression : fonctions pures), `components/shop/TestimonialsPin.tsx`, `useAutoSlide.ts`, `VoicesRegion.tsx`, `tests/unit/testimonial-wall.test.tsx`.
- Modifiés : `LandingSections.tsx` (`Testimonials`), `ClientFeedback.tsx` (`VoiceCard` extrait, partagé avec le mur), `lib/shop/slider.ts`, `styles/testimonials.css`, `SmoothScroll.tsx` (commentaire).
- Rien n'a pu être exécuté ici (pas de `node_modules`) : lance `npm test` et `npx tsc --noEmit`. Le rendu du mur a été vérifié sur une page de test statique avec les mêmes CSS (début, milieu, fin, 1440 px).

---

# Rapport des modifications : 2 décembre 2026 (boutique-17 : recherche et achat en « gooey »)

Base : `boutique-16.zip` (avec ta mise à jour logo + Lenis fusionnée). Aucune migration, aucune nouvelle dépendance.

## L'effet « gooey » (repris de rabbit-shop)
- Dans `rabbit-shop-1.zip`, l'effet est le **ressort** de `ContactMorphButton` (une pastille qui se déploie en panneau avec un petit rebond). Il est repris tel quel : `src/lib/shop/spring.ts` (même raideur 0,18 et même frottement 0,65) et `src/components/shop/useSpringVar.ts` (anime une seule variable CSS `--p`, de 0 = fermé à 1 = ouvert, sans re-rendu React ; si le visiteur a demandé de réduire les animations, la valeur saute directement).
- Rabbit-shop n'a pas de filtre SVG : pour l'aspect « goutte qui se détache », j'ai ajouté `GooFilter.tsx` (flou + seuil sur la transparence). Il s'applique à des formes pleines de même couleur, jamais au texte : le texte et les boutons sont sur une couche à part, nette.
- Tout le CSS est dans `src/styles/gooey.css` (importé dans le layout de la boutique).

## Loupe dans l'en-tête
- Le bouton **Commander** (qui menait à la boutique) est retiré de l'en-tête, remplacé par une **loupe** (`HeaderSearch.tsx`). Au clic, la barre de recherche sort de la loupe vers la gauche en gooey (sur téléphone elle passe sur le logo jusqu'au bord de l'écran ; sur ordinateur elle fait au plus 26 rem).
- Le contour marron suit la forme liquide (deux couches : fond marron, puis fond clair 2 px plus petit).
- Entrée ou la loupe (quand il y a du texte) lance la recherche ; Échap, un clic ailleurs, ou la loupe sans texte referme la barre.
- Sur la landing, le catalogue se filtre tout de suite et la page descend sur la boutique (le catalogue écoute l'événement `meera:shop-search`, les filtres en cours sont remplacés : on cherche dans tout le catalogue). Sur une autre page (fiche produit, aide…), on retourne sur `/?q=…#boutique`, qui affiche le catalogue déjà filtré. Le champ de recherche déjà présent dans le catalogue reste.
- Helpers testés dans `lib/shop/search.ts` : `SHOP_SEARCH_EVENT`, `cleanShopQuery`, `shopSearchHref`. Les règles CSS `.header-shop` sont supprimées.

## Fiche produit : quantité cachée, prix sur les boutons
- Le **prix n'est plus écrit sous le titre** : il est sur les boutons (`ProductFiche.tsx` : `FichePrice … savingOnly`). Seule l'étiquette « Économie » d'une offre est conservée (dis-moi si tu préfères la retirer aussi).
- La ligne « Quantité » et le sélecteur « − 1 + » sont **cachés** : au départ, un seul grand bouton « Ajouter au panier ↗ » avec le prix dessus (ancien prix barré pour une offre).
- Au clic : **1 exemplaire est ajouté au panier** et le sélecteur sort du bouton en gooey. Le bouton devient « Voir le panier ↗ » (après un « Ajouté ✓ » de 1,8 s), avec le total de la ligne ; il ouvre le panier. Le sélecteur règle la quantité du panier ; **− à 1 retire le produit** et le sélecteur rentre dans le bouton.
- Si le produit (ou l'option choisie, ex. pot/taille) est déjà dans le panier à l'arrivée sur la page, le sélecteur est déjà sorti (sans animation). Le texte « Déjà dans votre panier » est supprimé.
- Barre collée en bas (téléphone) : le prix est maintenant **dans le bouton** (« Ajouter · 6 000 FCFA » puis « Voir le panier · total »).
- Produit épuisé : inchangé (bouton grisé).

## Tests
- Nouveau `tests/unit/gooey.test.tsx` (ressort, loupe, helpers de recherche, écoute du catalogue, fiche sans prix, sélecteur gooey, prix dans la barre collée). Mis à jour : `shop-render.test.tsx`, `product-cart-render.test.tsx` (loupe à la place du bouton, bloc d'achat gooey).
- Rien n'a pu être exécuté ici (pas de `node_modules`) : lance `npm test` et `npx tsc --noEmit`. Le rendu a été vérifié sur une page de test statique avec les mêmes CSS (fermé, en cours, ouvert ; 360 px et 1100 px).

---

# Rapport des modifications : 1er décembre 2026 (frais fixes par zone, WhatsApp automatique, email de contact)

Base : `boutique-15.zip` (fusion de tes fichiers resend / contact / notifications / analytics + tests, sur le travail de boutique-14).

## Frais de livraison fixes, selon la zone (plus de « à confirmer »)
- **Tarifs** : Abidjan **1 000 FCFA**, intérieur du pays **2 500 FCFA**, international **6 000 FCFA**. Une seule source : `DELIVERY_FEES` dans `src/content/livraison.ts`.
- **Formulaire de commande** : le prix est écrit à côté de chaque zone (« 1 000 FCFA », « 2 500 FCFA + commande », « 6 000 FCFA + commande »). Le total, l'acompte et le montant à régler se mettent à jour dès que la zone change.
- **Serveur** : les frais sont calculés d'après le type de zone au moment de la commande (jamais envoyés par le navigateur, jamais lus dans la base). Le reçu, l'email, le message WhatsApp et l'admin reprennent ces montants.
- **Acompte / paiement** : Abidjan = acompte 2 000 FCFA, solde à la livraison. Intérieur et international = total intégral (commande + livraison / expédition) avant l'envoi.

## Accordéon « Infos livraison et expéditions »
- Le même accordéon sert dans le **panier** (avec les pastilles Abidjan / Intérieur / International) et dans le **formulaire de commande**, à la place de l'ancienne note « Paiement et livraison ». Dans le formulaire il est ouvert d'emblée et suit la zone choisie (pas de pastilles).
- Contenu : prix de la livraison, grille **Zone / Paiement demandé** (Abidjan : 2 000 FCFA d'acompte ; Intérieur : total intégral + livraison ; International : total intégral + expédition) avec la ligne de la zone en évidence, puis les instructions de cette zone.
- Panier : la ligne « Frais de livraison » affiche le montant de la zone choisie dans l'accordéon.
- Textes alignés (aide, FAQ, CGV, llms.txt) ; date des textes légaux : « 1er décembre 2026 ». L'étape « préciser les frais de livraison » a été retirée partout.

## Message WhatsApp
- Nouveau format : *INFORMATIONS CLIENT*, *MA COMMANDE*, *RÉCAPITULATIF*, *PAIEMENT* (acompte + solde à Abidjan ; paiement intégral ailleurs), puis « Je souhaite recevoir les modalités… Merci ! ». Les titres sont en gras WhatsApp (`*…*`).
- **Plus de bouton WhatsApp** sur la confirmation : quand le reçu est téléchargé, WhatsApp s'ouvre tout seul **2 secondes plus tard** avec le message déjà rédigé. Seulement après le téléchargement automatique (jamais sur une page rechargée). Un petit lien de secours « Ouvrir WhatsApp avec ma commande » reste si l'ouverture est bloquée.
- Reçu : tampon **« PAIEMENT EN ATTENTE »** à l'enregistrement, **« COMMANDE CONFIRMÉE »** quand la vendeuse valide dans l'admin.

## Admin : plus de saisie de frais
- Fiche commande : le formulaire « Fixer les frais » est supprimé (route `delivery-fee` et service retirés). Zones de livraison : le champ « Frais » est remplacé par l'information « fixes et automatiques ».
- Anciennes commandes déjà enregistrées avec « à confirmer » : elles gardent leur état (rien n'est réécrit).
- La colonne `fee` des zones reste en base mais n'est plus ni lue ni écrite (aucune migration).

## Formulaire de contact
- Les deux phrases « Votre pays n'est pas dans la liste ? Tapez simplement son indicatif… » sont retirées (contact et commande).
- L'email reçu par la vendeuse reprend l'habillage des emails de commande : bandeau trois couleurs, cartes, pastille de référence, boutons « Écrire sur WhatsApp » / « Répondre par e-mail », pied. Contenu échappé comme avant.

## Ajustements d'interface (suite)
- **Fiche produit (téléphone)** : fin du débordement vers la droite. La colonne de la fiche était élargie par le bouton d'achat ; elle est maintenant bloquée à la largeur de l'écran (`minmax(0, 1fr)`), et le bouton « Ajouter au panier » passe le prix sous le libellé s'ils ne tiennent pas sur une ligne.
- **Loader** : les produits sont plus grands (CSS : `.intro-item`, de 21 vw à 36 vw) et les taches de couleur derrière chacun sont retirées.
- **Fiche produit** : l'encadré « Paiement et livraison » est remplacé par l'accordéon « Infos livraison et expéditions » du panier (pastilles de zone, prix, grille de paiement, instructions).
- **Admin** : « Paramètres » quitte la navigation et passe dans le tiroir « Mon compte », juste au-dessus de « Mot de passe » (propriétaire seulement).

## Tests
- Adaptés : message WhatsApp, estimation du formulaire, orders.service, rendu du formulaire et de la confirmation, aide, légal, llms.txt, reçu, email de contact, schémas admin. Supprimés : tests du formulaire de frais admin. Non exécutés ici : lance `npm test`.

---

# Rapport des modifications : 1er décembre 2026 (logo du pied de page visible + Lenis, logo AKATech, barre de défilement, rideau « Mon compte », sitemap)

Base : ta mise à jour « boutique-10-update-logo-lenis » (faite sur la base de boutique-15), fusionnée ici dans boutique-16 : `ui.css` fusionné ligne à ligne avec les changements du loader (aucun conflit).

## Logo beige du pied de page : il était invisible, il l'est maintenant
- **Cause** : `.footer-bottom` avait `position: relative`. Le logo qui voyage est positionné en absolu, mais ses coordonnées étaient calculées depuis le pied de page : il se retrouvait décalé vers le bas, hors du cadre (`overflow: hidden`), donc coupé.
- **Correction** : `position` retiré de `.footer-bottom` + le script compte désormais depuis le vrai bloc contenant du logo (`offsetParent`).
- **Le logo** est maintenant l'image `public/brand/logo-meera-kinks-beige.png` (tête comprise), plus le texte « MEËRA KINKS ». Il part de sa place en haut du pied de page (au-dessus de « Embrassez vos kinks ! »), descend **à l'arrière-plan** (z-index 0, derrière les textes et le jeu) et s'estompe en passant derrière le contenu, puis arrive en bas au centre, plein et un peu agrandi. Si le fichier manque sur Cloudinary, repli automatique sur le fichier du site.
- Fichiers : `FooterMark.tsx`, `Footer.tsx`, `lib/shop/footer-mark.ts`, `lib/constants/brand.ts`, `styles/ui.css`.

## Lenis (défilement doux)
- Nouvelle dépendance `lenis` (^1.3.29) : **lancer `npm install`**. Composant `SmoothScroll.tsx`, monté dans la vitrine uniquement (pas dans l'admin).
- Il n'agit pas dans les modals (menu, panier, commande), ni dans les zones qui défilent seules, ni pendant l'écran d'introduction, ni si la personne demande moins d'animations. Il ne touche pas aux ancres (`#panier`, `#menu`…). Au doigt, le défilement reste natif.
- Le logo du pied de page suit le défilement lissé de Lenis (sans lissage en double).

## Crédits : logo AKATech
- Le logo `public/brand/akatech-studio-logo.webp` (déjà sans arrière-plan) est en grand à droite du bloc « AKATech Studio » (sous le texte, centré, sur téléphone). Aucun fond, cadre ni ombre.

## Barre de défilement
- Piste **marron**, curseur **beige** (arrondi, détaché des bords) sur Chrome, Edge, Safari ; couleurs équivalentes sur Firefox. Les défilements internes gardent leur style.

## Admin : rideau « Mon compte » (téléphone)
- Le logo de l'en-tête de la boutique remplace le titre écrit « Mon compte » (`AdminMobileMenu.tsx`, `admin.css`).

## Sitemap / Search Console
- Le sitemap existait déjà (`src/app/sitemap.ts` fabrique `/sitemap.xml` ; ne pas déposer de fichier dans `public/`). Les « erreurs » de la capture viennent de ce qui a été envoyé : `/credits` et `/aide` sont des **pages**, pas des plans de site. **Envoyer seulement `sitemap.xml`**, et retirer ces deux lignes.
- **Le domaine du plan doit être celui de la propriété Search Console.** La propriété est `https://www.meerakinks.com/` : `NEXT_PUBLIC_SITE_URL` doit valoir `https://www.meerakinks.com` sur Vercel (Production), puis redéployer. Vérifier `/sitemap.xml` et `/robots.txt` dans le navigateur.
- Le sitemap publie maintenant les pages fixes même si la base de données ne répond pas.

## Tests
- Mis à jour : `footer-mark`, `smash-render`, `socials`, `cart-footer-checkout` (ancien logo en texte). Ajoutés : opacité du trajet, non-régression « logo invisible », Lenis, barre de défilement, logos, sitemap sans base. Les 64 échecs restants sont les mêmes qu'avant mes changements (client Prisma non généré et dossiers `public/` absents du zip).

---

# Rapport des modifications : 1er décembre 2026 (stock signalé par la vendeuse, reçu confirmé, vidéos d'utilisation, héro modifiable)

Base : `boutique-13-prix-barres-email.zip` (prix barrés et e-mails fusionnés tels quels).

## Stock : plus de chiffre côté client, la vendeuse signale elle-même
- **Côté client** : plus aucun nombre. Seulement « Disponible » (vert), « Presque épuisé » (rouge, moins de 5) ou « Produit épuisé » (« + » grisé, filigrane rouge).
- **Admin → Produits** : sous chaque soin, trois boutons **Disponible / Presque épuisé / Épuisé**. Un clic met le site à jour tout de suite (message de succès ou d'erreur). Chaque état enregistre un stock : 30, 4 ou 0. Les duos et la gamme complète suivent leurs soins (rien à signaler dessus).
- Les commandes continuent de retirer le stock automatiquement ; la vendeuse peut corriger à tout moment avec les trois boutons.
- Fichiers : `src/lib/shop/stock.ts`, `StockNotice.tsx`, `components/admin/StockSignal.tsx`, route `PUT /api/v1/admin/products/[id]/stock`, `setProductStockSignal` (products.service).

## Reçu confirmé téléchargeable depuis l'admin
- Fiche commande → bouton **« Télécharger le reçu (PNG) »** : le même ticket que celui de la cliente, avec frais et total à jour.
- **Quand la vendeuse clique sur « Confirmer »**, le reçu « COMMANDE CONFIRMÉE » se télécharge tout de suite : elle peut le donner à son client. Ensuite le bouton devient « Télécharger le reçu confirmé ».
- Le reçu confirmé ne dit jamais qu'un paiement est reçu. Commande annulée : pas de reçu.
- Fichiers : `receipt-download.ts`, `receipt-ticket.ts` (tampon vert), `components/admin/OrderReceipt.tsx`, `OrderActions.tsx`.

## Vidéos d'utilisation (produits, duos, gamme complète)
- **Admin → Produits → fiche du produit** : nouvelle section « Vidéo d'utilisation ». Envoi direct chez Cloudinary avec **barre de progression, message de succès et message d'erreur** (format, taille 100 Mo max, réseau). Remplacer ou retirer supprime l'ancien fichier chez Cloudinary.
- **Sur le site** : la vidéo s'affiche en bas de la fiche (« Voir comment l'utiliser »), chargée seulement au clic.
- **Duos et gamme complète** : nouvelle section « Comment utiliser chaque soin » (mode d'emploi numéroté de chaque soin, lien vers sa fiche, sa vidéo à la demande). Une offre peut aussi avoir sa propre vidéo.
- Base : colonnes `usageVideoUrl` / `usageVideoPublicId` (migration `20261201000000_usage_video_and_hero_media`).

## Héro de l'accueil modifiable (image, GIF, vidéo)
- **Admin → « Héro (accueil) »** : ajout d'une image, d'un GIF ou d'une courte vidéo avec nom d'événement (Noël, Saint-Valentin, Nouvel An…), **dates de début et de fin facultatives** (fin incluse), case « Afficher sur l'accueil ». Plusieurs médias peuvent être programmés : le plus récent parmi ceux en cours s'affiche.
- **L'affiche d'origine n'est jamais supprimée** : elle revient dès qu'aucun média n'est en cours.
- Vidéo : lecture automatique, sans son, en boucle ; figée si le visiteur a demandé de réduire les animations.
- La landing se rafraîchit à l'enregistrement et au plus tard dans l'heure (changement de date automatique).
- Base : table `HeroMedia`. Fichiers : `hero-media.ts`, `hero-media.service.ts`, `HeroManager.tsx`, `HeroVideo.tsx`.

## Tests
`stock`, `product-cart-render`, `llms-txt`, `receipt-ticket` adaptés ; nouveaux : `receipt-admin`, `usage-video`, `hero-media`. Non lancés ici (pas de `node_modules`).

## À faire de ton côté
- `prisma migrate deploy` (deux migrations : prix barrés/e-mail et vidéos/héro), puis `npm test` et `npm run typecheck`.
- Pour les vidéos : le plan Cloudinary gratuit limite chaque vidéo à 100 Mo.

---

## 1er décembre 2026 (matin) : logs Vercel — 403 sur les emails et le formulaire de contact, erreur Prisma `visitorKey`
Base : `boutique-14.zip` (patch fourni dans `boutique-15.zip`, fusionné ici). Source : 24 lignes de logs Vercel (05:16 → 05:46 UTC, production).

**Ce que disaient les logs**
- `email.failed` (type `NEW_VISITOR`, `status: 403`) ×4 sur `/api/v1/track/arrival` et `contact.failed` (`status: 403`) ×3 sur `/api/v1/contact` : c'est **Resend qui refuse l'envoi**, pas une route qui plante. Les deux chemins passent par le même client Resend, donc une seule cause de configuration.
- Chez Resend, un 403 veut dire : domaine d'`EMAIL_FROM` **non vérifié** (gmail.com, yahoo… inclus), ou mode test (`onboarding@resend.dev` n'envoie qu'à l'adresse du compte Resend), ou clé inactive / suspendue. Le code est conforme (Bearer, `User-Agent`, clé d'idempotence). **Cause la plus probable** : `EMAIL_FROM` vaut encore `meerakinks@gmail.com` dans Vercel (c'est la valeur du `.env` du dépôt). Non vérifié depuis ici : seul le champ `reason` ajouté ci-dessous le confirmera.
- `prisma:error … Unique constraint failed on the fields: (visitorKey)` sur `/api/v1/track` : deux premières requêtes simultanées d'un même navigateur (page vue + battement). Le cas était déjà géré (aucune donnée perdue), mais Prisma écrivait quand même l'erreur dans les logs.
- `[tls-profile] applied 'aws' -> /var/runtime/tls-profiles/…` : niveau `info`, émis par le runtime de la fonction Vercel (chemin `/var/runtime`) ; aucune occurrence dans le dépôt. Rien à corriger.

**Ce qui change dans le code**
- `src/server/integrations/resend.ts` : nouvelle fonction `classifyFailure` et champ `reason` sur `EmailSendError` (`domain_not_verified`, `testing_recipient_only`, `api_key_invalid`, `api_key_restricted`, `api_key_suspended`, `rate_limited`, `timeout`, `network`, `other`). Aucune donnée personnelle : ni adresse ni message brut. Le mode test est testé avant le domaine (son message parle aussi de vérifier un domaine).
- `src/server/services/notifications.service.ts` et `contact.service.ts` : `email.failed` et `contact.failed` écrivent maintenant `code` (nom d'erreur Resend) et `reason`. Un 403 devient lisible directement dans les logs Vercel.
- `src/server/services/analytics.service.ts` : la création du visiteur utilise `createMany({ skipDuplicates: true })` (`INSERT … ON CONFLICT DO NOTHING`) puis relit la ligne. Même comportement (seule la requête qui crée la ligne ouvre « nouveau visiteur / nouvelle visite »), plus aucune erreur Prisma dans les logs.
- Tests : `resend.test.ts` (classification, 14 cas), `notifications.service.test.ts` (cause journalisée, sans adresse), `analytics.service.test.ts` (faux `createMany` + requêtes simultanées), nouveau `contact.service.test.ts` (4 tests). +23 tests.

**À faire chez toi (le code seul ne peut pas réparer un 403)**
1. Resend > Domains : ajouter et **vérifier `meerakinks.com`** (enregistrements DNS SPF + DKIM chez ton registrar), statut « Verified ».
2. Vercel > Settings > Environment Variables (**Production**) : `EMAIL_FROM="Meëra Kinks <commandes@meerakinks.com>"` ; vérifier que `RESEND_API_KEY` est une clé active du même compte Resend (« Sending access » ou « Full access »).
3. Redéployer, déclencher un envoi (formulaire de contact), puis lire la ligne `email.failed` / `contact.failed` : `reason` dit si c'est encore le domaine, la clé ou le mode test. Plus de `reason` d'erreur = c'est réglé.
4. Back-office > Commandes : cliquer « Renvoyer » sur les emails de commande abandonnés (statut FAILED après 6 tentatives).
- Le `.env` du dépôt a aussi `NEXT_PUBLIC_CONTACT_FORM_ENABLED=meerakinks@gmail.com` (une adresse dans une variable 0/1 : sans effet, seul `0` désactive le formulaire, mais c'est une valeur collée au mauvais endroit). Mets `1` ou laisse vide, ici et dans Vercel. Le `.env` n'a pas été modifié dans ce zip.

**Vérifié** : syntaxe de tous les fichiers modifiés ; suite complète `vitest` avant/après avec les mêmes 65 échecs (liés à mon environnement : client Prisma non généré, photos absentes) et aucun nouvel échec ; 23 nouveaux tests verts ; `tsc` : même nombre d'erreurs avant et après (toutes dues au client Prisma non généré).
**Non vérifié** : `next build`, `prisma generate` et un envoi réel par Resend (réseau bloqué ici). Lance `npm test` et `npm run typecheck` chez toi.

---

# Rapport des modifications : 30 novembre 2026 (logo du footer animé, fiche produit en deux zones, llms.txt, textes légaux)

Base : `boutique-12.zip`.

## Prix barrés des offres (landing + fiche) et nouveau design des emails
- **Landing** : chaque carte d'offre (3 duos + gamme complète) affiche l'**ancien prix barré d'un seul trait**, puis le prix réel en gras, puis « Économie : … » (règle du dossier produit, page 3). Un soin seul n'a toujours qu'un prix. Fichiers : `ShowcaseCard.tsx`, `Price.tsx` (nouveau `Saving`), `showcase.css`.
- **Fiche produit (slug)** : le prix en tête de fiche barrait déjà l'ancien prix (`FichePrice`). Le bouton « Ajouter au panier » et la barre collée du téléphone affichent maintenant aussi l'**ancien total barré** à côté du total réel (qui suit la quantité). Fichiers : `ProductPurchase.tsx` (nouvelle propriété `regularPrice`), `produit/[slug]/page.tsx`, `fiche.css`. Le serveur continue de facturer `salePrice ?? price` : l'ancien prix n'est jamais utilisé pour facturer.
- **Base de données** : migration `20261130120000_offer_old_prices`. Pour une offre qui n'a PAS de prix promotionnel (base installée avec une ancienne version du catalogue), le prix actuel devient le prix promotionnel et l'ancien prix du dossier devient le prix normal (10 500 / 12 000 / 12 000 / 34 500). Le prix payé ne change pas ; une offre déjà configurée n'est pas touchée.
- **Emails** (alerte vendeuse, accusé client, changement de statut, nouvelle visite) : nouvelle mise en page aux couleurs de la charte (bande jaune / orange / marron, pastille de référence, cartes, encadré orange pour l'acompte, étapes numérotées, bouton WhatsApp aux coins « déformés »). Toujours sans image distante, sans script, avec alternative texte ; tout ce que le client saisit reste échappé ; les textes validés (annexe B) sont inchangés. L'alerte vendeuse gagne un bouton **« Ouvrir la commande »** (lien vers le back-office, seulement si `NEXT_PUBLIC_SITE_URL` est renseigné). Fichiers : `email-templates.ts`, `notifications.service.ts`.
- **Tests** : `showcase.test.tsx` (la carte affiche désormais l'ancien prix barré : l'ancienne règle « pas de prix barré sur une carte » est remplacée), `product-cart-render.test.tsx`, `email-templates.test.ts`.
- **Pourquoi l'alerte n'arrive pas chez la vendeuse** : voir « Resend » ci-dessous.

### Resend : l'alerte « nouvelle commande » n'arrive pas
Le code envoie bien l'alerte à l'adresse du réglage **Paramètres > Email qui reçoit les alertes**. Causes possibles, de la plus probable à la moins probable :
1. **`EMAIL_FROM` en `@gmail.com`** (c'est la valeur du `.env` fourni) : Resend refuse tout expéditeur dont le domaine n'est pas vérifié chez lui (gmail.com, yahoo… sont impossibles). Aucun email ne part, ni vers la vendeuse ni vers les clientes.
2. **`EMAIL_FROM=onboarding@resend.dev`** (mode test) : Resend n'envoie alors **qu'à l'adresse du compte Resend**. Si le compte a été créé avec une autre adresse que celle de la vendeuse, l'alerte est refusée pour elle.
3. **Réglage « Email qui reçoit les alertes » différent de l'adresse de la vendeuse** : il est rempli une seule fois au premier seed (avec `ADMIN_EMAIL`) et jamais réécrit ; l'adresse est de plus copiée dans la ligne d'email au moment de la commande.
4. **`RESEND_API_KEY` / `EMAIL_FROM` absents dans Vercel** (le `.env` local n'est pas celui de Vercel) : les emails restent « En attente d'envoi ».
**Pour le savoir en 10 secondes** : back-office > Commandes > la commande > bloc « Emails automatiques » : statut + « Dernière erreur » (le message de Resend y est écrit). **Réparer** : vérifier un domaine dans Resend (impossible avec `meerakinks.vercel.app`), `EMAIL_FROM="Meëra Kinks <commandes@ton-domaine>"` dans Vercel, redéployer, puis « Renvoyer » sur les emails abandonnés. Sans domaine, en attendant : créer le compte Resend avec l'adresse de la vendeuse + `EMAIL_FROM=onboarding@resend.dev` (l'alerte vendeuse part, les accusés aux clientes non). À noter : la reprise automatique ne tourne qu'**une fois par jour** (cron `0 6 * * *`).

**Vérifié** (sans réseau, sans `node_modules`) : rendu des 4 emails en Chromium (390 et 700 px), mêmes garanties que `email-templates.test.ts` (doctype, aucune image distante ni script, textes, échappement, WhatsApp), rendu serveur React des cartes (prix du dossier : 10 500 → 10 000, 12 000 → 11 500 ×2, 34 500 → 32 500) et de la fiche.
**Non vérifié** : `npm test`, `npm run typecheck`, `next build` et la migration contre une vraie base (à lancer chez toi) ; l'envoi réel par Resend.

## Footer : le logo remplace le filigrane
- Le texte-filigrane « MEËRA KINKS » du bas du pied de page est remplacé par **le logo en texte (sans la tête aux cheveux crépus)**, un peu plus gros.
- **Animation au défilement** : le logo part de sa place en haut du footer (à côté des liens réseaux), descend vers la place du filigrane (sous les textes et le mini-jeu), puis **grossit légèrement en fin de défilement**. En remontant, il reprend sa place. Mouvement lissé (interpolation à chaque image, effet « Lenis »).
- Fichiers : `src/lib/shop/footer-mark.ts` (calcul pur : progression, position, taille), `src/components/shop/FooterMark.tsx` (écoute du défilement, mesures), `Footer.tsx` (deux emplacements « départ » et « arrivée »), `src/styles/ui.css`.
- Sans JavaScript ou avec « réduire les animations » : le logo reste simplement en bas, sans mouvement. Il ne capte jamais les clics (`pointer-events: none`).
- **Vérifié** dans un navigateur de test (bureau 1280 px et mobile 390 px) : départ, milieu, fin (échelle ≈ 1,04), retour à la place de départ.
- ⚠️ **Lenis n'est pas installé** (pas de réseau ici) : le lissage est fait à la main, avec le même rendu. Pour passer à Lenis plus tard, il suffit de remplacer l'écouteur de défilement de `FooterMark.tsx`.
- ⚠️ Le logo est affiché **avec la police du logo** (le fichier image du logo n'est pas lisible ici). Si tu fournis le PNG « texte seul » (sans la tête), on le met à la place du texte.

## Fiche produit : colonne droite + colonne unique
- Colonne de droite : étiquette, nom, type, prix, stock, quantité, ajout au panier, repères (contenance, type, bienfaits), points forts, « Paiement et livraison », puis la description.
- Le reste (mode d'emploi, précautions, ingrédients, contenu des offres, offres liées) passe **en une seule colonne**, avec les mêmes marges que la landing (`.fiche-detail` dans `ProductFiche.tsx` et `fiche.css`).

## llms.txt mis à jour
- Nouvelle section **« Réseaux sociaux »** (Instagram, TikTok, Facebook) séparée de **« Contact »** (WhatsApp, e-mail). Source : les mêmes liens que le footer.
- **Frais « à partir de »** (1 000 FCFA Abidjan, 2 500 FCFA intérieur, 6 000 FCFA international Afrique et Europe), **services de livraison** (Licy Express, Yango, Zoliv Express, livreur personnel), **disponibilité** (Disponible / Presque épuisé / Déjà presque épuisé / Produit épuisé, duos et gamme selon leurs soins), **monnaie** (prix en FCFA, conversion indicative), page **Aide** ajoutée. Tout vient des sources du site (`livraison.ts`, `aide.ts`, `stock.ts`).
- Tests : `tests/unit/llms-txt.test.ts`.

## Textes légaux mis à jour (date : 30 novembre 2026)
- **Mention « Version provisoire… » retirée** (`PRIVACY_TEXTS_VALIDATED = true`). Conséquence : CGV, CGU, mentions légales et confidentialité sont **désormais indexables** (plus de noindex). `/cookies` reste en noindex. Aucune page légale dans le sitemap. Remettre le drapeau à `false` rétablit bandeau et noindex.
- **CGV** : nouvelle section « Stock et disponibilité » ; prix en FCFA et conversion indicative ; repères de frais « à partir de » ; services de livraison et lien vers l'Aide ; commande « prise en charge » ; stock remis en rayon à l'annulation. Sections renumérotées 1 à 11.
- **CGU** : bouton Assistance WhatsApp, formulaire de contact, langue (Google Traduction, le français fait foi) et devise ; retours de clientes (retrait sur demande). Sections 1 à 10.
- **Mentions légales** : prestataires (Neon, Cloudinary, Resend, Vercel Web Analytics).
- **Confidentialité** : formulaire de contact (envoyé par e-mail, non enregistré en base), WhatsApp et réseaux, services de livraison, stock, retours de clientes affichés.
- ⚠️ Ces textes décrivent le site tel qu'il fonctionne ; **ce n'est pas un avis juridique**.
- Tests adaptés : `legal-pages`, `legal-content`, `cookie-ui` (dont titres de sections qui ne correspondaient plus au texte), `seo-indexation`.

## À faire de ton côté
- `npm test` et `npm run typecheck` (non lancés ici : pas de `node_modules` ni de réseau).
- Migration Facebook / stock (boutique-11) : `prisma migrate deploy`.
- `EMAIL_FROM` ne doit pas être une adresse gmail (domaine vérifié sur Resend).

---

# Rapport des modifications : 30 novembre 2026 (build Vercel, fiche produit : galerie collée à gauche)

Base : `boutique-11.zip`.

## Build Vercel : erreur de type corrigée
- `ProductFiche.tsx:62` : `isOutOfStock(product.stock)` était refusé (`number | null | undefined` n'est pas assignable à `number | null`), car `FicheProduct.stock` est optionnel.
- Correctif à la source (`src/lib/shop/product-display.ts`) : `isOutOfStock` et `maxOrderableQuantity` acceptent `undefined` (= stock non suivi, comme `null`). Aucun appelant à changer. Cas `undefined` ajoutés dans `tests/unit/shop-display.test.ts`.

## Fiche produit sur ordinateur (≥ 900 px)
- **Galerie collée à gauche** (`position: sticky`, sous l'en-tête, `top: 6rem`) pendant que **la colonne de droite défile** : infos et achat, puis tout le détail (description, mode d'emploi, précautions, ingrédients, contenu des offres, offres liées) en une seule colonne de cartes. Avant, c'était la colonne d'info qui était collée.
- La colonne de la galerie se réduit au besoin pour que la photo 4/5 et les pastilles tiennent toujours dans la hauteur de l'écran : largeur = min(52 %, (hauteur de l'écran − 10,5 rem) × 0,8), plancher 24 rem (`src/styles/shop.css`, `.product-layout`).
- `ProductFiche.tsx` : nouveau conteneur `.product-column` autour de `.product-info` et du détail ; `children` (« Vous aimerez aussi », données structurées) restent pleine largeur dessous. Réglages de la colonne étroite (une colonne de cartes, mentions de l'étiquette empilées, matrice des précautions) dans `src/styles/fiche.css`.
- **Téléphone et tablette (< 900 px)** : inchangés, tout reste empilé dans le même ordre.
- **Flèches du slide** : opacité 0,6, pleine opacité au survol et au clavier (`src/styles/ui.css`, `.gallery-arrow`).

## Vérifications
- `tsc --noEmit` : 0 erreur. `next build` : compilation, lint et types passent (l'étape type qui échouait sur Vercel est franchie).
- Rendu Chromium du vrai markup avec le vrai CSS (fluffy-kinks, duo-marron, gamme complète ; 1920, 1440, 1280, 1024, 900 et 390 px) : galerie collée à 96 px, entière dans l'écran, relâchée à la fin de la colonne, aucun défilement horizontal.
- `vitest` : mêmes 53 échecs avant et après (ressources binaires absentes du zip, formulaire de commande) : aucune régression.

---

# Rapport des modifications : 30 novembre 2026 (stock, Facebook, prise en charge des commandes)

Base : `boutique-8` + le lot « devises » (`boutique-10-diff-vs-boutique-9.zip`), fusionnés sans conflit (les fichiers du zip contenaient déjà les changements de boutique-8).

## Lien Facebook
`https://www.facebook.com/profile.php?id=61573797842925` ajouté aux coordonnées de la marque (`src/content/brand-contacts.ts`, seed) et posé par la migration `20261130000000_facebook_and_care_stock` **seulement si le réglage Facebook est vide**. Il apparaît dans le menu et le pied de page avec les autres réseaux. Sur Vercel (production), `prisma migrate deploy` l'applique au prochain déploiement ; sinon, saisir le lien dans Paramètres.

## Stock
- **30 par soin** : les six soins vendus à l'unité démarrent à 30 (seed pour une base neuve ; la même migration pour la base existante, **sans écraser** un stock déjà saisi).
- **Duos et gamme complète** : pas de stock à eux. Leur disponibilité est celle du soin le plus bas qu'ils réunissent (duo jaune = mousse-kinky + elixir-wunter ; gamme complète = les six). Une commande de duo retire **un exemplaire de chaque soin** (×quantité) ; l'annulation remet exactement les mêmes quantités. Code : `src/lib/shop/stock.ts` (pur), `src/server/services/stock.service.ts`, `orders.service.ts`, `orders-admin.service.ts`, `quote.service.ts`, `catalog.queries.ts`.
- **Mise à jour du stock à chaque commande** : le stock est réservé de façon atomique **au moment où la commande est enregistrée** (donc dès que le reçu est généré), puis les pages concernées sont rafraîchies sans attendre l'heure (le compteur et le bouton « + » se mettent à jour).
- **Côté client (fiche produit)** : pastille avec le nombre disponible. Rouge sous 5 (« Déjà presque épuisé »), jaune de 5 à 10 (« Presque épuisé »), vert au-dessus de 10 (« Disponible »), rouge à 0 (« Produit épuisé »). Rien n'est affiché si le stock n'est pas suivi. Les mots sont dans `STOCK_LABELS` (`stock.ts`) si la cliente préfère d'autres formulations.
- **Produit à 0** : « + » grisé et désactivé (cartes de la boutique, vitrine, catégories, bouton « Ajouter » de la fiche), photo en noir et blanc, filigrane rouge « Produit épuisé » en travers. Une option (variante) épuisée n'empêche plus de choisir une autre option.
- **Admin, alerte** : à 2 restants ou moins, un bloc « Stock à recharger » apparaît sur le tableau de bord et un badge « À recharger » dans la liste des produits ; un avertissement s'affiche dans la fiche produit. Pour un duo, la fiche explique que le stock est calculé automatiquement.
- **Admin, prise en charge** : le bouton devient « Confirmer : commande prise en charge » (même action qu'avant : statut Confirmée, e-mail à la cliente si elle en a un). Le stock reste réservé ; « Annuler la commande » le remet en rayon.

## À savoir
- Les commandes passées **avant** cette mise à jour n'ont pas retiré de stock aux soins : si l'une d'elles était annulée maintenant, elle remettrait du stock en trop. Sans objet tant que la boutique n'a pas de commande réelle.
- Tests ajoutés : `tests/unit/stock.test.tsx`, cas duo dans `orders.service.test.ts`, rendu des produits épuisés (`shop-render`, `showcase`, `product-cart-render`). Non exécutés ici (pas de `node_modules` ni de réseau) : lancer `npm test`.

---

# Rapport des modifications : 29 novembre 2026 (reçu vide, aide, panier, menu, formulaire)

Base : `boutique-7.zip` + `boutique-7_patch.zip` (jeu « durer » et retours clientes), fusionnés sans conflit.

## Reçu vide (CMD-KYZ2PC6T : 0 FCFA, aucun article) : cause et correctif
- **Cause** : le champ piège anti-robot (`companyFax`) a été rempli par le remplissage automatique du téléphone. Le serveur a pris la cliente pour un robot et a renvoyé une fausse commande (`decoyOrder`) : référence au hasard, 0 article, rien d'enregistré, **aucun e-mail à la vendeuse**, pas de bouton WhatsApp. C'est aussi pourquoi Resend semblait « inactif » : aucune commande n'était réellement créée.
- **Correctifs** : champ piège renommé `hp_trap` (plus de « société/fax ») ; vidé côté navigateur s'il ne contient que la copie du téléphone, de l'e-mail ou du nom saisis (`stripAutofilledTrap`) ; une réponse sans article n'est plus jamais présentée comme une commande (message d'erreur, saisie et panier conservés) ; `parseConfirmedOrder` et `ReceiptPrinter` refusent une commande sans article (plus de téléchargement d'un reçu vide).
- **Reçu** : le prix unitaire figure sur chaque ligne (même quantité 1).

## Resend : pourquoi les e-mails peuvent ne pas partir
`EMAIL_FROM` ne doit **pas** être une adresse gmail.com : Resend n'envoie que depuis un domaine vérifié (ou `onboarding@resend.dev` pour tester, uniquement vers l'e-mail du compte Resend). L'erreur affichée dans l'admin le dit désormais en français. Sur Vercel Hobby le cron de reprise est quotidien : le premier envoi se fait au moment de la commande.

## Interface
- Page **Aide et livraison** (`/aide`) : parcours en 4 étapes (cartes empilées) et « Organisation des livraisons » (ancre `#organisation-des-livraisons`). Acompte et délais viennent des réglages. Lien dans le pied de page et le sitemap.
- Cartes empilées : actives aussi sur ordinateur peu haut (portable à 150 %) : `@media (min-height: 440px), (min-width: 1000px)`.
- Menu : « Mon panier » retiré ; langue et réseaux sur une seule ligne.
- Panier : accordéon « Infos livraison et expéditions » (style FAQ) avec « En savoir plus » vers l'Aide.
- Formulaire de commande : plus de débordement ; champ Contact identique au formulaire de contact (liste WhatsApp / e-mail + numéro à indicatif). Le numéro WhatsApp reste obligatoire.
- Analytics : bloc « Lien balisé » retiré (`UtmLinkBuilder` supprimé).

## Frais de livraison « à partir de » et bouton Assistance
- **Tarifs annoncés par la cliente** (source unique : `src/content/livraison.ts`, `DELIVERY_FEES_FROM`) : livraison à Abidjan à partir de **1 000 FCFA**, expédition à l’intérieur du pays à partir de **2 500 FCFA**, expédition internationale (Afrique et Europe) à partir de **6 000 FCFA**.
- **Page Aide** : une ligne « Frais » dans chaque carte de destination.
- **Panier** : l’accordéon « Infos livraison et expéditions » (`DeliveryInfo.tsx`) est dynamique : on choisit Abidjan / Intérieur du pays / International, et le frais correspondant s’affiche avec le texte de paiement associé. Lien « En savoir plus » vers `/aide#organisation-des-livraisons`.
- **Formulaire de commande** : le frais « à partir de » de la destination choisie s’affiche dans l’encadré du délai.
- Ces frais sont **indicatifs** : ils ne sont pas ajoutés au total du panier, qui reste « À confirmer » (le montant exact est confirmé sur WhatsApp). Le choix fait dans le panier n’est pas reporté dans le formulaire.
- **Bouton Assistance** : icône seule sur mobile et ordinateur ; au survol (ou au clavier) il se déplie et affiche le mot « Assistance » (`ui.css`, respecte `prefers-reduced-motion`).

---

# Rapport des modifications : 28 novembre 2026 (mode « durer » du jeu + retours clientes écrits)

Base : `boutique-7.zip` (dernière version). Ce patch ne contient que le jeu et les témoignages ; un seul fichier déjà modifié par ailleurs a demandé une fusion (`README.md`, sans conflit).

## Jeu : « durer » — voir `docs/JEU-ENDURANCE.md`
- Moteur : 4 s au départ, +2 s par pot, bocal piège −4 s, vitesse croissante (lente au début), niveaux, plafond du chronomètre 12 s, durée tenue en résultat (`engine.ts`, `game.ts`).
- Bocal piège : dessin 2D (`pots.ts`), modèles 3D `trap.glb` / `trap-cut.glb` (générés par `tools/make-trap-glb.py`), lueur rouge, voile rouge.
- Bêtes réalistes (`bugs.ts`) : punaise, pou, cafard ; jaillissent à l'éclatement, retombent sur la table et détalent (`effects.ts`, `render.ts`). Son du piège (`audio.ts`).
- Barre de jeu : Temps, Durée, Score ; niveau ; « +2 s / −4 s » ; écran de fin « Vous avez tenu … » (`SmashGame.tsx`, `smash.css`, `LANDING.smash`).
- Chargement des modèles 3D **pot par pot** (`gl3d.ts`) : un fichier manquant ne désactive plus la 3D des autres pots.

## Témoignages : retours écrits
- Dix retours repris du document de la vendeuse, en dur (`src/content/retours.ts`), cartes avec avatar à initiales, prénom, date, bulle(s) (`ClientFeedback.tsx`, `testimonials.css`), affichés même sans capture. Voir `docs/TEMOIGNAGES.md`.

## Tests
Moteur, effets, pots, bêtes, GLB, textes du jeu, retours clientes ; correction du test des variables de texte de la landing (`{position}` / `{total}` du slide).

---

# Rapport des modifications : 24 novembre 2026

Projet : `boutique_1.zip` (Meëra Kinks). Toutes les modifications sont dans le zip `boutique_modifie.zip`.

## 1. Retrait de `HistoryModal.tsx` et `Modal.tsx`

- Les deux fichiers sont **supprimés** (`src/components/shop/HistoryModal.tsx` et `src/components/shop/Modal.tsx`).
- Le zip ne contenait **pas de dossier `.git`**, donc je n'ai pas pu faire `git rm`. La suppression est faite sur les fichiers. Chez toi, `git add -A` enregistrera le retrait.
- Ils ne bloquaient plus que le build : `HistoryModal` n'était importé nulle part (le layout ne l'utilise plus), et `Modal` n'était importé que par `HistoryModal`. Aucun autre fichier n'est touché par ce retrait.
- Le test existant `curtain-modal-render.test.tsx` vérifie déjà que le layout ne contient plus `HistoryModal`.

## 2. Menu hamburger, panier (et commande) en plein écran sur mobile

Fichier : `src/styles/ui.css` (nouvelle règle `@media (max-width: 699px)`).

- Avant : sur téléphone, le panneau laissait une bande du site à gauche, avec des marges et des coins arrondis.
- Maintenant, sous 700 px : le panneau occupe **tout l'écran** (`--drawer-w: 100%`, marges à 0, coins droits). Les rideaux de couleur gardent leur glissement depuis la droite, mais couvrent tout l'écran.
- La hauteur utilise `100dvh` (avec repli `100vh`), pour que le bas ne soit pas masqué par la barre d'adresse du navigateur mobile.
- **Ordinateur : inchangé** (panneau collé à droite, 34 rem, site dimmé derrière).
- Le menu, le panier, la commande et la confirmation partagent le même composant (`CurtainModal`). Ils passent donc **tous** en plein écran sur mobile. Sinon, on aurait un panier plein écran qui ouvre une commande en panneau partiel.
- Commentaires mis à jour dans `CurtainModal.tsx` et `MenuModal.tsx`, ainsi que `docs/REFONTE-RIDEAUX-FOOTER-CONTACT.md` et `TODO.md`.

## 3. « Ma boutique » → « MEËRA KINKS »

« Ma boutique » n'existait que comme **nom par défaut** de la boutique (réglage `storeName`). Ce nom s'affiche dans le titre du menu, l'attribut `alt` du logo, le pied de page (© année), les e-mails, les reçus et les titres de page.

- `src/server/services/catalog.queries.ts` : valeur par défaut → `MEËRA KINKS`.
- `prisma/seed.ts` : nom de boutique créé au seed → `MEËRA KINKS` (toujours remplaçable par `SEED_STORE_NAME`).
- `src/server/services/notifications.service.ts` : valeur de repli (était `Meëra Kinks`) → `MEËRA KINKS`, pour être cohérent.
- **Nouvelle migration** `prisma/migrations/20261124000000_store_name_meera_kinks/migration.sql` : met à jour les bases **déjà créées** qui portent encore « Ma boutique ». Sans elle, ta base existante garderait l'ancien nom malgré le changement du code. Un nom que tu aurais choisi toi-même n'est pas écrasé (`WHERE "storeName" = 'Ma boutique'`). Elle s'applique avec `prisma migrate deploy` (ce que fait `build:vercel`).
- Test `catalog.queries.test.ts` adapté.
- Je n'ai pas modifié les anciens cahiers des charges versionnés, qui citent « Ma boutique vous propose… » comme texte historique.

## 4. Header : « Boutique » → « Commander »

- `src/components/shop/Header.tsx` : le bouton orange du header affiche maintenant **Commander**.
- Il mène toujours au catalogue (`/boutique`), puisqu'on choisit les produits avant de commander. Le panier et le formulaire de commande s'ouvrent ensuite depuis l'icône panier. Si tu préfères qu'il ouvre directement le panier, c'est une ligne à changer.
- J'ai compris « ma boutique au header » comme ce bouton. Dis-moi si tu voulais autre chose.
- L'entrée « Boutique » du menu (hamburger) n'est pas changée, puisque tu as parlé du header.
- Tests `shop-render` et `product-cart-render` mis à jour.

## 5. Formulaire de contact : un seul champ « Contact » avec select WhatsApp / E-mail

Fichiers : `src/components/shop/ContactForm.tsx`, `src/content/landing.ts`, `src/styles/ui.css`.

- Les deux boutons radio « Sur WhatsApp / Par e-mail » **et** les deux champs séparés sont remplacés par **un seul champ « Contact »** :
  - un **select** `WhatsApp | E-mail` ;
  - à côté, un champ qui s'adapte : **WhatsApp** → indicatif + numéro ; **E-mail** → adresse e-mail.
- Sur téléphone, le select prend toute la largeur, et le champ passe en dessous (testé à 390 px).
- Le modèle de données et le schéma ne changent pas (`replyChannel`, `phone`, `email`) : l'API `/api/v1/contact` reste identique.
- Textes (`landing.ts`) : `replyLabel`, `phoneLabel` et `emailLabel` (devenus inutiles) sont remplacés par `contactLabel`, `contactHelp`, `channelAria` et `phoneHelp`.

## 6. Indicatif tapé librement (contact ET commande)

**Ta question : « et s'il n'y a pas son indicatif, il fait comment ? »** Avec une liste fermée, il ne pouvait pas. Maintenant il n'y a plus de liste.

- Nouveau composant partagé `src/components/shop/PhoneInput.tsx`, utilisé par le contact **et** par la commande, donc le même comportement partout :

  `+ [ 225 ] [ numéro ]`

  - L'indicatif est un champ où le client **tape** son indicatif (225 par défaut, chiffres seulement, 4 maximum). Un « + » ou des espaces collés sont retirés automatiquement.
  - Si l'indicatif est connu, on affiche le pays (« Pays : Côte d'Ivoire »). S'il ne l'est pas : « Pays non listé : aucun souci, votre indicatif est accepté tel quel ». **Tout indicatif est accepté.**
  - Le client peut aussi coller son numéro complet avec « + » dans le champ du numéro (c'était déjà géré).
- **Commande** (`CheckoutForm.tsx`, `checkout-form.ts`) : le select de pays et l'option « Autre pays » (avec son second champ) sont supprimés. `OTHER_DIAL_CODE` et `otherDialCode` n'existent plus.
- **Sécurité de saisie** (`contact.schema.ts`) : un indicatif **effacé** par le client n'est plus remplacé en silence par 225. Sinon, un numéro français « 06… » aurait été enregistré comme un numéro ivoirien. Il reçoit maintenant « Indiquez l'indicatif du pays (ex. 225) ». La validation de la commande se comportait déjà ainsi.
- `phone.ts` : ajout de `sanitizeDialCode` et `dialCountryName`. La liste `DIAL_CODES` est conservée : elle sert à reconnaître le pays et au formulaire admin d'anonymisation.
- `README.md` mis à jour (ligne sur le téléphone).

## 7. Tests ajoutés ou adaptés

- Nouveau `tests/unit/contact-form-render.test.tsx` : le champ Contact (select + indicatif libre) et la règle CSS plein écran mobile.
- `phone.test.ts` : indicatif nettoyé, pays reconnu ou inconnu, numéro complet avec « + ».
- `contact.schema.test.ts` : indicatif inconnu accepté, indicatif effacé refusé.
- `checkout-form.test.ts` et `checkout-render.test.tsx` : plus de « Autre pays », indicatif libre.

## 8. Ce que j'ai vérifié, et ce que je n'ai pas pu vérifier

Le projet n'avait pas de `node_modules` et l'installation de paquets est désactivée ici. Je n'ai donc **pas pu lancer `npm run build`, `npm run typecheck` ni `npm test`**. Lance-les chez toi avant de déployer.

Ce que j'ai vérifié à la place, en exécutant le vrai code du projet :

- Rendu serveur de `ContactForm` et de `PhoneInput` (balisage, ids, `aria-*`, labels reliés).
- Logique : indicatif inconnu (971) accepté dans le contact et dans la commande (`+971501234567`) ; indicatif vide refusé avec le bon message ; numéro collé avec « + » accepté.
- Rendu navigateur (Chromium) avec les vraies feuilles de style :
  - panneau du menu = 390×844 sur mobile (plein écran), et collé à droite sur ordinateur ;
  - champ Contact bien aligné sur mobile et sur ordinateur.

À contrôler chez toi : l'animation GSAP des rideaux sur un vrai téléphone, et les tests unitaires que j'ai écrits sans pouvoir les lancer.

## 9. Fusion du patch `boutique-ui-patch.zip`

Le patch (11 fichiers) était basé sur le zip d'origine. Je l'ai fusionné avec mes modifications.

**Copiés tels quels** (je n'y avais pas touché) : `LandingSections.tsx`, `Spaghetti.tsx`, `a-propos/page.tsx`, `(boutique)/page.tsx`, `tokens.css`, `tests/unit/spaghetti-render.test.tsx`, `tests/unit/shop-content.test.ts`.

**Fusionnés à trois voies** (modifiés des deux côtés) :
- `landing.ts` : ajout des `titleGhost` du patch à côté de mes textes du champ Contact. Aucun conflit. J'ai vérifié que chaque mot « ghost » est bien un mot de son titre (11 sections).
- `shop.css` : aucun conflit (ses règles `.why-*` et sections orange, mes règles `.phone-row` / `.dial-group`).
- `ContactForm.tsx` : les trois `field-full` du patch (référence de commande, message, consentement) + mon champ Contact.
- `ui.css` : **1 conflit**, sur le bloc « Contact ». Le patch restyle le formulaire en grille à 2 colonnes avec des champs à bordure pointillée. Résolution : j'ai gardé son bloc en entier, retiré sa règle `.phone-row select` (il n'y a plus de select de pays), et ajouté mes règles du champ Contact et de l'indicatif adaptées à son style.

**Adaptation faite pour que les deux tiennent ensemble** :
- Le champ « Contact » est en pleine largeur (`field-full`) dans la grille à 2 colonnes : « Votre sujet » et « Nom complet » restent côte à côte, mais le select + l'indicatif + le numéro auraient été trop serrés dans une demi-colonne.
- Le select WhatsApp / E-mail et le champ d'indicatif reprennent la bordure pointillée et les coins arrondis du patch.
- Rendu vérifié à 390 px et 1280 px.

**Non vérifié** : le reste du patch (sections de la landing, titres « ghost », cartes « Le soin en toute simplicité », sections orange). Je ne l'ai pas modifié et je n'ai pas pu lancer le site en entier ici. Les tests du patch n'ont pas été exécutés (pas de vitest installé).

## Liste des fichiers

**Supprimés** : `src/components/shop/HistoryModal.tsx`, `src/components/shop/Modal.tsx`

**Créés** : `src/components/shop/PhoneInput.tsx`, `prisma/migrations/20261124000000_store_name_meera_kinks/migration.sql`, `tests/unit/contact-form-render.test.tsx`, `RAPPORT_MODIFICATIONS.md`

**Modifiés** : `README.md`, `TODO.md`, `docs/REFONTE-RIDEAUX-FOOTER-CONTACT.md`, `prisma/seed.ts`, `src/components/shop/{CheckoutForm,ContactForm,CurtainModal,Header,MenuModal}.tsx`, `src/content/landing.ts`, `src/lib/shop/{checkout-form,phone}.ts`, `src/lib/validation/contact.schema.ts`, `src/server/services/{catalog.queries,notifications.service}.ts`, `src/styles/{shop,ui}.css`, `tests/unit/{catalog.queries,checkout-form,checkout-render,contact.schema,phone,product-cart-render,shop-render}.test.ts(x)`

---

# Suite du 24 novembre 2026 : eyebrows, rideaux, filigrane, icônes

## 10. Retrait complet des eyebrows

- Plus aucun surtitre au-dessus des titres : la clé `eyebrow` est retirée de chaque section de `src/content/landing.ts`, et les balises correspondantes de `LandingSections.tsx`, `(boutique)/page.tsx`, `a-propos/page.tsx`, `NotFoundContent.tsx` (« ERREUR 404 ») et `OrderConfirmation.tsx` (« Commande enregistrée »).
- CSS : règles `.eyebrow`, `.hero-eyebrow` et la pastille marron `.section-brand .eyebrow` supprimées (`shop.css`, `ui.css`).
- Le haut du héros reçoit un peu plus d'air (`.hero` : `padding-block: clamp(2.5rem, 8vw, 4rem) 0`) puisque le surtitre n'est plus là.
- La confirmation de commande en modal garde son titre (« Merci… ») dans l'en-tête du panneau ; rien n'est perdu.
- Test `tests/unit/no-eyebrow.test.ts` : échoue si le mot « eyebrow » réapparaît dans `src/`.

## 11. Rideaux (menu, panier, commande, confirmation) : l'animation rejoue à chaque fois

- **Cause** : à la 2e ouverture d'un même modal, rideaux et panneau sont encore rangés hors écran à droite quand `showModal()` donne le focus au bouton ✕. Le navigateur faisait défiler le `<dialog>` (`overflow: hidden`) pour le montrer : le panneau semblait déjà en place et les rideaux partaient à gauche. La 1re ouverture de chaque modal marchait, les suivantes non.
- **Correctif** : `CurtainModal.tsx` remet `scrollLeft`/`scrollTop` à 0 juste après `showModal()` ; `ui.css` ajoute `overflow: clip` (aucun défilement possible) avec `overflow: hidden` en repli.
- **Vérifié dans Chromium** (vrai composant, vrai CSS, GSAP) : sur l'ancien code, échec dès la 2e ouverture du menu ; sur le nouveau, 5 ouvertures/fermetures alternées menu et panier + enchaînement menu → panier, sans décalage. Test de régression : `tests/unit/curtain-replay.test.ts`.
- Non vérifié : sur un vrai téléphone, et dans l'application Next complète (banc d'essai isolé).

## 12. Filigrane du pied de page dans la police du logo

- Le logo est écrit en **Choret Fudyng Bubble** (Alit Design) : gratuite en usage personnel seulement, licence commerciale payante, fichier absent du projet. Je ne l'ai pas embarquée.
- Police libre la plus proche : **Modak** (licence OFL, usage commercial libre), auto-hébergée : `public/fonts/modak-latin-400.woff2` + `modak-OFL.txt`. Variable `--font-logo` dans `tokens.css` ; le filigrane l'utilise (`.footer-watermark`).
- Modak ressemble au lettrage « Meëra » mais n'est pas identique. Si la licence de Choret Fudyng Bubble est achetée : déposer le `.woff2` dans `public/fonts`, déclarer son `@font-face` dans `tokens.css` et placer son nom en tête de `--font-logo` (une seule ligne).
- Taille : `clamp(2.2rem, 14.5vw, 11.5rem)`, le texte occupe environ 88 % de la largeur sur téléphone.

## 13. Icônes WhatsApp, Instagram, TikTok, Facebook

- Nouveau `src/lib/shop/socials.ts` (`buildSocialLinks`) : source unique, ordre WhatsApp, Instagram, TikTok, Facebook. Un réseau sans lien n'apparaît pas (aucun lien fabriqué).
- **Pied de page** : sous le logo, mêmes icônes (l'e-mail reste en dernier s'il est renseigné).
- **Menu hamburger** : rangée d'icônes rondes au pied du menu (remplace les liens texte Instagram/TikTok/Facebook ; WhatsApp y est ajouté). Chaque icône a un `aria-label`.
- **Pourquoi elles ne s'affichaient pas chez toi** : les liens viennent des réglages en base, il n'existe pas d'écran pour les saisir et le seed ne réécrit jamais une base existante. Solution sans toucher à la base : variables `INSTAGRAM_URL`, `TIKTOK_URL`, `FACEBOOK_URL` (https://, Vercel > Environment Variables, puis redéployer). Elles ne comblent que les liens vides ; un lien saisi en base l'emporte. Le numéro WhatsApp vient toujours des réglages (`sellerWhatsApp`).
- Tests : `tests/unit/socials.test.tsx` (ordre, pied de page, filigrane, repli par l'environnement) ; `shop-render.test.tsx` mis à jour.

## 14. Tests

- Suite complète : 914 réussis, 35 échecs. **Les 35 échecs existaient avant ces modifications** (`orders.service.test.ts` : 34, `orders-admin.service.test.ts` : 1, champ `infoConfirmed` absent des données de test) et ne sont pas touchés ici. Avant : 904 réussis, 35 échecs.
- `npm run typecheck` : aucune erreur dans les fichiers modifiés ; les erreurs restantes viennent du client Prisma non généré hors ligne (`prisma generate` à lancer chez toi).
- `npm run build` non lancé.

**Fichiers modifiés** : `.env.example`, `public/fonts/` (+ `modak-latin-400.woff2`, `modak-OFL.txt`), `src/app/(boutique)/{layout,page}.tsx`, `src/app/(boutique)/a-propos/page.tsx`, `src/components/shop/{CurtainModal,Footer,LandingSections,MenuModal,NotFoundContent,OrderConfirmation}.tsx`, `src/content/landing.ts`, `src/lib/shop/socials.ts` (nouveau), `src/server/services/catalog.queries.ts`, `src/styles/{shop,tokens,ui}.css`, `tests/unit/{shop-render,spaghetti-render}.test.tsx`, nouveaux : `tests/unit/{no-eyebrow,curtain-replay,socials}.test(s)`.

---

# Mise à jour du 25 novembre 2026 : landing (hero, pot 3D, boutique, contact, marges, polices)

## 15. Hero
- `public/stage/hero2.webp` remplacée par la nouvelle photo (1086 × 1448, WebP, 253 Ko). Même nom de fichier : aucune référence à changer. `width`/`height` et `posterAlt` mis à jour.
- Le paragraphe « Hydratation, nettoyage ou nutrition… Une routine plus claire commence ici. » est **retiré** (clé `LANDING.hero.text` supprimée, balise `<p class="lead hero-lead">` supprimée). La phrase de réassurance sous les boutons reste.
- Le titre du hero est écrit en **Modak** (voir §20). La taille venait d'une règle `.hero h1` (shop.css) qui écrasait `--text-hero` : corrigé dans `titles.css`.

## 16. Pot 3D Fluffy Kinks à la place de l'élixir
- `public/models/fluffy-kinks-jar.glb` (fourni) remplace `elixir-winter-50ml.glb` (supprimé). `STAGE.models.elixir` devient `STAGE.models.jar` (`src/lib/stage/config.ts`, `engine.ts`).
- Le fichier est compressé en **meshopt** (`EXT_meshopt_compression`) : `engine.ts` branche `MeshoptDecoder` sur le `GLTFLoader`. Sans cela, le modèle ne se charge pas.
- **CSP** : `'wasm-unsafe-eval'` ajouté à `script-src` (`config/security-headers.mjs`) : le décodeur meshopt est du WebAssembly. Cela n'autorise ni `eval()` ni `new Function()`. Test ajouté dans `csp.test.ts`.
- Orientation : l'étiquette du fichier regarde vers +X ; `frontYaw = -π/2` la tourne vers la caméra (déterminé en décodant les sommets et la texture du fichier).
- Le repère du hero (`.stage-anchor-hero`) est posé sur le pot « Velvet » de la nouvelle affiche ; les repères de la section « guide » ont les proportions du pot (largeur / hauteur ≈ 0,9) au lieu de celles d'un flacon.

## 17. La page boutique est dans la landing
- Nouveau composant `ShopCatalog` (`src/components/shop/ShopCatalog.tsx`) : l'ancienne page `/boutique` (recherche, catégories, offres, tri, grille) devient la section `#boutique`, **juste après la section « guide »** (`Why`). Filtrage dans le navigateur (`filterShopProducts` dans `src/lib/shop/search.ts`) : la landing reste statique.
- `PUBLIC_ROUTES.shop` vaut maintenant `/#boutique` (en-tête, menu, panier, fiches, catégories).
- `/boutique` est redirigée définitivement (308) vers `/#boutique` dans `next.config.mjs`, avec sa requête (`/boutique?filtre=offres` → `/?filtre=offres#boutique`, relue par le catalogue). La page `src/app/(boutique)/boutique/page.tsx` est supprimée, `/boutique` quitte le sitemap.
- Les sections « produits par catégorie » (cartes sticky) restent plus bas ; leur ancre devient `#par-categorie` (l'ancre `#boutique` est celle du catalogue).
- Ordre de la landing : hero → bandeau → guide → **boutique** → collections → produits par catégorie → FAQ → **contact** → CTA.

## 18. Contact avant le CTA
- « Parlons de votre routine. » + texte à gauche, **fixes** (sticky ≥ 900 px) ; formulaire à droite, qui défile. Empilé sur téléphone. Placé avant le CTA.
- Note du CTA : « …Écrivez-nous juste au-dessus. » (elle disait « en dessous »).

## 19. Spray sous le fond du CTA
- `.cta-card` passe à `position: relative; z-index: 31` : au-dessus du canvas 3D (30). Le spray glisse sous la carte du CTA.

## 20. Marges et polices
- `--gutter: clamp(1.25rem, 6.25vw, 8rem)` : ≈ 100 px de chaque côté à 1600 px (les repères rouges de la capture), 20 px mini sur téléphone. S'applique à `.container` : en-tête, sections, pied de page et toutes les pages.
- Nouveau `src/styles/titles.css` (chargé en dernier) : **Modak**, la police du filigrane (`--font-logo`), pour le grand titre du hero et les titres de sections. Graisse 400 + `font-synthesis: none` (Modak n'a pas de gras). Préchargée dans le layout.

## 21. Tests
- Ajoutés : `tests/unit/shop-catalog.test.tsx` (filtre, tri, rendu du catalogue), cas `wasm-unsafe-eval` dans `csp.test.ts`.
- Adaptés : `spaghetti-render`, `shop-render` (hero sans description, liens `/#boutique`), `seo-indexation` (plus de `/boutique` ni de sitemap `/boutique`), `routes-weight-color`.
- **Non exécutés ici** : pas de réseau, donc pas de `npm install`. Vérifié : syntaxe de tous les fichiers modifiés (esbuild) et logique du filtre (exécutée sous Node). À lancer chez toi : `npm run typecheck && npm test && npm run build`.

## 22. Fusion avec `boutique-complet.zip` (vitrine photo)
- Base de la fusion : `boutique-complet.zip` (vitrine photo des six soins, jeu Cosmetic Smash retouché). Fusion à trois voies avec la version d'origine : seuls `layout.tsx`, `landing.ts` et `page.tsx` étaient touchés des deux côtés, plus `boutique/page.tsx` (modifiée par la vitrine, supprimée ici).
- `src/app/(boutique)/page.tsx` : en mode vitrine (`SHOWCASE_ENABLED`), la section `#boutique` (ShowcaseGrid) est **juste après la section « guide »**. Hors vitrine, c'est `ShopCatalog`, puis les collections et `#par-categorie`. Le bouton « Voir toute la boutique » est retiré : il pointait vers `/boutique`, désormais cette même section.
- `src/app/(boutique)/boutique/page.tsx` (et sa version `ShowcasePage`) : supprimée ; `/boutique` redirige vers `/#boutique`.
- `src/app/(boutique)/layout.tsx` : `showcase.css` conservé, `titles.css` chargé après `stage.css`, préchargement de Modak.
- `src/content/landing.ts` : les clés du jeu (`muteAction`, `unmuteAction`, `controls`) sont conservées ; hero sans description, nouvelle `posterAlt`, note du CTA corrigée.
- `src/styles/showcase.css` : règles `.showcase-page` et `.showcase-more` retirées (plus de page `/boutique`, plus de bouton).
- `docs/VITRINE-PHOTOS.md` : mis à jour (où ça s'affiche, passage au catalogue, fichiers touchés).
- Non exécuté ici (pas de `node_modules`) : `npm ci && npm run typecheck && npm test && npm run build`.

## 23. Slide produit, héros image 2, fin de la scène 3D
- **Cartes de la boutique** : plus de deuxième image au survol ni au toucher (`ShowcaseCard` n'est plus un composant client). Chaque carte est un lien vers `/produit/<id>`. **Fiche produit** : `ShowcaseProductView` (galerie en slide existante, nom, type, contenance, pas de prix). Voir `docs/VITRINE-PHOTOS.md`.
- **Ordre** : Fluffy Kinks, Slik, Mousse Kinky, Velvet, Elixir Wunter, Brume.
- **Héros** : `public/stage/hero2.webp` = image 2 (Mousse Kinky + Fluffy Kinks sur les cheveux), image fixe.
- **Scène 3D retirée** (la cliente n'aime pas les effets GLB) : plus de pot Fluffy/Velvet ni de spray Brume qui défilent, plus de zigzag. Supprimés : `src/components/shop/ScrollStage.tsx`, `src/lib/stage/config.ts`, `src/lib/stage/engine.ts`, `public/models/*.glb`. `page.tsx` ne monte plus `<ScrollStage />` ; `LandingSections.tsx` n'a plus aucun repère `data-stage-*` (héros, « guide », FAQ, CTA) ni de colonne vide à côté des cartes et de la FAQ. Le CTA garde sa photo actuelle (`cta1.webp`), fixe. Conséquence : plus de défilement lissé (Lenis) ni d'animation GSAP des trois points du CTA (ils s'affichent directement).
- **Section « guide »** : les cartes qui se chevauchent (sticky empilées) du téléphone s'appliquent aussi sur ordinateur, dans une colonne centrée de 46 rem (`#pourquoi-nous .why-steps` dans `stage.css`).
- Laissé tel quel : `config/security-headers.mjs` (`'wasm-unsafe-eval'`, testé par `csp.test.ts`) ; `package.json` : `three` et `lenis` ne servent plus (à retirer si rien d'autre ne les utilise). `docs/MERGE-SCROLL3D_V0_11.md` décrit une scène qui n'existe plus.
- Vérifié : rendu réel des composants + vrai CSS dans Chromium (1440 px et 390 px). `showcase.test.tsx` : 12 passés (lanceur provisoire). **À lancer chez toi : `npm run typecheck && npm test && npm run build`.**
- **Non fait** : GLB de marque dans le loader et dans le jeu (pots à 20 points, fond qui prend la couleur du pot coupé). Ton zip contient un jeu « retouché » que je n'ai pas : envoie-moi `src/lib/smash/`, `SmashGame.tsx`, `IntroLoader.tsx`, `smash.css` si tu veux que je les branche (à confirmer vu que la cliente n'aime pas les effets GLB).

## 24. Retouches du 25 novembre 2026 (menu, panier, CTA, fonds, festons)

**Logo à gauche (menu et panier).** `CurtainModal` accepte `logoSrc` / `logoLabel` : le logo de la marque (le même que l'en-tête du site) tient la gauche de l'en-tête du modal, le ✕ reste à droite. Le titre reste dans le HTML (nom accessible), masqué à l'écran (`visually-hidden`). Le logo n'est pas un lien, pour que le focus reste sur ✕ à l'ouverture (comportement d'avant, voir la régression des rideaux). `brandTitle` et le titre en cursive sont retirés (plus aucun usage). Commande et confirmation gardent leur titre. Fichiers : `CurtainModal.tsx`, `MenuModal.tsx`, `CartModal.tsx`, `(boutique)/layout.tsx` (passe `storeName` au panier), `ui.css`.

**Panier inspiré de la capture Bucks Sauce.** Une icône corbeille (zone tactile 44 px) sur chaque produit remplace le lien texte « Retirer » (`aria-label` « Retirer {produit} du panier ») ; quantité dans une boîte à bordure marron avec grands boutons « − 1 + » ; barre du bas sombre (`--color-brown-deep`) avec le grand bouton beige « Passer commande » ; barre de défilement fine marron. Libellés inchangés : « Sous-total » reste « Sous-total » car la livraison n'est pas encore comptée. Fichiers : `CartModal.tsx`, `shop.css`.

**CTA final.** Les trois points (« Des soins classés par besoin »…) et la note (« Une question avant de commander ? »…) sont retirés : composant, textes de `landing.ts`, styles de `stage.css` et l'animation GSAP qui les ciblait dans `lib/stage/engine.ts`.

**Un seul fond, du héros au CTA.** La vague orange sous le héros est retirée (le héros reprend un peu de marge basse) ; la section « guide » n'est plus un aplat orange ; Instagram et Contact ne sont plus teintés ; le bandeau défilant n'a plus d'aplat (il garde deux filets en pointillés) ; la carte « message envoyé » du contact reçoit un contour pointillé pour rester visible sur le fond uni. Les sections « catégories » (inactives tant que `SHOWCASE_ENABLED` vaut `true`) gardent la couleur de leur besoin.

**Festons retirés.** Pied de page de la vitrine (`footer-scallop`), barre du haut du back-office (`.admin-topbar::after`) et bord du menu latéral du back-office (`admin-side-edge`, élément et styles ; la grille place maintenant `.admin-body` explicitement en colonne 2).

**Tests.** Nouveau `tests/unit/modal-logo-cart-landing.test.tsx`. Non exécuté ici (pas de `node_modules`, pas de réseau) ; vérifié : syntaxe de tous les fichiers modifiés et rendu visuel sur maquette avec les vrais fichiers CSS. À lancer chez toi : `npm run typecheck && npm test && npm run build`.

## 25. Catalogue Meëra Kinks : produits, duos, gamme complète, et fusion des quatre livraisons (26 novembre 2026)

**Ce qui est livré (première version : vitrine lue dans le code ; remplacée par le § 26 : lue en base)**
- **Boutique (landing, `#boutique`)** : légende des couleurs, puis trois groupes : *Nos soins* (6), *Nos duos* (3), *La gamme complète* (1, en grand et centrée). Pastille « Offre » sur les duos et la gamme. Toujours pas de prix sur les cartes. Ordre des soins conservé : Fluffy Kinks, SLIK, Mousse Kinky, Velvet, Elixir Wunter, Brume.
- **Fiches `/produit/<id>`** (dix, prérendues) : photos en slide, couleur ou offre, nom en Modak, sous-titre, **prix** (soin : un prix ; offre : ancien prix barré d'un trait, prix réel, « Économie : … FCFA », règle du dossier), fiche express ; mode d'emploi numéroté, précautions, ingrédients (INCI) repliables, PAO et fabrication ; offres : produits réunis (liens) et matrice des précautions ; offres liées sur chaque fiche. « Commande bientôt disponible. » : la commande reste fermée.
- **Données** : `src/content/catalogue.ts` (dossier v1.1, rien d'inventé), `src/lib/shop/catalogue.ts` (prix des offres calculés, précautions, regroupement, lignes de base), `prisma/seed-catalogue.ts` (`npm run db:seed:catalogue`), photos de `public/products/` (6 nouvelles : duos et gamme, WebP). Détail et mode d'emploi : `docs/CATALOGUE-PRODUITS.md`.
- **Tests** : `catalogue.test.ts` (conformité au dossier : prix, économies, étapes, ingrédients, matrice des précautions, photos, validité pour le formulaire du back-office, plan du seed), `showcase.test.tsx` réécrit (groupes, prix, fiches). Aucun changement des tests de commandes.

**Fusions** (à trois voies, fichier par fichier ; aucune livraison n'est écrasée en bloc)
- *landing-maj* puis *landing-maj3* : appliquées dans l'ordre. maj3 a retiré la scène 3D (`ScrollStage`, `lib/stage/*`, GLB).
- *retouches-25nov* (construite sur la ligne qui avait encore la scène 3D) : menu, panier, logo, CTA, fonds, festons repris. Sa modification de `lib/stage/engine.ts` est sans objet (fichier supprimé par maj3) ; le test `modal-logo-cart-landing` vérifie maintenant que ce fichier n'existe plus.
- *5-update* (back-office) : repris tel quel, sauf deux points. (1) Son `admin.css` et `AdminShell.tsx` réintroduisaient le **feston du menu latéral** que la retouche du 25 novembre avait retiré (et que son test vérifie) : il est retiré à nouveau. (2) `package.json` : `recharts` ajouté, `three`/`lenis`/`@types/three` restent retirés.
- **`package-lock.json`** : celui de la livraison d'origine était désynchronisé (`npm ci` échouait : `three`, `lenis`, `@types/three` absents). Il est régénéré ; `npm ci --dry-run` passe.

**Vérifié ici** : `npm run typecheck` propre ; `npm test` : 1 195 réussis, 38 échecs identiques à ceux d'avant mon travail (`orders.service` 34, `cookie-ui` 2, `customer-data.service` 1, `orders-admin.service` 1) ; `next build` réussi (dix fiches prérendues) ; rendu Chromium 390 et 1 440 px de la boutique et des fiches (soin, duo, gamme) : pas de débordement, pas d'image cassée, pas d'erreur console.
**Non vérifié** : le seed contre une vraie base ; les courbes Recharts du back-office (non lancées) ; `npm run e2e:visual` ; `npm run lint` (le projet n'a pas de configuration ESLint : `next lint` pose une question interactive).

## 26. Produits en base (seed), témoignages, FAQ (26 novembre 2026, 2e livraison)

**Demandes** : (1) styler l'accordéon de la FAQ comme celui des ingrédients ; (2) produits dans le seed `npx prisma`, modifiables dans l'onglet Produits de l'admin, photos chez Cloudinary ; (3) onglet « Témoignages » (captures d'écran déposées par la vendeuse) et slide automatique avant la FAQ, flèches aux extrémités.

**FAQ** : `.faq-list` reprend le style de `.fiche-inci` (carte à bord marron, question en Modak, pastille ronde + / –) : un seul bloc de styles partagé dans `src/styles/fiche.css` ; les anciennes règles de `shop.css` sont retirées.

**Produits en base** : la vitrine et les fiches lisent désormais la base (`getShowcaseRows`, `getProductsBySlugs`, fiche = `getProductPage`). Le catalogue du dossier devient la **source du seed** : `prisma/catalogue-seeder.ts`, appelé par `prisma/seed.ts` (`npx prisma db seed`, `SEED_CATALOGUE=0` pour l'ignorer) et par `npm run db:seed:catalogue`. Aucun champ ajouté à la base : la fiche lit les champs existants de l'admin (« Caractéristiques » en « Libellé : valeur », « Mode d'utilisation » une étape par ligne, prix et prix promotionnel) via `src/lib/shop/product-sheet.ts` ; la limite d'une ligne de caractéristique passe de 200 à 600 caractères (liste INCI) ; aide ajoutée sous les champs du formulaire. Les photos sont envoyées chez Cloudinary par le seed (dossier `boutique/products`) : la base garde adresse et identifiant. `ProductFiche` sert la vitrine **et** la commande ouverte (le bouton d'achat s'y ajoute) ; `ShowcaseProductView.tsx` est supprimé. La composition des offres reste dans `catalogue.ts` (liens « Dans ce duo »).

**Témoignages** : modèle `Testimonial` + migration `20261126000000_testimonials` ; type d'envoi `testimonial` (dossier Cloudinary `boutique/testimonials`) ; service, validation et routes `/api/v1/admin/testimonials` (création, modification, rangement, suppression) ; écran `/admin/temoignages` et entrée de menu ; section `#temoignages` avant la FAQ (slide : défilement automatique, flèches aux extrémités, boucle, pause, accessibilité). Détail : `docs/TEMOIGNAGES.md`.

**Bug trouvé au contrôle navigateur** : la section Témoignages passait une fonction à un composant client (refusé par Next : erreur 500 sur la landing). Corrigé (modèle de texte `{position}` / `{total}`) et couvert par un test.

**Vérifié** : `npm run typecheck` propre ; `npm test` : 1 250 réussis, 38 échecs identiques à ceux d'avant (`orders.service` 34, `cookie-ui` 2, `customer-data.service` 1, `orders-admin.service` 1) ; `next build` réussi ; Chromium 390 et 1 440 px : slide (avance seul, flèches, boucle dans les deux sens, pause), FAQ, boutique, fiches, sans erreur console (`E2E_FAKE_DATA=1 E2E_CATALOGUE=meera`).
**Non vérifié** : seed, migration et envoi Cloudinary contre une vraie base et un vrai compte ; écrans admin dans un navigateur (derrière la connexion) ; `e2e:visual`.

# Mise à jour du 27-28 novembre 2026 : panier sur la vitrine, loader, analytics, pied de page, mini-jeu

Fusion de `boutique-maj-26nov-fichiers.zip` (vitrine lue en base, témoignages, seed du catalogue) **puis** reprise de toute la liste de demandes par-dessus. Sauvegarde de mon arbre avant la fusion : hors du projet. Le zip de la mise à jour n'a pas de `MANIFEST.txt` repris : ce rapport en tient lieu.

## 27. Cartes de la vitrine : prix et « + » (au lieu du poids et du bouton « Ajouter au panier »)

- Carte : **seul le prix** s'affiche (prix promotionnel si le produit en a un), à la place du poids / de la contenance. Source : base (`price`, `salePrice`) via `toShowcaseCard` ; `meta` reste dans les données (tests) mais n'est plus affiché.
- Ajouter au panier : une **icône « + »** ronde en bloc déformé (`--radius-blob`), dégradé léger de la couleur du produit (`data-gamme` : jaune → doré orangé, orange, marron ; orange par défaut). **Ordinateur** : elle apparaît au survol de la photo (ou au focus clavier) avec un voile dégradé ; **téléphone / tactile** : elle est déjà là, en bas à droite de la photo. Au clic : pastille ✓ pendant 1,4 s et annonce « … ajouté au panier » pour les lecteurs d'écran. Produit épuisé : pas de « + ».
- **Le sélecteur − 1 + n'est que dans la fiche produit (slug) et dans le panier** (jamais sur les cartes) : `ProductPurchase` (− 1 + puis « Ajouter au panier ») s'affiche sur la fiche même quand la vitrine est en mode « photo ».
- Interrupteur : `SHOWCASE_CART` dans `src/content/vitrine.ts` (`true` par défaut). À `false` : plus de « + » sur les cartes et la fiche redit « Commande bientôt disponible ».
- Fichiers : `ShowcaseAdd.tsx` (nouveau, client), `ShowcaseCard.tsx`, `catalogue.ts`, `catalog.queries.ts` (+ `stock` dans `FICHE_CARD_SELECT`), `e2e/fakes/catalog.queries.ts`, `produit/[slug]/page.tsx`, `boutique/page.tsx` (rebranché sur `getShowcaseRows` + `groupShowcase`), `showcase.css`, `fiche.css`, `tokens.css`.

## 28. Loader d'ouverture, seed, `vercel.json`

- Loader : les cinq images produit **sans fond** (Elixir Wunter, Mousse Kinky, Velvet, Slik, Brume), converties en **WebP** (`public/loader/*.webp`), sont placées dans les taches colorées (`src/content/loader.ts`, `IntroLoader.tsx`).
- Seed : les **trois catégories** (Soins avec ses six produits, Nos duos, Gamme complète) sont créées par `prisma/seed.ts` / `catalogue-seeder.ts` ; lancement automatique du seed dans `build:vercel` (`package.json`) et `vercel.json`.

## 29. Back-office : page Analytics adaptée (ordinateur et téléphone)

`src/app/admin/(protege)/analytics/page.tsx` et `src/styles/admin.css` : classements en grille qui se replie (`.rank-grid`), libellés qui se coupent au lieu de déborder, entonnoir et visiteurs en cartes pleine largeur, tableaux **en cartes empilées sous 768 px** (`data-label` sur chaque cellule). Test de structure : `tests/unit/admin-analytics-layout.test.ts`.

## 30. Pied de page, boutons, section guide

- Pied de page : **Navigation avant Informations** ; le logo est **le même que celui du header** (`logo-meera-kinks.png`), posé sur une plaque beige en bloc déformé (lisibilité sur le fond du pied). Tests : `smash-render`, `socials`.
- Boutons principaux de la boutique (`.btn`, `.header-shop`, achat de la fiche, panier, formulaire de contact, barres de carte) : même forme **légèrement déformée** que « Découvrir les soins » (bloc `--radius-blob` en fin de `ui.css`). Le back-office n'est pas concerné.
- Section guide : le **chevauchement des cartes** (cartes qui s'empilent en collant) est actif sur **ordinateur comme sur mobile**, avec la même animation (`.why-step` en `position: sticky`, décalage `--i`). Test : `tests/unit/guide-stack.test.ts`.

## 31. Mini-jeu : les contenants sont les trois produits (GLB allégés)

- Les cinq contenants génériques (pot, pompe, compte-gouttes, tube, bouteille) sont remplacés par **trois produits** : `jar` = pot Fluffy Kinks, `dropper` = flacon Elixir Wunter, `bottle` = flacon Brume. Le jeu 2D de secours (WebGL absent) dessine pot, compte-gouttes et bouteille ; `drawPump` / `drawTube` sont supprimés.
- Nouveaux fichiers `public/assets/smash/{jar,dropper,bottle}{,-cut}.glb` : **781 Ko** pour les six (modèles d'origine : ~10 Mo ; ancien jeu : 1,3 Mo pour dix fichiers). Les GLB de `public/models` (fiches produit) ne sont pas touchés ; anciens `pump`, `spray`, `tube` retirés.
- Outil **`tools/optimize-product-glb.py`** (Python : numpy, scipy, Pillow ; `tools/meshopt_decode.py` relit le GLB compressé du pot) : allègement du maillage, texture de couleur à 512 px, sommets quantifiés, découpe en deux moitiés + disque de crème. Le pot de crème (430 000 triangles) est reconstruit par révolution de son profil avec une **texture cuite à nouveau** (étiquette et liseré doré nets). Commandes et détails : `public/assets/smash/README.md`.
- `glb.ts` accepte maintenant `KHR_mesh_quantization` (les autres extensions requises restent refusées) ; `TINT_CONFIG` : teinte légère (0,22) de la couleur de catégorie sur la texture ; `POT_MATERIAL` : pot et élixir « verre », brume « plastique ».
- Tests : `smash-3d` (six fichiers, moitiés recollées au plan x = 0, texture JPEG, poids < 800 Ko, < 6 000 triangles, extensions), `smash-pots`, planches `e2e/pots-sheet.mjs` et `burst-sheet.mjs`.

## 32. Ce que j'ai vérifié, et ce que je n'ai pas pu vérifier

**Vérifié** (sans réseau, sans `node_modules`) : syntaxe TypeScript des 417 fichiers `.ts` / `.tsx` (transpilation), scripts `.mjs` et Python ; rendu Chromium des cartes (390 et 1 440 px : survol, tactile, produit épuisé), de la fiche, de l'analytics (PC et mobile), du pied de page, des boutons et de la section guide ; le **jeu complet** tourne dans Chromium avec les trois modèles, découpe comprise ; les vérifications de `smash-3d` rejouées à la main sur les fichiers livrés (toutes passent).
**Non vérifié** : `npm run typecheck`, `npm test`, `next build`, `e2e:visual` (pas de dépendances installées ici : à lancer chez toi avant de déployer) ; le seed contre une vraie base ; Cloudinary (non configuré ici : les images du seed peuvent rester locales).
**À savoir** : le prix des cartes vient de la base ; le prix « statique » de la fiche (`FichePrice`) peut donc différer si tu modifies un prix dans l'admin (la fiche lit déjà la base pour l'achat). La commande dépend toujours de `CHECKOUT_ENABLED`. Origine et licence des trois modèles 3D : à vérifier (générateur 3D).


# Mise à jour du 2 décembre 2026 : chiffres clés du guide, jeu agrandi, témoignages sur ordinateur

## 33. Section guide : chiffres clés (« La confiance se tisse avec le temps. »)

- Ajoutés **après les cartes empilées** de la section guide (`#pourquoi-nous`), sans toucher à leur chevauchement : titre « La confiance se tisse avec le temps. », texte « Chaque commande est une histoire, chaque cliente une nouvelle aventure. », puis trois cartes.
- **50+ clientes livrées** : compteur qui monte de 0 à 50 quand la carte arrive à l'écran. **99 % de satisfaction** : compteur progressif (un peu plus lent) dans un **anneau qui se remplit** au même rythme. **Livraison en Côte d'Ivoire et à l'international** : petit **globe** (méridiens qui tournent doucement) avec deux **itinéraires** tracés depuis Abidjan et un point qui voyage ; un globe stylisé, pas une carte exacte.
- Le HTML du serveur contient déjà les chiffres **finaux** (lecteurs d'écran, robots, sans JavaScript) ; l'animation ne se joue qu'une fois, à l'arrivée à l'écran, et pas du tout si « moins d'animations » est demandé. Un bloc déjà visible au chargement n'est pas rejoué (pas de clignotement).
- **Pour changer un chiffre** : `src/content/landing.ts`, `LANDING.why.trust` (`clients.value`, `satisfaction.value`) : compteurs et anneau suivent. Textes et chiffres donnés par la marque : **à valider** avant la mise en ligne.
- Fichiers : `src/components/shop/TrustStats.tsx` et `useInViewProgress.ts` (nouveaux), `src/lib/shop/count-up.ts` (calculs purs, nouveau), `LandingSections.tsx` (`Why`), `landing.ts`, `stage.css`. Tests : `count-up.test.ts`, `trust-and-smash-layout.test.tsx`.

## 34. Mini-jeu : le plateau occupe tout le bloc, tout le reste est posé dedans

- Plateau ouvert : **plus de cadre en pointillés ni de marge**, le jeu remplit tout le bloc (téléphone : hauteur 9 / 16, ordinateur : large et plus haut qu'avant).
- **Dans le jeu** (par-dessus le plateau) : le titre « Une petite pause beauté ? », Temps, Durée, Score et les trois boutons (pause, recommencer, son). Le bloc laisse passer les doigts : on peut trancher sous le titre ; seuls les boutons captent le toucher.
- **Titre** : même taille (`--text-title`) et même police (Modak, `--font-logo`) que les titres de section, **en marron**. Même typographie avant « Jouer » (en beige sur le fond sombre du bloc) : pas de saut de taille à l'ouverture.
- **Couleurs** : marron sur le plateau clair et le Crystal Mode ; **beige sur Galaxy et Legendary** (fonds sombres), pour que titre et chiffres restent lisibles (`--smash-ink` sur `.smash-stage`).
- **Bouton « i »** (bas à gauche) : ouvre les règles (le texte d'aide du jeu, inchangé). Le panneau **met la partie en pause** le temps de lire, et la reprend à la fermeture (seulement si c'est lui qui l'avait mise en pause) ; Échap le ferme. Le texte reste dans le HTML : le plateau le garde comme description pour les lecteurs d'écran.
- Pastilles « Niveau » et « Série » déplacées en bas à droite (le haut est pris). En fin de partie, titre, chiffres et « i » s'effacent : l'écran de résultat prend toute la place.
- Fichiers : `SmashGame.tsx`, `SmashIcons.tsx` (`InfoIcon`), `smash.css`, `landing.ts` (`infoLabel`, `infoClose`, à valider).

## 35. Témoignages sur ordinateur : titre et description comme les autres sections

- Cause : dans le mur épinglé, le titre et la description sont dans un conteneur plus bas (`.tpin-stage > .container`), donc les règles des titres de section (`.section > .container > h2`) ne s'y appliquaient pas : police Poppins au lieu de Modak, alignement à gauche, et une taille propre (`clamp(2rem, 4.2vw, 3.5rem)`).
- Correction : plus aucune taille propre (`testimonials.css`) : le titre prend `--text-title` et la description `--text-content`, comme partout ; la police Modak s'applique aussi à ce titre (`titles.css`) ; centrage, largeur de lecture et équilibre des lignes reposés. Mesuré dans Chromium à 1 440 px : titre 76 px Modak centré, description 40 px, identiques à la section guide.
- À savoir : le titre étant plus grand, la fenêtre du mur est plus petite sur un écran peu haut (mesuré : ≈ 456 px de haut à 1 440 × 900, ≈ 276 px à 1 280 × 720) ; les cartes défilent dedans, rien n'est coupé de façon définitive.

**Vérifié** : syntaxe/types des fichiers touchés (`tsc` : aucune erreur dans ces fichiers) ; suite de tests complète : mêmes 76 échecs qu'avant ma mise à jour (environnement sans client Prisma ni base), **aucun nouvel échec**, 19 tests de plus qui passent ; rendu Chromium des vrais composants (`Why`, `Testimonials`, `SmashGame`) à 360 px (téléphone) et 1 440 px : chiffres clés (début et fin d'animation), jeu ouvert, partie jouée (pots, série, niveau), panneau « i » avec pause automatique puis reprise, décor sombre, fin de partie, mur de témoignages ; aucune erreur JavaScript.
**Non vérifié** : `next build` et `npm run typecheck` complets (client Prisma non générable ici : pas de réseau vers les binaires Prisma) ; rendu avec la vraie police Modak du site (remplacée ici par le même fichier de police) ; essai sur un vrai téléphone.

## 36. Livraison à Abidjan : « à partir de 1 000 FCFA », selon la commune

- **Correction** : le 1 000 FCFA d'Abidjan était annoncé comme un tarif **fixe** (« quelle que soit votre commune »). C'est un **minimum** : le prix dépend de la commune, l'équipe confirme le montant définitif après avoir vérifié la commande. Intérieur du pays (2 500 FCFA) et international (6 000 FCFA) ne changent pas : tarifs fixes.
- **À savoir** : `DELIVERY_FEES_FROM`, cité plus haut dans ce rapport, n'existait pas dans le code ; la source unique reste `src/content/livraison.ts`, où j'ai ajouté `DELIVERY_FEE_IS_MINIMUM`, `deliveryFeeDisplay` et `deliveryFeeText`. Le montant calculé par le serveur reste 1 000 FCFA à Abidjan (le minimum) : le total du formulaire est donc un minimum, pas un prix définitif.
- **Textes corrigés** : choix de la zone dans le formulaire, ligne des frais du panier, accordéon « Infos livraison », page Aide, FAQ, CGV (§4), `/llms.txt`, récapitulatif du formulaire et de la confirmation, message WhatsApp, reçu (ticket, PDF, e-mails), fiche commande et gestion des zones côté admin.
- Tests mis à jour : `aide-page`, `legal-pages`, `llms-txt`, `order-message`, `checkout-render`. Aucun nouvel échec par rapport au zip d'origine (54 échecs déjà présents, liés à l'environnement : `infoConfirmed`, client Prisma).
