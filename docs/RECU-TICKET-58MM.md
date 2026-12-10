# Reçu : un seul ticket, format imprimante POS-58 (9 décembre 2026)

## Pourquoi les deux reçus étaient différents
Avant : la cliente téléchargeait une **image PNG dessinée dans son navigateur** ; la vendeuse recevait par Resend un **PDF A4 fabriqué par le serveur**. Deux dessins écrits séparément, donc deux mises en page. Le PNG de la cliente avait en plus un fond beige, des marges et une ombre : imprimé sur le POS-58, le ticket sortait tout petit au milieu de la bande.

## Maintenant
- **Un seul code de dessin** (`src/lib/shop/receipt-ticket.ts`) pour le navigateur (cliente, admin) ET le serveur (e-mail de la vendeuse, `src/server/integrations/receipt-image.ts`). Même police intégrée (`receipt-font.ts`, DejaVu Sans Mono ; licence : `NOTICE-POLICES.md`), même logo, même mise en page.
- **Format POS-58** : 58 mm de papier = 384 points imprimables. Image de 768 px (2 × 384) : le pilote la réduit d'un facteur exact. Fond blanc uni, noir pur, traits de 2 points, textes de 15 à 22 px (≈ 32 caractères par ligne), pas de texte penché, code-barres Code 39 à barres ≥ 2 points, marge blanche en bas pour la coupe.
- **Logo Meëra** en haut à la place du nom, converti en noir (une imprimante thermique ne sort pas l'orange) ; « Kinks », qui chevauche « Meëra », garde un liseré blanc pour rester lisible. Fichier : `public/brand/logo-meera-kinks-ticket.webp` (WebP sans perte, 1600 × 624, fond transparent), à part du logo du site (`logo-meera-kinks.png`, inchangé). Lecture : Cloudinary (après `npm run media:sync`), sinon le fichier du site ; introuvable : le nom de la boutique s'affiche, sans erreur.
- **E-mail de la vendeuse** : le PNG `recu-CMD-XXXXXXXX.png` est joint (même nom que le fichier de la cliente). Si le dessin serveur échoue, l'ancien PDF A4 est joint à la place et l'e-mail le dit. Le PDF A4 reste disponible dans l'admin (`/api/v1/admin/orders/[id]/receipt`).
- Aucune donnée personnelle dans l'image (elles restent dans le corps de l'e-mail).
- L'aperçu à l'écran (animation d'impression) garde son papier crème ; seul le fichier téléchargé et la pièce jointe sont « à plat » pour l'imprimante.

## À faire de votre côté
1. `npm run media:sync` si vous utilisez Cloudinary (envoie le logo du ticket ; sans cela, le site sert le fichier directement).
2. `npm install` : ajoute `@napi-rs/canvas` (0.1.100) et met à jour `package-lock.json`. `next.config.mjs` le déclare déjà en paquet externe.
3. Vérifier qu'un déploiement Vercel envoie bien un e-mail avec le PNG (moteur natif non testé sur Vercel ici ; en cas d'échec, le PDF de secours part et `receipt.png_failed` apparaît dans les journaux).
4. Imprimer un ticket sur le POS-58 : dans la boîte d'impression, papier « 58 mm », marges 0, échelle 100 %, enregistrer ces réglages une fois.
