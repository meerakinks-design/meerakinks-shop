# Mini-jeu « Cosmetic Smash » : mode « durer » (28 novembre 2026)

Le jeu du footer n'est plus une partie de 30 s : **le but est de durer**.

## Les règles
- On part avec **4 s** au chronomètre. Il se vide en temps réel.
- Chaque **pot tranché** (neuf contenants : pot de crème, flacon élixir, flacon de brume, tube, spray, flacon à pompe, pot de Velvet, pot de Fluffy Kinks 120 g, flacon de SLIK) rend **+2 s** et ses points (10 / 20 / 30 selon la taille).
- Le **bocal piège** retire **−4 s**, ne rapporte aucun point, et **termine la partie** s'il reste 4 s ou moins. Il est rempli de **punaises, de poux et de cafards**, fermé par un couvercle noir, avec une étiquette rouge « interdit » ; il porte une **lueur rouge qui pulse** pour le repérer d'un coup d'œil.
- La partie s'arrête quand le chronomètre est à zéro. **Le résultat est la durée tenue** (« Vous avez tenu 1 min 12 s »), avec le score et la meilleure durée **de la visite**. Depuis le 3 décembre 2026, un joueur qui a choisi un pseudo voit sa partie enregistrée au **classement** (durée, puis score, puis date) : voir `docs/JEU-CLASSEMENT.md`. Sans pseudo, rien n'est enregistré.
- **Plafond du chronomètre : 12 s** 🟡 (ajouté par le code : sans lui, les premières minutes, lentes, permettraient d'épargner assez de temps pour ne plus jamais être inquiété).

## Séries et « COMBO ! » (1er décembre 2026) 🟡
- La **série** compte les pots tranchés d'affilée. Elle retombe à zéro si on tranche le **bocal piège** ou si un **pot retombe sans être tranché** (un piège qui s'en va tout seul ne la casse pas : on a bien fait de l'éviter). La plus longue série de la partie s'affiche à l'écran de fin (« Série max »).
- **5 pots d'affilée** : **explosion de particules** à l'endroit de la coupe (une soixantaine d'étincelles dorées, blanches et de la couleur du pot, un halo, une onde, « SÉRIE ×5 », un petit arpège).
- **8 pots d'affilée**, puis **tous les 4** (12, 16, 20…) : annonce **« COMBO ! »** au centre du plateau (avec la série dessous), gerbe dorée, trois ondes, coup sourd et accords.
- Tout cela est du **décor et du son** : le score et le chronomètre ne changent pas (+2 s, mêmes points). Les paliers sont espacés d'au moins 3 pots : jamais de rafale d'éclats.
- Une pastille « Série ×N » apparaît en haut à droite du plateau à partir de 3 pots (jaune à 5, dorée à 8). Les lecteurs d'écran entendent « Série de 5 » et « COMBO ! Série de 8 », jamais à chaque pot.
- Réglages : `STREAK` (`engine.ts`). Pourquoi la série est dans le moteur : deux pots seulement sont atteignables en même temps passé le niveau 3, donc 5 ou 8 pots ne se font jamais « en un seul balayage » ; ce sont forcément des pots enchaînés.

## Variété des lancers (1er décembre 2026) 🟡
Un même modèle de pot ne revient pas avant que **deux autres** soient passés, et la **même couleur** n'est jamais lancée deux fois de suite (`VARIETY` dans `engine.ts`). Le moteur empêchait déjà de couper deux fois le même pot (un pot ne rapporte qu'une fois).

## Décors (1er décembre 2026) 🟡
Le fond du plateau change avec le niveau (`ENVIRONMENTS` dans `engine.ts`), avec un fondu de 1,4 s ; le nom du mode remplace l'annonce « Niveau N » (le niveau reste dessous) et une petite phrase de trois notes sonne.
| Niveau | Quand | Décor |
|---|---|---|
| 1 à 5 | 0 à 50 s | classique (fond beige de la page) |
| 6 | ≈ 50 s | **Crystal Mode** : verre taillé bleuté, facettes en triangles, éclat qui glisse, points qui scintillent |
| 10 | ≈ 1 min 30 | **Galaxy Mode** : espace violet, étoiles qui défilent, nébuleuses qui respirent |
| 15 | ≈ 2 min 20 | **Legendary Smash** : or et braise, cadre doré, braises qui montent, aura qui respire |
- 100 % CSS (`src/styles/smash.css`, calques `.smash-env`) : aucun coût pour le jeu. Mouvements lents, rien ne clignote ; sans animations demandées le jeu ne se lance de toute façon pas.
- **Lisibilité du piège** : sur les trois décors la lueur rouge du piège est plus vive et cerclée d'un liseré clair (`drawTrapGlow`, `render.ts`) ; sans cela il se fondrait dans le fond sombre.
- **Qualité adaptative** : si l'écran affiche moins de ~38 images par seconde, le jeu diminue seul le nombre de particules (jusqu'à environ 30 % de moins), puis les remet quand tout est fluide. Plafond dur de 240 étincelles.

