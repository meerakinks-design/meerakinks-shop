# Reçu « vente sur place » et navigation mobile admin (9 décembre 2026)

## Onglet Catalogue > Reçu (`/admin/recu`)
Pour les personnes présentes (voisins, connaissances) qui ne passent pas par le site : la vendeuse fait le reçu elle-même.

**Formulaire**
- Produits : tous les produits publiés en base, en liste déroulante, avec variante si besoin (rupture grisée, stock affiché) et quantité (+ / −, plafonnée au stock et à 20). « + Ajouter un produit » pour plusieurs lignes.
- Client : nom et prénom (obligatoire), téléphone (facultatif).
- Case **Livraison ou expédition** : décochée = remis en main propre, frais 0. Cochée = choix de la destination parmi les zones actives ; les frais viennent de la grille de livraison, jamais saisis à la main.
- Encaissement : sous-total, frais et total calculés seuls ; « Montant encaissé » (par défaut = total), mode Espèces / Wave / Autre, reste à régler affiché.
- Bouton **Enregistrer et télécharger le reçu**.

**Ce qui se passe à l'enregistrement**
- Une commande est créée (source `MANUAL`, déjà prévue dans la base : aucune migration). Référence générée automatiquement.
- Prix et promotions relus en base, jamais pris de la requête. Le stock est réservé de façon atomique ; refus clair si insuffisant.
- Le paiement est enregistré : les encaissements du tableau de bord sont à jour. Acompte / solde / total selon le montant.
- Remis en main propre : statut « Livrée ». Avec livraison : statut « Confirmée ».
- Aucun e-mail n'est envoyé. Clic répété ou réseau instable : la même commande est renvoyée (clé d'idempotence), pas de doublon.
- Journal d'audit `ORDER_WALK_IN_CREATED`.

**Client**
- Nom et prénom enregistrés dans l'onglet Clients, **absents du reçu**.
- Avec un téléphone : rattaché à la fiche existante si elle existe (non écrasée). Sans téléphone : fiche créée avec un identifiant interne `sur-place:…` affiché « Non communiqué » ; deux ventes sans numéro donnent deux fiches.

**Reçu**
- Même ticket POS-58 que celui des commandes du site. Remis en main propre : seulement TOTAL / Paiement reçu / Reste à régler, sans étapes. Avec livraison : sans la ligne « Acompte pour confirmer ».
- Aucune donnée personnelle sur le ticket.
- Re-téléchargeable depuis la fiche de la commande (le montant déjà payé est repris).

## Navigation mobile admin
- Barre du bas : **Vente, Catalogue, Boutique**. Un appui ouvre une seconde barre au-dessus avec les entrées de la section ; un second appui sur le même onglet la referme ; un autre onglet bascule. Appui à côté ou touche Échap : elle se ferme. Elle reste ouverte après un changement de page.
- Pastille de l'onglet Vente = somme des pastilles de ses entrées.
- Boutique : Stats, Infra (propriétaire) et « Voir la boutique ». Paramètres reste dans le menu du compte.
- **PC inchangé** (barre latérale identique).

## À faire de votre côté
- `npm install` (si pas déjà fait pour `@napi-rs/canvas`) puis déploiement ; `npm run media:sync` si Cloudinary.
- Essayer une vente sur place réelle (retrait puis livraison) et vérifier : stock, encaissements, fiche Clients, PNG téléchargé.

## Aucune publicité pour une société de livraison (9 décembre 2026)
À la demande de la cliente, plus aucun nom de société de livraison sur le site : page Aide (le bloc « Qui livre ? » est supprimé, la note sur les frais reste), formulaire de commande (« Livraison à Abidjan : … »), CGV, politique de confidentialité (« le livreur ou le service de livraison que nous choisissons »), `llms.txt`. La constante `DELIVERY_PARTNER` n'existe plus. Les tests vérifient maintenant l'absence de ces noms. Les anciens cahiers des charges du dossier `docs/` citent encore ces noms (historique, non publié sur le site).
