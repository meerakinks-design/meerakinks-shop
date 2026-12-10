# Coffret Meëra Kinks piloté par le scroll

## Ce qui est en place (code)
- `src/components/shop/ScrollUnboxing.tsx` : section épinglée par `position: sticky` (SANS GSAP ni ScrollTrigger : rien à enregistrer, rien qui casse avec Lenis), progression du scroll → image dessinée sur un canvas, puis, une fois le coffret ouvert, les noms et les flèches de la marque qui apparaissent PAR-DESSUS les produits aux seuils `from` de `src/content/unboxing.ts`.
- Place sur la landing (7 déc. 2026) : `<Hero />` → `<Marquee />` → `<ScrollUnboxing />` → `<Trust />` (chiffres clés) → `<Why />` (guide) → boutique. Test : `tests/unit/unboxing.test.tsx`.
- IMPORTANT : aucun ancêtre de la section ne doit avoir d'`overflow` autre que `visible`, sinon l'épinglage disparaît (test dans `tests/unit/unboxing.test.tsx`).
- `src/styles/unboxing.css` (importé dans `(boutique)/layout.tsx`). « Moins d'animations » : pas d'épinglage, coffret ouvert, noms et flèches visibles.
- **Chargement : aucun dessin de remplacement.** Tant que la première image n'est pas là, la scène reste transparente (l'espace est vide, le titre seul est visible) ; elle apparaît en fondu avec la première image. Si cette image ne vient jamais (fichier absent, Cloudinary injoignable), la section entière est masquée plutôt que d'afficher un grand vide. Les anciennes cartes génériques et le décor de secours en CSS ont été supprimés.