## La montée de la vitesse
- Au départ, les pots montent **lentement** (vitesse 0,55). La vitesse monte avec la durée de la partie jusqu'à 3,4 (atteinte vers 2 min). Elle accélère la montée *et* la chute : les pots restent de moins en moins longtemps à l'écran.
- **Niveau** affiché : +1 toutes les 10 s (pastille en haut à gauche du plateau, annonce « Niveau 3 » et deux notes).
- Le **rythme des lancers** ne suit pas la vitesse : 1,3 s entre deux pots au départ, 0,65 s après 90 s. (S'il la suivait, plus on irait vite, plus il y aurait de pots à gagner, et un bon joueur ne perdrait jamais.)
- **Le piège** : jamais avant 8 s ; au plus tard à 14 s (on apprend à le reconnaître à vitesse lente) ; ensuite 12 % des lancers, jusqu'à 30 % ; deux au plus à l'écran ; toujours grand ou moyen.
- **Clavier** (Espace ou Entrée) : tranche le pot le plus bas, **jamais le piège**. Personne n'est puni de ne pas le voir.

## L'éclatement du piège
Le bocal éclate en verre fumé et en **liquide trouble** (pas de crème). Une **nuée de 25 à 40 bêtes** jaillit : elles culbutent en l'air (pattes agitées), retombent sur la table (le bas du plateau) et **détalent** — par courses et pauses, en marchant en tripode, loin du point d'impact — puis s'effacent. Aussi : onde rouge, **voile rouge** sur les bords, secousse forte, « −4 s » en rouge, et un son faux (deux notes graves qui retombent, un « bwomp », le bourdonnement et les pattes qui crépitent). Les bêtes sont dessinées en code (`src/lib/smash/bugs.ts`) : aucune image à charger.

## Les trois contenants ajoutés (1er décembre 2026)
Tube souple, spray et flacon à pompe : `tube`, `spray`, `pump` (+ `-cut`) dans `public/assets/smash/`, **fournis par vous** (générateur 3D). Les trois premiers produits portent leur étiquette en texture ; **tube et spray sont en couleurs unies** (pas de texture), la pompe a une texture JPEG. Les moitiés de ces trois modèles se chevauchent d'une « couture » que le chargeur remet en place (`seam`, `gl3d.ts`). Le jeu les teinte légèrement selon la catégorie (`TINT_CONFIG`). Dessins 2D de secours dans `pots.ts`. **+730 Ko** (la pompe en pèse 420) : chargés au premier « Jouer » seulement.

## Les modèles 3D du piège
`public/assets/smash/trap.glb` (bocal entier) et `trap-cut.glb` (coupé : deux moitiés dont la face de coupe montre l'intérieur grouillant, + le disque de l'intérieur). **Générés par `python3 tools/make-trap-glb.py`** (Pillow) : on peut les refaire, changer le nombre de bêtes ou l'étiquette, sans outil 3D. ~170 Ko en tout. Si un des deux fichiers manque, **le piège garde son dessin 2D** (et les autres pots gardent leur 3D) : chaque contenant se charge seul.

## Régler le jeu
Toutes les valeurs sont dans `SMASH` (`src/lib/smash/engine.ts`, marquées 🟡). `npx tsx tools/simulate-smash.ts` fait jouer des robots de quatre niveaux sur le vrai moteur et donne la durée tenue (cibles actuelles : débutant ≈ 45 s, moyen ≈ 80 s, bon ≈ 2 min, expert ≈ 2 min 30). **Ce sont des ordres de grandeur** : le vrai réglage se fait en jouant sur téléphone.

## Contrôles faits ici
Tests : moteur (règles, piège, plafond, vitesse, niveaux, clavier), effets (bêtes, voile, popups), dessin des bêtes et du bocal, fichiers `.glb`, textes contre réglages (`tests/unit/smash-*.test.ts*`). Dans Chromium avec le **vrai composant et les vrais modèles** (`node e2e/smash-play.mjs`) : 4 s au départ, niveaux, piège tranché (−4 s), écran de fin ; planches : `e2e/bugs-sheet.mjs`, `e2e/trap-sheet.mjs` (2D), `e2e/trap-3d-sheet.mjs` (3D). Navigateur : celui de Playwright, ou `CHROMIUM_PATH=/chemin/chromium`.
**Non vérifié ici** : le jeu sur un vrai téléphone (toucher, fluidité à vitesse élevée, son), et `e2e/game-check.mjs` en entier (il demande tout le site ; son début et sa fin sont adaptés, ses étapes 2 à 6 datent de la partie de 30 s).
