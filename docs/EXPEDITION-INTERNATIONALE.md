# Expédition internationale : poids du colis, frais confirmés par la vendeuse

Décisions du 8 décembre 2026, mises en œuvre le 9–10 décembre 2026. Créé par AKATech Studio.

## En une phrase
Toute commande **hors de Côte d'Ivoire** (Afrique comme reste du monde) est enregistrée, puis la cliente est envoyée sur le **WhatsApp de la vendeuse** avec un message prérempli. La vendeuse **pèse le colis, confirme les frais exacts** dans le back-office, puis propose un moyen de paiement. Rien n'est payé en ligne et aucun frais n'est inventé.

## Ce que voit la cliente
| Moment | Affichage |
|---|---|
| Panier, ligne « Expédition » | **de 6 500 à 12 000 FCFA** (colis jusqu'à 1 kg) ou **à partir de 12 000 FCFA, selon le poids** (au-delà), avec le poids estimé du colis |
| Formulaire de commande | WhatsApp **et** e-mail obligatoires ; total affiché comme **fourchette indicative**, « à confirmer » ; pas de bouton de paiement en ligne |
| Après validation | commande enregistrée, puis **ouverture de WhatsApp** vers la vendeuse (message : référence, coordonnées, articles, poids estimé, fourchette, « frais et total à confirmer ») |
| Abidjan | le total est précédé de **« environ »** (les frais vont de 1 000 à 2 500 FCFA selon la commune) |
| Intérieur du pays | inchangé : 2 500 FCFA, paiement intégral avant expédition |

La fourchette est **indicative** : seul le montant saisi par la vendeuse fait foi. Les textes légaux, la FAQ, la page Aide, `llms.txt` et les zones du back-office disent la même chose (plus aucun « à partir de 6 000 FCFA »).

## Le poids du colis
- Calculé **par le serveur** à la commande (jamais envoyé par le navigateur), puis **enregistré sur la commande** (`Order.parcelWeightGrams`, en grammes).
- Poids d'un article : celui saisi dans la fiche produit du back-office (**Produits › Poids**) s'il existe, sinon l'estimation de `src/content/poids.ts`. Un duo ou la gamme complète pèse la somme de ses soins. **Un carton de 150 g** est ajouté une fois par colis.
- Estimations actuelles (colis, en grammes) : Mousse Kinky 380 (300 ml), Elixir Wunter 110, SLIK 290, Brume 250, Fluffy Kinks 190, Velvet 340. **Ce sont des estimations : à corriger avec une pesée réelle** (saisir le poids dans la fiche produit, il l'emporte toujours).
- Un article sans poids connu rend le colis **« à peser »** : on n'invente jamais un poids, et la fourchette générale (de 6 500 à 12 000 FCFA) est annoncée.
- Fichiers : `src/lib/shop/shipping-weight.ts` (calcul), `src/content/poids.ts` (estimations, carton, seuil de 1 kg), migration `20261209000000_parcel_weight`.

## Ce que fait la vendeuse
1. Elle reçoit l'e-mail (reçu joint) et le message WhatsApp de la cliente.
2. Elle ouvre la commande dans le back-office : elle voit **le pays, la ville, le poids du colis** et la fourchette indicative.
3. Section **« Frais d'expédition »** : elle saisit le montant confirmé (nombre entier de FCFA). Le **total se recalcule** aussitôt (aperçu avant validation).
4. Elle propose à la cliente un moyen de paiement sur WhatsApp (TapTap Send, par exemple) et encaisse comme d'habitude (paiements du back-office).

Règles côté serveur (`PUT /api/v1/admin/orders/{id}/delivery-fee`, `checkDeliveryFee`) :
- réservé aux commandes **internationales** ; refusé si la commande est **livrée ou annulée** ;
- montant entier, ≥ 0 et ≤ 1 000 000 FCFA ;
- on peut **corriger** les frais tant que la commande n'est pas livrée, **sans descendre sous ce qui a déjà été encaissé** (« Rembourse d'abord la différence ») ;
- le **reçu** de la commande (copie figée) est mis à jour avec les nouveaux montants ; le statut de paiement est recalculé ;
- l'**historique** garde une ligne « Frais d'expédition confirmés : … (avant : …). Total : … » et le **journal d'audit** une entrée `ORDER_FEE_SET`.

## Anciennes commandes
Les commandes internationales créées avant le 8 décembre portent encore 6 000 FCFA : elles continuent de s'afficher « à partir de 6 000 FCFA » (`LEGACY_INTERNATIONAL_MINIMUM`), sans rien modifier en base.

## Vente sur place (« Reçu »)
Pour une expédition à l'étranger saisie au comptoir, le reçu est établi avec le **minimum de la grille (6 500 FCFA)**, étiqueté « minimum » dans la liste des destinations. La vendeuse corrige ensuite les frais réels depuis la fiche de la commande (même formulaire « Frais d'expédition »).

## Réglages et limites connues
- Seuils et montants : `src/content/livraison.ts` (`DELIVERY_FEES`, `DELIVERY_FEE_MAX`, `internationalFeeBounds`) ; seuil de 1 kg dans `poids.ts`.
- La cliente **ne reçoit pas d'e-mail automatique** quand la vendeuse confirme les frais (la suite se passe sur WhatsApp). En ajouter un demanderait un nouveau type d'e-mail (migration d'énumération).
- La ligne d'historique d'un changement de frais utilise le type « paiement » avec la même valeur avant/après (pas de nouveau type : pas de migration d'énumération).
- `isOutsideAfrica` existe toujours dans le code mais n'est plus utilisé : la distinction Afrique / hors Afrique ne décide plus de rien.
- Le paiement en ligne SasPay est coupé pour **toute** commande internationale.

## À faire une fois en production
1. `npx prisma migrate deploy` (migration `20261209000000_parcel_weight` : une colonne facultative, rien n'est modifié ni supprimé).
2. Peser les six soins emballés et saisir les poids dans **Produits › Poids** (ou corriger `poids.ts`).
3. Vérifier la grille DHL de la vendeuse face à la fourchette annoncée (6 500 – 12 000 FCFA jusqu'à 1 kg).
