# Mini-jeu « Cosmetic Smash » : mode « durer » (28 novembre 2026)

Le jeu du footer n'est plus une partie de 30 s : **le but est de durer**.

## Les règles
- On part avec **4 s** au chronomètre. Il se vide en temps réel.
- Chaque **pot tranché** (les trois produits : pot de crème, flacon élixir, flacon de brume) rend **+2 s** et ses points (10 / 20 / 30 selon la taille).
- Le **bocal piège** retire **−4 s**, ne rapporte aucun point, et **termine la partie** s'il reste 4 s ou moins. Il est rempli de **punaises, de poux et de cafards**, fermé par un couvercle noir, avec une étiquette rouge « interdit » ; il porte une **lueur rouge qui pulse** pour le repérer d'un coup d'œil.
- La partie s'arrête quand le chronomètre est à zéro. **Le résultat est la durée tenue** (« Vous avez tenu 1 min 12 s »), avec le score et la meilleure durée **de la visite** (gardée en mémoire de la page seulement : rien n'est enregistré).
- **Plafond du chronomètre : 12 s** 🟡 (ajouté par le code : sans lui, les premières minutes, lentes, permettraient d'épargner assez de temps pour ne plus jamais être inquiété).

## La montée de la vitesse
- Au départ, les pots montent **lentement** (vitesse 0,55). La vitesse monte avec la durée de la partie jusqu'à 3,4 (atteinte vers 2 min). Elle accélère la montée *et* la chute : les pots restent de moins en moins longtemps à l'écran.
- **Niveau** affiché : +1 toutes les 10 s (pastille en haut à gauche du plateau, annonce « Niveau 3 » et deux notes).
- Le **rythme des lancers** ne suit pas la vitesse : 1,3 s entre deux pots au départ, 0,65 s après 90 s. (S'il la suivait, plus on irait vite, plus il y aurait de pots à gagner, et un bon joueur ne perdrait jamais.)
- **Le piège** : jamais avant 8 s ; au plus tard à 14 s (on apprend à le reconnaître à vitesse lente) ; ensuite 12 % des lancers, jusqu'à 30 % ; deux au plus à l'écran ; toujours grand ou moyen.
- **Clavier** (Espace ou Entrée) : tranche le pot le plus bas, **jamais le piège**. Personne n'est puni de ne pas le voir.

## L'éclatement du piège
Le bocal éclate en verre fumé et en **liquide trouble** (pas de crème). Une **nuée de 25 à 40 bêtes** jaillit : elles culbutent en l'air (pattes agitées), retombent sur la table (le bas du plateau) et **détalent** — par courses et pauses, en marchant en tripode, loin du point d'impact — puis s'effacent. Aussi : onde rouge, **voile rouge** sur les bords, secousse forte, « −4 s » en rouge, et un son faux (deux notes graves qui retombent, un « bwomp », le bourdonnement et les pattes qui crépitent). Les bêtes sont dessinées en code (`src/lib/smash/bugs.ts`) : aucune image à charger.

## Les modèles 3D du piège
`public/assets/smash/trap.glb` (bocal entier) et `trap-cut.glb` (coupé : deux moitiés dont la face de coupe montre l'intérieur grouillant, + le disque de l'intérieur). **Générés par `python3 tools/make-trap-glb.py`** (Pillow) : on peut les refaire, changer le nombre de bêtes ou l'étiquette, sans outil 3D. ~170 Ko en tout. Si un des deux fichiers manque, **le piège garde son dessin 2D** (et les autres pots gardent leur 3D) : chaque contenant se charge seul.

## Régler le jeu
Toutes les valeurs sont dans `SMASH` (`src/lib/smash/engine.ts`, marquées 🟡). `npx tsx tools/simulate-smash.ts` fait jouer des robots de quatre niveaux sur le vrai moteur et donne la durée tenue (cibles actuelles : débutant ≈ 45 s, moyen ≈ 80 s, bon ≈ 2 min, expert ≈ 2 min 30). **Ce sont des ordres de grandeur** : le vrai réglage se fait en jouant sur téléphone.

## Contrôles faits ici
Tests : moteur (règles, piège, plafond, vitesse, niveaux, clavier), effets (bêtes, voile, popups), dessin des bêtes et du bocal, fichiers `.glb`, textes contre réglages (`tests/unit/smash-*.test.ts*`). Dans Chromium avec le **vrai composant et les vrais modèles** (`node e2e/smash-play.mjs`) : 4 s au départ, niveaux, piège tranché (−4 s), écran de fin ; planches : `e2e/bugs-sheet.mjs`, `e2e/trap-sheet.mjs` (2D), `e2e/trap-3d-sheet.mjs` (3D). Navigateur : celui de Playwright, ou `CHROMIUM_PATH=/chemin/chromium`.
**Non vérifié ici** : le jeu sur un vrai téléphone (toucher, fluidité à vitesse élevée, son), et `e2e/game-check.mjs` en entier (il demande tout le site ; son début et sa fin sont adaptés, ses étapes 2 à 6 datent de la partie de 30 s).
