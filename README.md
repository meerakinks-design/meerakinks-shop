<div align="center">

<img src="docs/img/logo-meera-icon.png" alt="Meëra Kinks" width="140" />

# MEËRA KINKS

**Boutique en ligne de soins capillaires pour cheveux crépus** · Commande en ligne · Reçu ticket POS-58 · Back-office complet

[![WhatsApp](https://img.shields.io/badge/WhatsApp-%2B225_05_54_12_27_05-25D366?style=for-the-badge&logo=whatsapp&logoColor=white)](https://wa.me/2250554122705)
[![E-mail](https://img.shields.io/badge/E--mail-meerakinks%40gmail.com-F47C26?style=for-the-badge&logo=gmail&logoColor=white)](mailto:meerakinks@gmail.com)

[![Instagram](https://img.shields.io/badge/Instagram-@meerakinks-E4405F?style=flat-square&logo=instagram&logoColor=white)](https://www.instagram.com/meerakinks)
[![TikTok](https://img.shields.io/badge/TikTok-@meerakinks-000000?style=flat-square&logo=tiktok&logoColor=white)](https://www.tiktok.com/@meerakinks)
[![Facebook](https://img.shields.io/badge/Facebook-Meëra_Kinks-1877F2?style=flat-square&logo=facebook&logoColor=white)](https://www.facebook.com/profile.php?id=61573797842925)

![Next.js](https://img.shields.io/badge/Next.js-14-000000?style=flat-square&logo=next.js&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-5.22-2D3748?style=flat-square&logo=prisma)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Neon-336791?style=flat-square&logo=postgresql&logoColor=white)
![GSAP](https://img.shields.io/badge/GSAP-Lenis-88CE02?style=flat-square)
![Cloudinary](https://img.shields.io/badge/Cloudinary-CDN_média-3448C5?style=flat-square&logo=cloudinary&logoColor=white)
![Resend](https://img.shields.io/badge/Resend-e--mails-000000?style=flat-square)
![Vercel](https://img.shields.io/badge/Déployé-Vercel-000?style=flat-square&logo=vercel)

</div>

---

MEËRA KINKS est une application web complète : une vitrine qui présente les soins de la marque (6 soins, 3 duos, la gamme complète), une commande en ligne sans compte client, et un back-office pour traiter les commandes, encaisser, suivre le stock et les clientes. Marque ivoirienne fondée en 2024 par Yappi Akouassi : des soins naturels, simples et efficaces, organisés par couleur (orange = hydratation, marron = nutrition, jaune = lavage et pousse). Livraison à Abidjan, expédition dans le pays et à l'international, commande suivie par WhatsApp et par e-mail.

> Le détail d'exploitation (commande, e-mails, jeu, Cloudinary, vérifications à faire à la main, sécurité) est dans [`docs/README-TECHNIQUE.md`](docs/README-TECHNIQUE.md). Le cahier des charges est `Cahier_des_charges_MAJ_v3_0.md`. Le pense-bête des dernières décisions : [`docs/DECISIONS-2026-12-09.md`](docs/DECISIONS-2026-12-09.md).

## Sommaire

- [Fonctionnalités](#-fonctionnalités)
- [Stack technique](#-stack-technique)
- [Architecture](#-architecture)
- [Installation](#-installation)
- [Variables d'environnement](#️-variables-denvironnement)
- [Développement](#️-développement)
- [Commandes utiles](#-commandes-utiles)
- [Fonctionnement d'une commande](#-fonctionnement-dune-commande)
- [Reçu ticket POS-58](#-reçu-ticket-pos-58)
- [Progressive Web App](#-progressive-web-app)
- [Déploiement](#️-déploiement)
- [Animations & effets marquants](#-animations--effets-marquants)
- [Design system](#-design-system)
- [Captures d'écran](#-captures-décran)
- [Sécurité](#-sécurité)
- [Roadmap](#️-roadmap)
- [Contact Meëra Kinks](#-contact-meëra-kinks)
- [Auteur](#auteur)

---

## ✨ Fonctionnalités

### Pour les clientes

- Présentation de la marque, de la fondatrice et du système par couleur
- Boutique avec recherche en direct (insensible aux accents), filtres par catégorie et offres, tri
- Fiches produit : galerie, variantes, état du stock (« Disponible », « Presque épuisé », « Produit épuisé »), prix barrés pour les duos et la gamme complète
- Panier (tiroir) : les prix sont **toujours relus par le serveur**
- Commande sans compte : Abidjan, intérieur du pays ou international, frais calculés par zone et par commune
- Paiement : acompte à Abidjan, paiement en ligne SasPay (facultatif, jamais pour l'international) ; pour l'international (Afrique comprise), frais confirmés par la vendeuse sur WhatsApp, qui propose le moyen de paiement (TapTap Send, par exemple) — voir `docs/EXPEDITION-INTERNATIONALE.md`
- Page de confirmation avec **ticket de commande** téléchargeable, e-mail de confirmation, suivi par WhatsApp
- Prix affichables dans une autre monnaie (indicatif), site traduisible, bandeau de consentement aux cookies
- Avis et retours (étoiles), témoignages, newsletter
- Mini-jeu **Cosmetic Smash** dans le pied de page, avec classement (🥉 🥈 🥇 👑)
- Site responsive, installable (PWA), lisible sans JavaScript (`llms.txt` pour les assistants IA)

### Pour la vendeuse (back-office)

- Authentification sécurisée, sessions révocables
- Tableau de bord « à traiter aujourd'hui » : à confirmer, paiement à encaisser, à rembourser
- Commandes : statuts de livraison et de paiement, acompte, solde, annulation avec **remise en stock**, remboursement
- **Catalogue > Reçu** : vente sur place pour les personnes présentes (produits, quantités, livraison facultative, montants calculés, encaissement enregistré, ticket à télécharger)
- Produits, catégories, variantes, photos (envoi direct vers Cloudinary), promotions avec dates
- Zones et frais de livraison, quartiers d'Abidjan, délais
- Clients, données clients (anonymisation sur demande), abonnés, campagnes newsletter
- Retours clientes, témoignages, modération du classement du jeu
- Images et vidéo du hero, paramètres de la boutique
- Statistiques de visites (sans IP, avec consentement), export des commandes en Excel
- Infrastructure : suivi de Neon, Cloudinary, Resend, Vercel
- **Sauvegarde hebdomadaire** envoyée par e-mail (fichier chiffré restaurable + Excel lisible)
- Navigation mobile en 3 onglets (Vente, Catalogue, Boutique) avec seconde barre qui s'ouvre au-dessus

---

# 🛠 Stack technique

| Couche | Technologies |
|---|---|
| **Application** | Next.js 14 (App Router), React 18, TypeScript strict |
| **Animations** | GSAP 3, Lenis (défilement doux), effets CSS (`linear()`), WebGL natif (transition de pages) |
| **API** | Routes Next.js (`/api/v1/…`), validation Zod partagée navigateur / serveur |
| **Base de données** | Prisma ORM 5.22, PostgreSQL (Neon) |
| **Médias** | Cloudinary (envoi signé depuis le back-office, `f_auto,q_auto` à l'affichage) |
| **E-mails** | Resend (alertes, accusés, newsletter, sauvegarde) avec reprise automatique |
| **Paiement** | SasPay (facultatif, webhook signé), paiements manuels (espèces, Wave) |
| **Tickets et reçus** | `@napi-rs/canvas` côté serveur, canvas du navigateur côté client, `pdf-lib` (PDF A4 de secours) |
| **Admin** | Recharts (graphiques), `write-excel-file` (exports Excel) |
| **Tests** | Vitest (`tests/unit`), contrôle visuel Chromium (`e2e/`) |
| **Contact client** | WhatsApp (lien pré-rempli) |

---

# 📁 Architecture

```text
boutique/
├── prisma/                       # Schéma + migrations + seeds
├── public/
│   ├── brand/                    # Logos (dont le logo du ticket, WebP)
│   ├── fonts/                    # Poppins, Great Vibes, Modak (locales)
│   └── scroll/                   # Médias de la vitrine (synchronisés sur Cloudinary)
├── src/
│   ├── app/
│   │   ├── (boutique)/           # Vitrine : landing, boutique, fiche, commande, pages légales
│   │   ├── admin/                # Back-office (login + zone protégée)
│   │   └── api/v1/               # Routes : orders, cart, admin, feedback, newsletter, smash…
│   ├── components/
│   │   ├── shop/                 # Header, rideaux (CurtainModal), panier, jeu, footer…
│   │   └── admin/                # Navigation, formulaires, vente sur place, graphiques
│   ├── content/                  # Tous les textes validés (catalogue, FAQ, livraison, légal…)
│   ├── lib/                      # Règles pures : prix, téléphone, ticket, validation Zod, jeu
│   ├── server/
│   │   ├── services/             # Logique métier (commandes, stock, e-mails, sauvegarde…)
│   │   └── integrations/         # Resend, Cloudinary, dessin du ticket PNG
│   └── styles/                   # tokens.css, ui.css, admin.css, spaghetti.css…
├── tests/unit/                   # Tests Vitest
├── e2e/                          # Contrôle visuel Chromium (planches, jeu, commande)
├── scripts/                      # media:sync (Cloudinary), restauration de sauvegarde
├── docs/                         # Cahiers, notices, décisions, README technique
├── screenshots/                  # Captures du README (hors public/, jamais sur Cloudinary)
└── .env.example                  # Modèle des variables (jamais de secret dans le dépôt)
```

---

# 🚀 Installation

```bash
git clone <repository>
cd boutique
npm ci
```

Crée un projet **Neon** avec une branche `dev` (ne teste jamais sur la base de production), puis copie `.env.example` en `.env.local` et renseigne au minimum `DATABASE_URL`, `DIRECT_URL`, `ADMIN_EMAIL` et `ADMIN_PASSWORD`.

```bash
npx prisma migrate dev --name init   # applique les migrations
npm run db:seed                       # crée le compte propriétaire
```

---

# ⚙️ Variables d'environnement

Fichier modèle : [`.env.example`](.env.example) (chaque variable y est commentée). Dans `.env.local`, **jamais versionné**.

| Variable | Rôle |
|---|---|
| `DATABASE_URL` / `DIRECT_URL` | Neon : URL poolée (application) et URL directe (migrations) |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ADMIN_NAME` | Compte propriétaire (12 caractères minimum ; seul le hash est gardé en base) |
| `CLOUDINARY_CLOUD_NAME` / `_API_KEY` / `_API_SECRET` | Envoi des médias depuis le back-office |
| `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` | Affichage des médias du dossier `public/` via Cloudinary |
| `RESEND_API_KEY` / `EMAIL_FROM` | E-mails (domaine vérifié : SPF et DKIM) |
| `CRON_SECRET` | Ferme les tâches planifiées à toute personne sans le secret |
| `BACKUP_ENCRYPTION_KEY` | Clé de chiffrement de la sauvegarde hebdomadaire |
| `SASPAY_API_KEY` / `SASPAY_WEBHOOK_SECRET` | Paiement en ligne (facultatif) |
| `NEXT_PUBLIC_CHECKOUT_ENABLED` | `0` ferme la commande (bouton et API) |
| `NEXT_PUBLIC_SITE_URL` | Adresse publique (liens absolus, sitemap, `llms.txt`) |
| `ADMIN_HOST` | Facultatif : domaine du back-office, à garder pour toi (voir tes notes privées, dossier `_prive/`, non versionné). Renseigné, l'admin n'existe plus que là |

⚠️ Les clés ne doivent jamais être versionnées sur GitHub. La sauvegarde n'est lisible qu'avec `BACKUP_ENCRYPTION_KEY` : range-la aussi dans un gestionnaire de mots de passe.

---

# 🗄️ Développement

```bash
npm run dev          # http://localhost:3000  ·  back-office : /admin/login
```

Pour voir la vitrine remplie : `SEED_DEMO=1 npm run db:seed` (produits de démonstration, refusé en production).

---

# 📦 Commandes utiles

```bash
npm run dev            # serveur de développement
npm test               # tests unitaires (Vitest)
npm run typecheck      # vérification TypeScript
npm run build          # prisma generate + next build
npm run db:migrate     # nouvelle migration (dev)
npm run db:deploy      # applique les migrations (prod)
npm run db:seed        # compte propriétaire
npm run db:studio      # Prisma Studio
npm run media:sync     # envoie public/ vers Cloudinary
npm run e2e:visual     # contrôle visuel dans Chromium (sans base)
```

---

# 🛒 Fonctionnement d'une commande

1. La cliente choisit ses soins, les ajoute au panier (le navigateur ne garde que des identifiants et des quantités).
2. Le formulaire envoie la commande : le **serveur relit les prix, réserve le stock de façon atomique** et calcule frais, total et acompte, dans une seule transaction.
3. Une clé d'idempotence évite les doublons en cas de double clic ou de coupure réseau.
4. La page de confirmation affiche la référence `CMD-…`, le ticket téléchargeable et le bouton WhatsApp.
5. La vendeuse reçoit une alerte par e-mail avec le **ticket en pièce jointe** ; la cliente reçoit un accusé de réception.
6. La vendeuse confirme, enregistre l'acompte puis le solde, et suit la livraison dans le back-office.

En cas d'annulation, le stock est remis en rayon une seule fois.

---

# 🧾 Reçu ticket POS-58

Un **seul dessin de ticket** sert la cliente (téléchargement), la vendeuse (pièce jointe de l'e-mail) et la vente sur place, pour l'imprimante thermique **POS-58** (papier 58 mm) : image de 768 px, fond blanc, noir pur, logo Meëra en noir et blanc, code-barres Code 39, aucune donnée personnelle.

- Détail et réglages d'impression : [`docs/RECU-TICKET-58MM.md`](docs/RECU-TICKET-58MM.md)
- Vente sur place (Catalogue > Reçu) : [`docs/RECU-VENTE-SUR-PLACE.md`](docs/RECU-VENTE-SUR-PLACE.md)

---

# 📱 Progressive Web App

- Installation sur Android et iPhone (nom sous l'icône : « meerakinks »)
- Couleur de barre orange Meëra, fond de démarrage beige
- Manifeste : `/manifest.webmanifest`

---

# ☁️ Déploiement

| Service | Plateforme |
|----------|------------|
| Application (vitrine + API + back-office) | Vercel |
| Base de données | Neon PostgreSQL |
| Médias | Cloudinary |
| E-mails | Resend |

- `vercel.json` lance `npm run build:vercel` : en production, `prisma migrate deploy` s'exécute avant `next build` ; les aperçus ne touchent pas à la base.
- Tâches planifiées : `/api/cron/daily` (chaque jour, 6 h) et `/api/cron/backup` (sauvegarde chaque dimanche, 3 h 30).
- Ordre de mise en ligne des médias : `npm run media:sync`, puis `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME`, puis redéploiement.
- Plan Vercel Hobby : réservé à un usage non commercial ; une boutique réelle demande le plan Pro.

---

# 🎬 Animations & effets marquants

Le site mise sur une expérience fluide et soignée, sans jamais bloquer la lecture : tout le contenu est dans le HTML dès le rendu serveur, et « réduire les animations » désactive les effets.

## 1. Loader d'entrée
**Fichier :** `IntroLoader.tsx` · À chaque ouverture ou rechargement, sur toutes les pages, TOUJOURS avant la page (le calque est dans le premier HTML du serveur, marron plein écran dès la première image) : cercles concentriques, objets de la marque, logo, puis le rideau se retire. « Moins d'animations » : version calme (logo fixe, fondu). Naviguer dans le site ne le relance pas.

## 2. Transition entre les pages
**Fichier :** `PageTransition.tsx` · Vortex en WebGL natif (sans three.js) joué sur les liens internes ; ctrl/cmd + clic, ancres et modals sont laissés au navigateur.

## 3. Menu, panier et commande en « rideaux »
**Fichier :** `CurtainModal.tsx` · `<dialog>` natifs qui entrent par la droite (rideaux de couleur puis panneau beige, liens qui montent un à un). Bouton Retour du téléphone, Échap et focus piégé fonctionnent. Le logo du tiroir ramène à l'accueil.

## 4. Effet « spaghetti »
**Fichiers :** `Spaghetti.tsx`, `spaghetti.ts`, `spaghetti.css` · Titres lettre par lettre, textes mot par mot, avec un rebond élastique. La courbe de GSAP est recalculée et écrite en CSS `linear()` : aucune dépendance, et un test empêche toute dérive.

## 5. Défilement doux et logo voyageur
**Fichiers :** `SmoothScroll.tsx`, `FooterMark.tsx` · Défilement Lenis ; le logo du pied de page part de son emplacement du haut et descend avec le défilement.

## 6. Recherche « gooey »
**Fichier :** `HeaderSearch.tsx` · La barre de recherche s'étend depuis la loupe avec un effet de fusion (filtre SVG), résultats en direct.

## 7. Imprimante à ticket
**Fichier :** `ReceiptPrinter.tsx` · Sur la confirmation, le ticket sort d'une imprimante animée et se télécharge une seule fois.

## 8. Mini-jeu « Cosmetic Smash »
**Fichiers :** `src/lib/smash/`, `SmashGame.tsx` · Des pots cosmétiques sont lancés, on les tranche pour gagner du temps, le bocal piège en retire. Moteur de jeu séparé du dessin (testable), chargé seulement à l'approche du footer, démarré au clic sur « Jouer ». Classement avec pseudo et modération.

## 9. Coffret piloté par le défilement
**Fichiers :** `ScrollUnboxing.tsx`, `src/content/unboxing.ts`, `public/scroll/`, `scripts/extract-scroll-frames.sh` · Scène épinglée dont la séquence d'images (portrait et paysage, tirées des deux vidéos à 12 images par seconde) avance avec le défilement, lue depuis Cloudinary (`cld()`) si configuré. Les images défilent seules : plus de noms de soins ni de flèches posés dessus (13 déc. 2026). Détail : `RAPPORT_MODIFICATIONS.md` (premier chapitre).

## 10. Navigation mobile de l'admin
**Fichier :** `AdminNav.tsx` · Trois onglets (Vente, Catalogue, Boutique) ; un appui ouvre une seconde barre au-dessus, un second appui la referme. Sur ordinateur, la barre latérale reste identique.

---

# 🎨 Design system

Charte **Meëra Kinks v1.2** (`src/styles/tokens.css`) :

```css
:root {
  --color-beige:  #F8EEDC;  /* fonds, respiration (≈ 50 %) */
  --color-orange: #F47C26;  /* couleur de marque (≈ 40 %) */
  --color-brown:  #7F3F20;  /* textes, titres, pied de page (≈ 10 %) */
  --color-brown-deep: #4A2210;  /* texte courant sur l'orange */
  --color-terracotta: #D95525;
  --color-peach: #F2B590;
}
```

**Typographies** (fichiers locaux dans `public/fonts/`, zéro CDN) :

| Variable | Police | Usage |
|---|---|---|
| `--font-body` | Poppins (400–800) | Textes, titres, boutons |
| `--font-brand` | Great Vibes | Touches manuscrites |
| `--font-logo` | Modak | Filigrane du pied de page |

Boutons principaux à la forme « déformée » (`--radius-blob`), cibles tactiles de 44 px minimum, contrastes contrôlés (WCAG).

**Médias** : le dossier `public/` est répliqué sur Cloudinary (`npm run media:sync`), à l'exception des polices et des icônes du site, qui restent locales.

---

# 📸 Captures d'écran

> Les images sont à déposer dans [`screenshots/`](screenshots/) avec les noms listés dans [`screenshots/LISEZ-MOI.md`](screenshots/LISEZ-MOI.md). Ce dossier est **hors de `public/`** : il ne part pas sur Cloudinary et n'est pas publié sur le site.

**Vitrine**

![Accueil](screenshots/landing-hero.png)
![Accueil mobile](screenshots/landing-mobile.png)
![Loader](screenshots/intro-loader.png)
![Menu en rideaux](screenshots/menu-rideaux.png)
![Boutique](screenshots/boutique.png)
![Fiche produit](screenshots/fiche-produit.png)
![Panier](screenshots/panier.png)

**Commande et ticket**

![Confirmation](screenshots/commande-confirmation.png)
![Ticket POS-58](screenshots/ticket-pos58.png)

**Jeu**

![Cosmetic Smash](screenshots/jeu-smash.png)

**Espace Admin**

![Tableau de bord](screenshots/admin-dashboard.png)
![Commandes](screenshots/admin-commandes.png)
![Reçu vente sur place](screenshots/admin-recu.png)
![Admin mobile](screenshots/admin-mobile.png)
![Connexion](screenshots/admin-login.png)

```text
screenshots/
├── LISEZ-MOI.md
├── landing-hero.png · landing-mobile.png · intro-loader.png · menu-rideaux.png
├── boutique.png · fiche-produit.png · panier.png
├── commande-confirmation.png · ticket-pos58.png · jeu-smash.png
└── admin-dashboard.png · admin-commandes.png · admin-recu.png · admin-mobile.png · admin-login.png
```

---

# 🔒 Sécurité

- Variables d'environnement hors dépôt (`.env*` ignorés, seul `.env.example` est versionné)
- Mots de passe hachés (bcrypt, coût 12) ; session par jeton aléatoire de 256 bits dont **seul le hash** est stocké, cookie `httpOnly` + `Secure` + `SameSite=Lax`, expiration 7 jours, révocable
- Commande : prix, frais, total et acompte **toujours calculés par le serveur** ; stock réservé de façon atomique ; clé d'idempotence ; limites par IP et par téléphone ; champ piège ; journal sans donnée personnelle
- Connexion : limites par IP et par e-mail, message d'erreur identique quel que soit le motif, temps de réponse égalisé
- E-mails : tout texte saisi est échappé ; routes planifiées fermées sans secret
- Back-office : session vérifiée dans chaque page et route, contrôle d'origine sur les écritures, `noindex` et `no-store`
- Paiement en ligne : webhook signé, paiement enregistré seulement après vérification
- Sauvegarde hebdomadaire chiffrée, restauration testable (`npm run db:verify-restore`)
- Validation Zod identique côté navigateur et côté serveur ; requêtes Prisma paramétrées
- Médias : envoi direct et signé vers Cloudinary, SVG refusé depuis le back-office

Détail : [`docs/README-TECHNIQUE.md`](docs/README-TECHNIQUE.md#sécurité-en-place) et `docs/CONFORMITE-LEGALE.md`.

---

# 🗺️ Roadmap

- [ ] Essai réel de bout en bout (base Neon, Resend, Vercel) : voir la liste « À vérifier à la main »
- [ ] Contrôle sur vrais téléphones, Safari et Firefox
- [ ] Impression d'un ticket sur le POS-58 réel
- [ ] Test serveur de la création d'une vente sur place
- [ ] Charte graphique : visuel final du hero
- [ ] Politique de conservation des données et suppression sur demande (en place côté admin, à valider)

---

# 📞 Contact Meëra Kinks

| | |
|---|---|
| **WhatsApp** | [+225 05 54 12 27 05](https://wa.me/2250554122705) |
| **E-mail** | [meerakinks@gmail.com](mailto:meerakinks@gmail.com) |
| **Instagram** | [@meerakinks](https://www.instagram.com/meerakinks) |
| **TikTok** | [@meerakinks](https://www.tiktok.com/@meerakinks) |
| **Facebook** | [Meëra Kinks](https://www.facebook.com/profile.php?id=61573797842925) |

Coordonnées officielles fournies par la cliente (voir `src/content/brand-contacts.ts`). Sur le site, la source de vérité reste l'écran Paramètres du back-office.

---

# Auteur

<div align="center">

Développé par **AKATech Studio.**

[![akaTech](https://img.shields.io/badge/akaTech-akatech.vercel.app-FF5500?style=flat-square)](https://akatech.vercel.app/)
[![WhatsApp](https://img.shields.io/badge/WhatsApp-%2B225_01_42_50_77_50-25D366?style=flat-square&logo=whatsapp)](https://wa.me/2250142507750)

</div>
