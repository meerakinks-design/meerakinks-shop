-- Prix barrés des offres (dossier produit v1.1, page 3) : ancien prix = somme des prix des soins achetés séparément,
-- prix réel = prix promotionnel. Le client paie `salePrice ?? price` : le prix payé ne change donc JAMAIS ici.
--
-- On ne touche qu'une offre qui n'a PAS encore de prix promotionnel et dont le prix actuel est inférieur à l'ancien prix
-- du dossier (base installée avec une ancienne version du catalogue, où le duo n'était enregistré qu'au prix réel) :
-- le prix actuel devient le prix promotionnel, l'ancien prix du dossier devient le prix normal.
-- Une offre déjà configurée (prix promotionnel présent) ou modifiée par la vendeuse au-delà du dossier est laissée telle quelle.
-- Relançable sans effet : après la première exécution, « salePrice » n'est plus nul.
UPDATE "Product" SET "salePrice" = "price", "price" = 10500 WHERE "slug" = 'duo-jaune'            AND "salePrice" IS NULL AND "price" < 10500;
UPDATE "Product" SET "salePrice" = "price", "price" = 12000 WHERE "slug" = 'duo-orange'           AND "salePrice" IS NULL AND "price" < 12000;
UPDATE "Product" SET "salePrice" = "price", "price" = 12000 WHERE "slug" = 'duo-marron'           AND "salePrice" IS NULL AND "price" < 12000;
UPDATE "Product" SET "salePrice" = "price", "price" = 34500 WHERE "slug" = 'gamme-kinks-complete' AND "salePrice" IS NULL AND "price" < 34500;
