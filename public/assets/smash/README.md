# Pots 3D de Cosmetic Smash

Dix-huit fichiers `.glb` pour les **neuf contenants** (six produits de la boutique + tube, spray et flacon à pompe) : pour chacun, la forme **entière** (`<nom>.glb`) et la forme **découpée** (`<nom>-cut.glb` : deux moitiés coupées au plan x = 0, plus le disque de crème `<nom>_cream_core`). Le bocal piège a le sien (`trap`, voir `docs/JEU-ENDURANCE.md`).

| Fichier | Produit | Contenant dans le jeu | Fichier d'origine (fiche produit) |
|---|---|---|---|
| `jar` | Fluffy Kinks | pot de crème | `public/models/fluffy-kinks-jar.glb` |
| `dropper` | Elixir Wunter | flacon compte-gouttes | `public/models/elixir-winter-50ml.glb` |
| `bottle` | Brume | flacon spray | `public/models/brume-spray-200ml.glb` |
| `tube` | (générique) | tube souple, bouchon métal | fourni le 1er déc. 2026 (modèle généré, couleurs unies) |
| `spray` | (générique) | spray à tête ivoire | fourni le 1er déc. 2026 (modèle généré, couleurs unies) |
| `pump` | (générique) | flacon à pompe | fourni le 1er déc. 2026 (modèle généré, 1 texture JPEG) |
| `velvet` | Velvet (250 ml) | pot de crème, étiquette marron | `meera_kinks_velvet_250ml_optimise` (fourni le 3 déc. 2026) |
| `fluffy` | Fluffy Kinks (120 g) | pot de crème, étiquette marron | `fluffy_kinks_jar_120g` (fourni le 3 déc. 2026) |
| `slik` | SLIK (250 ml) | flacon à bouchon rabattable, étiquette orange | `449248_bouteille_3d_optimisee_sous_5mo` (fourni le 3 déc. 2026) |

`jar` et `fluffy` sont deux modèles du même produit (Fluffy Kinks) : l'ancien pot, et le nouveau pot de 120 g. Pour n'en garder qu'un seul dans le jeu, retirer l'autre de `POT_KINDS` (`engine.ts`) : ses fichiers peuvent rester ou partir, rien ne les charge plus.

Poids : ~780 Ko pour les trois premiers produits (les modèles d'origine pèsent ~10 Mo), +730 Ko pour tube, spray et pompe (la pompe, 420 Ko, est la première à alléger si besoin ; les modèles ne sont chargés qu'au premier « Jouer »), +680 Ko pour Velvet (215 Ko), Fluffy Kinks 120 g (185 Ko) et SLIK (277 Ko), partis de modèles de 2,5 à 11 Mo chacun. Chaque pot : 1 400 à 3 800 triangles et une seule texture de couleur de 512 px (1 024 × 512 pour les pots ronds : `jar`, `velvet` et `fluffy`).

## Comment ils sont produits

Les fichiers de la fiche produit (`public/models/*.glb`) ne sont **jamais** modifiés. `tools/optimize-product-glb.py` (Python, numpy, scipy, Pillow ; pas de réseau) prépare les versions « jeu » :

```
python3 tools/optimize-product-glb.py --turn -90 --round public/models/fluffy-kinks-jar.glb jar public/assets/smash
python3 tools/optimize-product-glb.py --turn -90 --triangles 3800 public/models/elixir-winter-50ml.glb dropper public/assets/smash
python3 tools/optimize-product-glb.py --turn -90 --triangles 3800 public/models/brume-spray-200ml.glb bottle public/assets/smash
python3 tools/optimize-product-glb.py --turn -90 --round meera_kinks_velvet_250ml_optimise velvet public/assets/smash
python3 tools/optimize-product-glb.py --turn -90 --round fluffy_kinks_jar_120g fluffy public/assets/smash
python3 tools/optimize-product-glb.py --turn -90 --triangles 3800 449248_bouteille_3d_optimisee_sous_5mo slik public/assets/smash
```

Pour Velvet, l'outil lit `meera_kinks_velvet_250ml_optimise` (compression meshopt de glTF-Transform) et non `…_detaille` : ce dernier, compressé par gltfpack, utilise le filtre meshopt `EXPONENTIAL`, que `tools/meshopt_decode.py` ne décode pas encore. Les deux fichiers contiennent le même maillage.

- le GLB d'origine est relu tel quel (le pot de crème est compressé en meshopt : décodeur dans `tools/meshopt_decode.py`) ;
- **flacons** : maillage allégé par regroupement de sommets sur une grille (sommets placés par quadriques, arêtes vives conservées), coordonnées de texture d'origine conservées ; les sommets dont les UV sont éloignées (couture de l'étiquette) ne sont jamais fusionnés ;
- **pot de crème** (`--round`) : 430 000 triangles et un atlas de 263 îlots. Le pot est un solide de révolution : son profil est relevé puis tourné autour de l'axe, et la texture est **cuite** à nouveau (flanc déplié en bande + disque du dessus + disque du dessous) en prenant, pour chaque texel, la couleur du point le plus proche du modèle d'origine : étiquette et liseré doré restent nets ;
- textures « métal/rugosité » et « normales » abandonnées (2048 px, ~2 Mo chacune) : leurs moyennes donnent un facteur de rugosité/métal par matériau ;
- sommets quantifiés (`KHR_mesh_quantization` : positions 16 bits portées par l'échelle du nœud, normales 8 bits, UV 16 bits) : 16 octets par sommet au lieu de 32 ; `src/lib/smash/glb.ts` les relit tels quels ;
- `--turn -90` amène l'étiquette face au joueur (le jeu regarde vers +z) ;
- disque de crème : ellipsoïde logé dans le corps du contenant.

## Comment le jeu les utilise

`src/lib/smash/glb.ts` lit le fichier, `gl3d.ts` le dessine en WebGL (sans bibliothèque ; `TINT_CONFIG` teinte légèrement la texture selon la catégorie), `pose.ts` règle l'animation de coupe. Les fichiers sont servis par le site lui-même (`connect-src 'self'`) ; si l'un manque ou si WebGL est indisponible, le jeu garde ses contenants dessinés en 2D (`pots.ts`).

Pour ajouter un produit : générer le couple `<nom>.glb` / `<nom>-cut.glb` avec l'outil, ajouter le nom dans `POT_KINDS` (`engine.ts`), `POT_MODEL_FILES` et `TINT_CONFIG` (`gl3d.ts`), `POT_MATERIAL` et un dessin 2D de secours (`pots.ts`).

Sens des faces et face de coupe : les moitiés des fichiers `*-cut.glb` sont des coques creuses (aucune face de coupe), et les pots ronds produits avec `--round` sortent de l'outil avec leurs faces tournées vers l'intérieur (volume signé négatif). Le chargeur (`gl3d.ts`) s'en charge à l'exécution, sans toucher aux fichiers : il remet à l'endroit tout groupe retourné (`signedVolume`, `reverseWinding`), et le shader peint ce qu'on voit de l'intérieur d'une moitié en crème plate (la face de coupe, teinte du disque de crème). Un nouveau modèle n'a donc rien à prévoir, à une condition : l'entier et ses moitiés doivent avoir le même sens (le test `smash-3d` le vérifie).

Origine et licence des modèles : à documenter par l'équipe (les six modèles des produits et les trois contenants génériques viennent de générateurs 3D, Tripo pour Velvet, Fluffy Kinks 120 g et SLIK d'après le nom de leurs matériaux : vérifier leurs conditions d'utilisation commerciale ; les modèles tube, spray et pompe n'ont pas été passés dans `tools/optimize-product-glb.py`).