- **PLEIN ÉCRAN (9 déc. 2026, ordinateur ET téléphone).** La scène épinglée fait la taille de l'écran (`100svh` x toute la largeur) et la vidéo la remplit en « cover » : plus de cadre arrondi, de bordure, d'ombre ni de largeur plafonnée à 1 240 px. Quand le format de l'écran diffère de celui de la vidéo (16/9 sur ordinateur, 9/16 en portrait), l'image déborde et est **rognée** de façon centrée (ex. : écran 21/9 → haut et bas rognés ; téléphone 9/19,5 → côtés rognés).
  - Les étiquettes sont posées sur la « planche » `.unboxing-art` (= l'image entière telle que le canvas la dessine), en % de cette planche : elles **restent sur leur produit** quel que soit l'écran.
  - `fitLabels` (dans `ScrollUnboxing.tsx`, au chargement et à chaque redimensionnement, pas à chaque image) : réduit les étiquettes de la part rognée (`--k`, jamais agrandies) et décale celles que le rognage pousserait hors de l'écran (`--dx` / `--dy`) pour les garder lisibles : 12 px des bords, sous l'en-tête (4,75 rem en haut). Le nom et sa flèche bougent ensemble.
  - Le canvas est plafonné à 1 920 px sur son grand côté (`MAX_CANVAS_SIDE`) : les images de la vidéo sont plus petites, dessiner plus grand ne sert à rien et coûte de la mémoire sur les écrans 4K.
  - L'indication « Faites défiler… » est en bas de l'écran. « Moins d'animations » : pas d'épinglage, un écran de haut, coffret ouvert.
  - **Netteté** : les images actuelles font 640 x 360 (16/9) et 360 x 640 (9/16) ; en plein écran elles sont agrandies de 2 à 3 fois sur un ordinateur et un téléphone récent, donc un peu douces. Pour un rendu net : refaire la vidéo en 1280 x 720 (16/9) et 720 x 1280 (9/16) au moins, puis `scripts/extract-scroll-frames.sh` et `media:sync` (voir plus bas). Le code n'a rien à changer.

## Les étiquettes (noms néon + flèches de la marque)
- Fichiers : `public/scroll/etiquettes/<soin>-nom.webp` et `<soin>-fleche.webp` (`mousse`, `velvet`, `brume`). Ce sont les dessins de la marque, détourés (fond transparent), le nom et la flèche séparés pour pouvoir orienter chaque flèche vers son produit. Ils passent par `cld()`, comme les images de la séquence.
- Réglage dans `src/content/unboxing.ts`, soin par soin et format par format (`landscape` pour l'ordinateur, `portrait` pour le téléphone) : `x` et `y` = centre de la pièce en % de l'image (la planche), `w` = largeur en % de l'image, `r` = rotation en degrés, `flipX` / `flipY` = miroir. Le nom apparaît à `from`, la flèche juste après. Le test vérifie que chaque pièce reste dans le cadre et que les noms ne se chevauchent pas.
- Le nom est un lien vers la fiche du produit (nom accessible « MOUSSE KINKY, 250 ml ») ; la flèche est décorative et ne bloque aucun clic.
- Si la vidéo change (autre cadrage), il suffit de recaler `x`, `y`, `w`, `r` ; les fichiers ne changent pas. Les largeurs et hauteurs d'origine sont dans `nameSize` / `arrowSize` (le test les compare aux fichiers).

## État (7 déc. 2026)
Séquence refaite à partir des deux nouvelles vidéos (16:9 en 640 x 360 et 9:16 en 360 x 640, 10 s, 24 i/s à l'origine) : 120 images WebP chacune, soit 12 images par seconde. Pour plus de netteté sur grand écran, refaire la 16:9 en 720p ou plus et relancer le script ci-dessous.

## Brancher une nouvelle vidéo
1. Nommer les deux vidéos `meera-kinks-scroll.mp4` (9:16) et `meera-kinks-scroll-16x9.mp4`.
2. `scripts/extract-scroll-frames.sh meera-kinks-scroll.mp4 meera-kinks-scroll-16x9.mp4 12` (ffmpeg requis) → `public/scroll/{portrait,landscape}/` + `manifest.json`.
3. Réglages : `scrollScreens` (longueur du scroll) et `from` (moment où chaque nom apparaît) dans `src/content/unboxing.ts` ; recaler les étiquettes si le cadrage a changé.
Le mp4 reste utilisable ailleurs ; la landing ne charge que les images WebP de l’orientation de l’écran.

## Charger les images depuis Cloudinary
Les images de la séquence ET les étiquettes utilisent `cld()` : elles viennent de Cloudinary lorsque `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` est défini, et restent servies depuis `public/` sinon. Pour envoyer tout le coffret (chaque série dans son dossier Cloudinary), lancer `npm run media:sync -- --include scroll/portrait --include scroll/landscape --include scroll/etiquettes`. Les identifiants Cloudinary suivent le chemin sous `public/`, par exemple `meera/public/scroll/portrait/0001` et `meera/public/scroll/etiquettes/mousse-nom`. Le `manifest.json` reste local (il est lu depuis `/scroll/manifest.json`) : ne pas l'envoyer.
- **Nouvelles images, mêmes noms** : le script écrase les anciennes et invalide le cache du CDN. Les navigateurs qui avaient déjà chargé les anciennes images peuvent les garder en mémoire : faire un rechargement forcé (Ctrl+Maj+R, ou vider le cache sur téléphone) pour voir la nouvelle séquence.
- Sans l'envoi des étiquettes, les noms et flèches n'apparaissent pas (404 sur Cloudinary) alors que la vidéo s'affiche : penser à `--include scroll/etiquettes`.
- Une fois envoyées, les images peuvent être retirées de `public/scroll/portrait` et `landscape` pour alléger le projet (le test du manifest ne vérifie alors que le manifest).

## Prompts (image-vers-vidéo : Veo, Kling, Runway, Sora…)
Références à joindre : image de la vidéo de référence (cadrage/mains), photos des 3 produits (Mousse Kinky, Slik, Fluffy Kinks) pour conserver emballages, logos et proportions.
Remarque : la couleur orange du site est `#F47C26` (tokens.css) ; le brief demandait `#F48128`.

**9:16**
> Top-down cinematic unboxing, same camera angle, composition, hand movements and slow-motion pacing as the reference video. A warm beige gift box (#F8EEDC) with subtle orange (#F48128) branding and rounded details; hands lift the lid slowly. Inside: soft champagne-beige tissue paper with delicate peach accents. MOUSSE KINKY (250ml), SLIK (250ml) and FLUFFY KINKS (120g) rise gently in a floating composition, exact packaging, caps, labels and logos from the reference images. Warm natural studio light, soft realistic shadows, shallow depth of field, a few golden highlights. Palette: beige, brown, orange, terracotta, peach. Vertical 9:16.
> Negative: burgundy, red packaging, other products, invented labels, distorted logos, extra text, watermark.

**16:9** (1920x1080) : même prompt, avec « Horizontal 16:9, recompose the box and products for a balanced widescreen frame without cropping the main subjects ».
