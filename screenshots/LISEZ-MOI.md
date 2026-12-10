# Captures d'écran

Dépose ici les captures du projet, avec **exactement** ces noms : le `README.md` de la racine les affiche.

| Fichier | Contenu conseillé |
|---|---|
| `landing-hero.png` | Accueil (hero), version ordinateur |
| `landing-mobile.png` | Accueil sur téléphone |
| `intro-loader.png` | Loader d'entrée |
| `menu-rideaux.png` | Menu en rideaux (tiroir) |
| `boutique.png` | Page Boutique / catalogue |
| `fiche-produit.png` | Fiche produit |
| `panier.png` | Panier (tiroir) |
| `commande-confirmation.png` | Confirmation + ticket |
| `ticket-pos58.png` | Ticket POS-58 (logo noir et blanc) |
| `jeu-smash.png` | Mini-jeu Cosmetic Smash |
| `admin-dashboard.png` | Tableau de bord admin |
| `admin-commandes.png` | Liste / fiche d'une commande |
| `admin-recu.png` | Catalogue > Reçu (vente sur place) |
| `admin-mobile.png` | Admin sur téléphone (barre Vente / Catalogue / Boutique) |
| `admin-login.png` | Connexion admin |

Une animation (GIF) peut remplacer une capture : garder le même nom, extension `.gif`, et changer l'extension dans le README.

## Important : pas de Cloudinary pour ces fichiers
Ce dossier est **à la racine du dépôt, hors de `public/`**. `npm run media:sync` ne lit que `public/` : ces images ne partent donc **pas** sur Cloudinary et ne sont **pas** servies par le site (Vercel ne les publie pas). Elles ne servent qu'à l'affichage du README sur GitHub. Ne les déplace pas dans `public/`.

Conseil : PNG de 1 600 px de large au plus (ou GIF léger) pour garder un dépôt léger.
