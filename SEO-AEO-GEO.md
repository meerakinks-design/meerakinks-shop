# Référencement Meëra Kinks : SEO, AEO, GEO

Mise à jour du 9 décembre 2026. « XEO » est lu ici comme GEO (être cité par ChatGPT, Claude, Perplexity, Gemini).

## Ce qui existait déjà (conservé)
Titres et canoniques par page, plan du site, robots, `/llms.txt`, WebSite, Product + Offer, FAQPage (accueil), BreadcrumbList, vérification Google.

## Ce qui a été ajouté ou corrigé

| Besoin | Changement | Fichier |
|---|---|---|
| **Aperçu de lien** (WhatsApp, Instagram, Facebook, X) | Avant : aucune image de partage hors fiches produit, et l'objet Open Graph d'une page écrasait celui du layout. Maintenant : image de marque 1200 × 630 (`/og`), carte Twitter, nom du site, langue et adresse de la page, partout | `src/lib/shop/social-meta.ts`, `src/app/og/route.tsx`, pages |
| **Organisation** (GEO) | `OnlineStore` complet : fondatrice, année 2024, slogan, logo, zones servies, réseaux, contact | `src/lib/shop/structured-data.ts`, accueil |
| **Fondatrice** (GEO) | Entité `Person` reliée à la marque, sur la page À propos | À propos |
| **Catégories** | `CollectionPage` + `ItemList` des produits | page catégorie |
| **Fiches produit** | `brand`, `category`, `itemCondition`, `seller`, contenance, besoin et ingrédients (ce que la fiche affiche déjà) | fiche produit |
| **GEO** | `/llms-full.txt` : fiche complète de chaque soin (bienfaits, mode d'emploi, précautions, ingrédients), FAQ, biographie ; `/llms.txt` y renvoie | `src/lib/shop/llms-full-txt.ts`, `src/app/llms-full.txt/route.ts` |
| **Titres et descriptions** | Mot-clé en premier, pays, 60 caractères au plus (titres) et 160 au plus (descriptions) : accueil, À propos, Aide | `src/content/seo.ts` |

Aucune note, aucun avis, aucune politique de retour ni adresse postale n'est inventé dans les données structurées.

## Ce que vous devez faire (hors code)
1. **Adresse canonique.** Choisir `meerakinks.com` ou `www.meerakinks.com`, mettre l'autre en redirection 308 dans Vercel, et régler `NEXT_PUBLIC_SITE_URL` sur l'adresse choisie.
2. **Google Search Console** : ajouter la propriété, envoyer `/sitemap.xml`, demander l'indexation de l'accueil et des fiches.
3. **Bing Webmaster Tools** : importer depuis Search Console (ChatGPT Search s'appuie sur Bing).
4. **Google Business Profile** : à créer si la cliente reçoit ou livre localement ; sinon l'ignorer.
5. **Vérifier les aperçus** : coller le lien dans WhatsApp, puis tester avec le test des résultats enrichis de Google.
6. **Avis réels** : les captures de témoignages sont affichées ; ne jamais ajouter de note chiffrée sans avis vérifiables.
7. **Google Merchant Center** (gratuit, fiches produits dans Google Shopping) : seulement quand la politique de retour et les frais de livraison seront arrêtés (note de conformité, section 6).
8. **Liens entrants** : lien du site dans les bios Instagram et TikTok, Facebook, annuaires ivoiriens, articles de blogueuses cheveux.

## Contenus à valider avec la cliente (AEO)
Les assistants IA citent des réponses courtes et précises. Pistes de questions à ajouter à la FAQ **après validation** (aucune promesse médicale) :
- Quelle routine pour des cheveux crépus avec Meëra Kinks ? (réponse en 3 étapes tirée des fiches)
- Quelle différence entre les gammes orange, marron et jaune ?
- Les soins conviennent-ils à tous les types de cheveux crépus ?
- Où est fabriquée la marque et d'où viennent les ingrédients ?

## Vérifications effectuées
Nouveaux tests : `tests/unit/seo-geo-improvements.test.ts` (13) et `og-image.test.ts` (1). Test `llms-txt` périmé corrigé (la boutique est `/#boutique`). Aucune régression dans la suite : voir les notes de livraison.
