-- Expédition internationale (9 déc. 2026) : poids estimé du colis, calculé par le serveur à la commande (grammes, articles + carton).
-- Colonne facultative : les commandes déjà enregistrées gardent NULL (aucune donnée n'est modifiée ni supprimée).
ALTER TABLE "Order" ADD COLUMN "parcelWeightGrams" INTEGER;
