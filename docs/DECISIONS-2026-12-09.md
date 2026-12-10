# Décisions prises : pense-bête (9 décembre 2026)

Ce fichier résume les décisions validées, pour s'en souvenir sans relire les échanges. Le détail technique est dans les autres fichiers de `docs/` cités en face.

## 1. Sauvegardes et récupération des données
- Offres : **Neon Free** et **Vercel Hobby** (gratuit).
- Sauvegarde **hebdomadaire** (pas quotidienne), envoyée par e-mail avec **Resend**.
- Contenu : fichier chiffré + tableau Excel, **avec les coordonnées des clientes**.
- Copies gardées environ 30 jours. Détail : `SAUVEGARDES-NEON.md`.

## 2. Avis et retours des clientes
- Formulaire d'avis (étoiles dynamiques) sur le site et les services, sur le modèle d'Anyama Proxy.
- Les retours sont stockés dans un onglet de l'admin ; un e-mail Resend part vers la cliente pour la relancer. Détail : `RETOURS-CLIENTS.md`.

## 3. Classement du jeu
- Emojis de rang à la place de 1, 2, 3 : 🥉 🥈 🥇 👑. Détail : `JEU-CLASSEMENT.md`.

## 4. Reçu (ticket) : un seul modèle, format POS-58
- Le reçu téléchargé par la cliente et celui reçu par la vendeuse sont **le même ticket** (même dessin, même police, même logo).
- Format imprimante thermique **POS-58** : papier 58 mm, image de 768 px, fond blanc, noir pur.
- **Logo Meëra** en haut à la place du nom (fichier `public/brand/logo-meera-kinks-ticket.webp`). Sans lui, le nom de la boutique s'affiche.
- E-mail de la vendeuse : le **PNG** est joint ; l'ancien PDF A4 ne sert que de secours (et reste dans l'admin).
- Aucune donnée personnelle sur le ticket. Détail : `RECU-TICKET-58MM.md`, `NOTICE-POLICES.md`.

## 5. Onglet Catalogue > Reçu (vente sur place)
- Pour les personnes présentes qui ne passent pas par le site.
- Produits en liste déroulante avec quantité ; référence de commande automatique ; prix et frais calculés seuls ; case **Livraison / expédition**.
- À l'enregistrement : commande créée, stock réduit, **encaissement mis à jour**, reçu téléchargé.
- **Nom et prénom** du client enregistrés dans l'onglet Clients, **jamais imprimés** sur le reçu. Téléphone facultatif (sans numéro : « Non communiqué »).
- Valeurs par défaut choisies : main propre = frais 0, statut « Livrée » ; avec livraison = frais de la zone, statut « Confirmée » ; aucun e-mail envoyé. Détail : `RECU-VENTE-SUR-PLACE.md`.

## 6. Navigation mobile de l'admin
- Barre du bas : **Vente, Catalogue, Boutique**. Un appui ouvre une seconde barre au-dessus ; un second appui sur le même onglet la referme ; même principe pour les autres.
- Boutique = Stats, Infra (propriétaire) et « Voir la boutique ». Paramètres reste dans le menu du compte.
- **Le PC reste intact.**

## 7. Pas de publicité pour les sociétés de livraison
- Demande de la cliente : plus aucun nom de société de livraison sur le site (page Aide, formulaire de commande, CGV, confidentialité, `llms.txt`).
- Les tests vérifient l'absence de ces noms. Les anciens cahiers des charges (`docs/cahier_des_charges_*`) les citent encore : historique, non publié.

## 8. Logos cliquables
- **Boutique** : le logo de l'en-tête et celui du pied de page ramènent à l'accueil (déjà le cas) ; **nouveau** : le logo des tiroirs (menu, panier, commande, confirmation) ramène aussi à l'accueil et referme le tiroir.
- **Admin** : tous les logos (barre latérale PC, en-tête téléphone, **tiroir du compte, nouveau**) restent dans l'admin et mènent au tableau de bord, jamais à la landing. Le lien « Voir la boutique » reste le seul chemin vers le site.

## 9. README et captures
- Nouveau `README.md` à la racine, dans le style du README de Chez Florence (badges, sommaire, fonctionnalités, stack, architecture, animations, design system, captures, sécurité, roadmap). L'ancien README (journal technique par version) est conservé dans `docs/README-TECHNIQUE.md`.
- En haut du README : l'icône Meëra (les deux chignons, `docs/img/logo-meera-icon.png`, tirée du logo) à la place du badge AKATech, puis les coordonnées de Meëra (WhatsApp, e-mail, Instagram, TikTok, Facebook) et une section « Contact ». AKATech reste cité en bas, comme auteur du site.
- Dossier `screenshots/` à la racine pour déposer les captures (noms listés dans `screenshots/LISEZ-MOI.md`). Hors de `public/` : **elles ne partent pas sur Cloudinary** et ne sont pas publiées sur le site (elles ne servent qu'au README sur GitHub).

## 10. Mousse Kinky : 300 ml et nouvelle photo
- Contenance **250 ml → 300 ml** (fiche, description pour Google, texte de la photo, vidéo du coffret, tableau `docs/CATALOGUE-PRODUITS.md`). Duo jaune et gamme complète reprennent la valeur tout seuls. Le prix ne change pas (6 000 FCFA).
- Nouvelle photo : `public/products/mousse-kinky-1.webp` (même nom que l'ancienne, 864 × 1152). **Même nom = indispensable** : le seed ne remplace que les photos qu'il reconnaît.
- Pour la base déjà en ligne : `npm run db:seed:catalogue -- --sync` (envoie la photo sur Cloudinary et réaligne les textes ; ne touche ni au stock ni au statut). Si l'ancienne photo reste affichée un moment, c'est le cache de Cloudinary : vider le cache du navigateur ou attendre.
- Non remplacées (autres images du flacon, détourées, qui montrent encore l'ancienne étiquette) : `public/about/mousse-kinky-sans-fond.webp` (page À propos) et `public/loader/mousse-kinky.webp` (loader et coffret). Il faudra une version détourée de la nouvelle photo.

## 11. À faire de votre côté
1. `npm install` (ajoute `@napi-rs/canvas` et met à jour `package-lock.json`), puis déployer.
2. `npm run media:sync` si Cloudinary.
3. Imprimer un ticket sur le POS-58 (papier « 58 mm », marges 0, échelle 100 %).
4. Faire une vente sur place réelle (main propre puis livraison) et vérifier stock, encaissements, fiche Clients, PNG.
5. Vérifier sur Vercel qu'un e-mail part bien avec le PNG (en cas d'échec, le PDF de secours est joint).

## 12. Limites connues
- Je n'ai pas pu tester sur une vraie base, sur Vercel ni avec Resend.
- Les tests complets (`vitest`) n'ont pas tourné ici : seuls des essais ciblés ont été faits.
- La création d'une vente sur place n'a pas de test côté serveur (il faut une base simulée).
