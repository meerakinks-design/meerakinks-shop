# Coffret Meëra Kinks piloté par le scroll

## Ce qui est en place (code)
- `src/components/shop/ScrollUnboxing.tsx` : section épinglée par `position: sticky` (SANS GSAP ni ScrollTrigger : rien à enregistrer, rien qui casse avec Lenis), progression du scroll → image dessinée sur un canvas, cartes des 3 soins qui apparaissent aux seuils `from` de `src/content/unboxing.ts`. Insérée dans `page.tsx` juste après la section guide (`<Why />`).
- IMPORTANT : aucun ancêtre de la section ne doit avoir d'`overflow` autre que `visible`, sinon l'épinglage disparaît (test dans `tests/unit/unboxing.test.tsx`).
- Historique : le 6 déc. 2026, la section « ne s'affichait pas » parce que `ScrollUnboxing.tsx` et `unboxing.css` manquaient dans l'archive et n'étaient branchés ni dans `page.tsx` ni dans le layout. Ils sont maintenant présents, branchés, et couverts par `tests/unit/unboxing.test.tsx`.
- `src/styles/unboxing.css` (importé dans `(boutique)/layout.tsx`). « Moins d'animations » : pas d'épinglage, coffret ouvert.
- Sans images dans `public/scroll/{portrait,landscape}`, un décor CSS de secours (couvercle + 2 soins du loader) suit la même progression.

## État (6 déc. 2026)
Les deux vidéos (9:16 et 16:9, 360p / 10 s) sont déjà extraites dans `public/scroll/{portrait,landscape}/` (120 images chacune, 2,4 Mo) ; les cartes MOUSSE KINKY, BRUME et VELVET correspondent à ce que montre la vidéo. Pour plus de netteté sur ordinateur, refaire la 16:9 en 720p ou plus, puis relancer le script ci-dessous.

## Brancher la vidéo finale
1. Générer les deux vidéos (prompts ci-dessous), les nommer `meera-kinks-scroll.mp4` (9:16) et `meera-kinks-scroll-16x9.mp4`.
2. `scripts/extract-scroll-frames.sh meera-kinks-scroll.mp4 meera-kinks-scroll-16x9.mp4 12` (ffmpeg requis) → `public/scroll/{portrait,landscape}/` + `manifest.json`.
3. Réglages : `scrollScreens` (longueur du scroll) et `from` (moment où chaque carte apparaît) dans `src/content/unboxing.ts`.
Le mp4 reste utilisable ailleurs ; la landing ne charge que les images WebP de l’orientation de l’écran.

## Charger les images depuis Cloudinary
Les images de la séquence utilisent `cld()` : elles viennent de Cloudinary lorsque `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` est défini, et restent servies depuis `public/` sinon. Pour envoyer seulement les deux séries, chacune dans son dossier Cloudinary (`portrait` et `landscape`), lancer `npm run media:sync -- --include scroll/portrait --include scroll/landscape`. Définir ensuite `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` avec le même nom de cloud que `CLOUDINARY_CLOUD_NAME` (dans `.env.local` et dans l’environnement de déploiement). Les identifiants Cloudinary suivent le chemin sous `public/`, par exemple `meera/public/scroll/portrait/0001`.

## Prompts (image-vers-vidéo : Veo, Kling, Runway, Sora…)
Références à joindre : image de la vidéo de référence (cadrage/mains), photos des 3 produits (Mousse Kinky, Slik, Fluffy Kinks) pour conserver emballages, logos et proportions.
Remarque : la couleur orange du site est `#F47C26` (tokens.css) ; le brief demandait `#F48128`.

**9:16**
> Top-down cinematic unboxing, same camera angle, composition, hand movements and slow-motion pacing as the reference video. A warm beige gift box (#F8EEDC) with subtle orange (#F48128) branding and rounded details; hands lift the lid slowly. Inside: soft champagne-beige tissue paper with delicate peach accents. MOUSSE KINKY (250ml), SLIK (250ml) and FLUFFY KINKS (120g) rise gently in a floating composition, exact packaging, caps, labels and logos from the reference images. Warm natural studio light, soft realistic shadows, shallow depth of field, a few golden highlights. Palette: beige, brown, orange, terracotta, peach. Vertical 9:16.
> Negative: burgundy, red packaging, other products, invented labels, distorted logos, extra text, watermark.

**16:9** (1920x1080) : même prompt, avec « Horizontal 16:9, recompose the box and products for a balanced widescreen frame without cropping the main subjects ».
