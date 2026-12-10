# Catalogue Meëra Kinks : produits, duos, gamme complète (étape 2 : informations et prix)

Livré le 26 novembre 2026 d'après le **Dossier produit v1.1 (25 novembre 2026)** : 6 produits, 3 duos, 1 gamme complète. Mis à jour le 26 novembre : **les produits sont dans la base (seed), modifiables depuis l'admin, photos chez Cloudinary.**

## Installation : une seule fois
1. `npx prisma migrate deploy` (applique aussi la migration des témoignages, `20261126000000_testimonials`).
2. `npx prisma db seed` : crée le compte admin et les réglages (comme avant) **et le catalogue** : 3 catégories (*Nos soins*, *Nos duos*, *La gamme complète*) et 10 produits publiés, avec leurs prix, textes et photos. Relançable sans danger : ne modifie **aucun produit déjà présent**. `SEED_CATALOGUE=0` pour ne pas semer le catalogue.
3. Les variables `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` et `CLOUDINARY_API_SECRET` doivent être dans `.env` **avant** le seed : les 15 photos (`public/products/*.webp`) sont alors envoyées chez Cloudinary (dossier `boutique/products`, identifiants fixes, pas de doublon) et la base ne garde que leur adresse et leur identifiant. Sans ces variables, le seed enregistre les photos locales du site (l'affichage est correct) et prévient : le back-office refuse ensuite d'enregistrer ces produits tant que leurs photos ne sont pas renvoyées. Dans ce cas, relancer `npm run db:seed:catalogue -- --sync` une fois Cloudinary configuré.
4. Autres commandes : `npm run db:seed:catalogue -- --dry-run` (affiche le plan sans rien écrire) ; `-- --sync` (réaligne nom, textes, prix, ordre, catégorie et photos du seed sur le fichier ; ne touche jamais au stock, au statut, ni aux photos envoyées par la vendeuse).

## Ce que la vendeuse modifie dans l'onglet Produits de l'admin
La fiche lit **uniquement les champs existants** du formulaire produit ; aucun champ de base n'a été ajouté.

| Champ de l'admin | Ce que la fiche en fait |
|---|---|
| Nom, Lien (slug), Catégorie, Ordre d'affichage | titre, adresse `/produit/<id>`, groupe de la boutique (soins / duos / gamme), place dans la grille |
| Description | texte de présentation sous le nom |
| **Prix** et **Prix promotionnel** | un soin : un prix. Un produit avec prix promotionnel (les duos et la gamme) : *ancien prix barré d'un seul trait, prix réel en évidence, « Économie : … FCFA »* (calculée) |
| Photos | slide de la fiche et carte de la boutique, envoyées chez Cloudinary |
| **Caractéristiques** (une ligne = « Libellé : valeur ») | `Sous-titre` (sous le nom), `Contenance`, `Type`, `Bienfaits` (fiche express), `Gamme` (« Jaune · lavage et pousse » : pastille de couleur), `Précautions` (puces ; les phrases se séparent au point), `Ingrédients (INCI)` (séparés par des virgules), `Conservation`, `Fabrication` (l'adresse e-mail devient un lien). Offres : `Besoin`, `Contenu`. Toute autre ligne s'affiche telle quelle dans une carte « Caractéristiques » |
| **Mode d'utilisation** (une étape par ligne) | étapes numérotées |
| Statut, Mis en avant, SEO | comme avant |

Une ligne absente n'affiche rien : un produit ajouté sans ces lignes a une fiche simple, sans section vide. Le format « Libellé : valeur » est expliqué sous le champ dans l'admin. Une ligne peut aller jusqu'à 600 caractères (la liste d'ingrédients).

## Ce qui reste dans le code (`src/content/catalogue.ts`)
- La **source du seed** (dossier produit) : relu seulement à l'installation ou avec `--sync`.
- La **composition des offres** (quels soins dans quel duo) : c'est elle qui fait les liens « Dans ce duo » et « Les offres avec ce soin ». Pour changer une composition, modifier `contains` puis `npm test`.
- Si vous changez le **prix d'un soin** dans l'admin, mettez à jour l'**ancien prix** (champ « Prix ») des duos et de la gamme qui le contiennent : l'admin ne le recalcule pas.

## Ce que voit le visiteur
- **Landing, section `#boutique`** : légende des couleurs, puis trois groupes : *Nos soins* (6), *Nos duos* (3), *La gamme complète* (1, en grand). Pastille « Offre » sur les duos et la gamme. **Pas de prix sur les cartes.** Sans produit publié : « Les produits arrivent bientôt. »
- **Fiche `/produit/<id>`** (les dix identifiants du dossier : `mousse-kinky`, `elixir-wunter`, `slik`, `brume`, `fluffy-kinks`, `velvet`, `duo-jaune`, `duo-orange`, `duo-marron`, `gamme-kinks-complete`) : photos en slide, couleur ou offre, nom (Modak), sous-titre, **prix**, fiche express ; un soin : mode d'emploi, précautions, ingrédients repliables, PAO et fabrication, offres liées ; une offre : produits réunis (liens, contenance, prix), matrice « Précautions selon les soins » (lue dans les précautions de chaque soin), offres liées.
- **Commande** : pas encore ouverte (« Commande bientôt disponible. »). Aucune offre n'est annoncée dans les données structurées Google tant que la commande n'est pas ouverte. `SHOWCASE_ENABLED = false` (`src/content/vitrine.ts`) ouvre la commande : la landing reprend le catalogue complet et les mêmes fiches ajoutent le bouton d'achat.

## Les prix du dossier (vérifiés par `tests/unit/catalogue.test.ts`)
| Produit | Contenance | Prix |
|---|---|---|
| Mousse Kinky | 300 ml | 6 000 FCFA |
| Elixir Wunter | 50 ml | 4 500 FCFA |
| SLIK | 250 ml | 6 000 FCFA |
| Brume | 200 ml | 6 000 FCFA |
| Fluffy Kinks | 120 g | 4 000 FCFA |
| Velvet | 250 ml | 8 000 FCFA |

| Offre | Ancien prix | Prix réel | Économie |
|---|---|---|---|
| Duo jaune (Mousse Kinky + Elixir Wunter) | 10 500 | 10 000 | 500 |
| Duo orange (SLIK + Brume) | 12 000 | 11 500 | 500 |
| Duo marron (Fluffy Kinks + Velvet) | 12 000 | 11 500 | 500 |
| Gamme Kinks complète (les six) | 34 500 | 32 500 | 2 000 |

En base : un soin a `price` ; une offre a `price` = ancien prix (somme des prix séparés) et `salePrice` = prix réel. Le client paie toujours le prix réel, calculé par le serveur.

## À confirmer
- **« SLIK »** s'écrit en capitales dans le dossier (la vitrine précédente disait « Slik ») : c'est le dossier qui a été suivi.
- **L'adresse `meerakinks@gmail.com`** (étiquettes) est affichée sur chaque fiche. Pour la retirer : supprimer l'adresse de la ligne « Fabrication » dans l'admin.
- **L'ordre des soins** est celui de la vitrine (Fluffy Kinks en premier), pas celui du dossier ; il se change avec « Ordre d'affichage ».

## Contrôles faits ici
- `npm run typecheck` propre ; `npm test` : 1 250 réussis, 38 échecs **déjà présents avant ce travail** (`orders.service`, `orders-admin.service`, `customer-data.service`, `cookie-ui`) ; `next build` réussi.
- Rendu Chromium (390 et 1 440 px) de la boutique et des fiches avec le catalogue tel que le seed l'enregistre (`E2E_FAKE_DATA=1 E2E_CATALOGUE=meera npm run dev`). Le test `catalogue.test.ts` vérifie que ce que le seed écrit se relit à l'identique dans la fiche et que chaque ligne passe la validation du formulaire de l'admin.
- **Non vérifié ici** : le seed contre une vraie base et un vrai compte Cloudinary (pas de base ni d'accès Cloudinary dans cet environnement) ; l'enregistrement d'un produit du seed depuis le vrai formulaire admin (la validation est testée, pas le clic). À lancer d'abord sur une base de test.
