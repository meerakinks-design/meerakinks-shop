-- Quartiers par commune (sélecteur « Quartier » du formulaire de commande) + grille tarifaire du 5 décembre 2026.
-- Additive : un type, une table et une colonne nouveaux ; aucune commande existante n'est modifiée.
-- Idempotent pour les données : relancer ne crée aucun doublon.

CREATE TYPE "NeighborhoodSource" AS ENUM ('CATALOGUE', 'CUSTOMER');

CREATE TABLE "Neighborhood" (
    "id" TEXT NOT NULL,
    "zoneId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "source" "NeighborhoodSource" NOT NULL DEFAULT 'CATALOGUE',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "position" INTEGER NOT NULL DEFAULT 0,
    "timesTyped" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Neighborhood_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Neighborhood_zoneId_nameKey_key" ON "Neighborhood"("zoneId", "nameKey");
CREATE INDEX "Neighborhood_zoneId_isActive_idx" ON "Neighborhood"("zoneId", "isActive");
CREATE INDEX "Neighborhood_source_isActive_idx" ON "Neighborhood"("source", "isActive");

ALTER TABLE "Neighborhood" ADD CONSTRAINT "Neighborhood_zoneId_fkey" FOREIGN KEY ("zoneId") REFERENCES "DeliveryZone"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Le quartier choisi (ou la saisie « Autre » gardée) est lié à la commande ; l'adresse reste figée dans shippingAddress.
ALTER TABLE "Order" ADD COLUMN "neighborhoodId" TEXT;
CREATE INDEX "Order_neighborhoodId_idx" ON "Order"("neighborhoodId");
ALTER TABLE "Order" ADD CONSTRAINT "Order_neighborhoodId_fkey" FOREIGN KEY ("neighborhoodId") REFERENCES "Neighborhood"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Brodofoumé figure dans la grille tarifaire des communes : on l'ajoute à la suite des communes existantes.
INSERT INTO "DeliveryZone" ("id", "name", "type", "isActive", "position")
SELECT
  'zone-abidjan-' || lower(v."name"),
  v."name",
  'ABIDJAN'::"ZoneType",
  true,
  COALESCE((SELECT MAX("position") FROM "DeliveryZone" WHERE "type" = 'ABIDJAN'), -1) + 1
FROM (VALUES ('Brodofoumé')) AS v("name")
ON CONFLICT ("type", "name") DO NOTHING;

-- Williamsville et Abatta sont des quartiers (d'Adjamé et de Cocody), pas des communes : retirés de la liste des communes.
-- Une zone déjà utilisée par des commandes est seulement ARCHIVÉE (l'historique de ces commandes reste lisible), les autres sont supprimées.
DELETE FROM "DeliveryZone" z
WHERE z."type" = 'ABIDJAN' AND z."name" IN ('Williamsville', 'Abatta')
  AND NOT EXISTS (SELECT 1 FROM "Order" o WHERE o."deliveryZoneId" = z."id");
UPDATE "DeliveryZone" SET "isActive" = false WHERE "type" = 'ABIDJAN' AND "name" IN ('Williamsville', 'Abatta');

-- Liste de départ des quartiers (src/content/quartiers.ts) : 157 quartiers répartis sur 15 communes.
INSERT INTO "Neighborhood" ("id", "zoneId", "name", "nameKey", "source", "isActive", "position")
SELECT
  'nbh-' || md5(z."id" || ':' || v."nameKey"),
  z."id",
  v."name",
  v."nameKey",
  'CATALOGUE'::"NeighborhoodSource",
  true,
  v."position"
FROM (VALUES
  ('Abobo', 'Abadjin-Doumé', 'abadjin doume', 0),
  ('Abobo', 'Abobo', 'abobo', 1),
  ('Abobo', 'Abobo Baoulé', 'abobo baoule', 2),
  ('Abobo', 'Abobo Belle-Ville', 'abobo belle ville', 3),
  ('Abobo', 'Abobo Biabou', 'abobo biabou', 4),
  ('Abobo', 'Abobo derrière rail', 'abobo derriere rail', 5),
  ('Abobo', 'Abobo Djibi village', 'abobo djibi village', 6),
  ('Abobo', 'Abobo Doumé', 'abobo doume', 7),
  ('Abobo', 'Abobo mairie', 'abobo mairie', 8),
  ('Abobo', 'Abobo Sagbé derrière rail', 'abobo sagbe derriere rail', 9),
  ('Abobo', 'Abobo Té', 'abobo te', 10),
  ('Abobo', 'Aboboté', 'abobote', 11),
  ('Abobo', 'Académie', 'academie', 12),
  ('Abobo', 'Adiapo-Doumé', 'adiapo doume', 13),
  ('Abobo', 'Akeikoi', 'akeikoi', 14),
  ('Abobo', 'Djibi', 'djibi', 15),
  ('Abobo', 'Dokui', 'dokui', 16),
  ('Abobo', 'Godoumé', 'godoume', 17),
  ('Abobo', 'Oguédoumé', 'oguedoume', 18),
  ('Abobo', 'PK 18', 'pk 18', 19),
  ('Adjamé', 'Adjamé', 'adjame', 0),
  ('Adjamé', 'Adjamé 220', 'adjame 220', 1),
  ('Adjamé', 'Adjamé complexe', 'adjame complexe', 2),
  ('Adjamé', 'Adjamé Liberté', 'adjame liberte', 3),
  ('Adjamé', 'Adjamé sapeur-pompier', 'adjame sapeur pompier', 4),
  ('Adjamé', 'Agban', 'agban', 5),
  ('Adjamé', 'Bracodi', 'bracodi', 6),
  ('Adjamé', 'Fraternité Matin 220', 'fraternite matin 220', 7),
  ('Adjamé', 'Gare Nord', 'gare nord', 8),
  ('Adjamé', 'Gendarmerie', 'gendarmerie', 9),
  ('Adjamé', 'Liberté', 'liberte', 10),
  ('Adjamé', 'Niangon Adjamé', 'niangon adjame', 11),
  ('Adjamé', 'Université Abobo-Adjamé', 'universite abobo adjame', 12),
  ('Adjamé', 'Williamsville', 'williamsville', 13),
  ('Attécoubé', 'Attécoubé', 'attecoube', 0),
  ('Attécoubé', 'Banco', 'banco', 1),
  ('Attécoubé', 'Cité Fairmont', 'cite fairmont', 2),
  ('Attécoubé', 'Petit Banco', 'petit banco', 3),
  ('Cocody', '2 Plateaux et Vallon', '2 plateaux et vallon', 0),
  ('Cocody', 'Abatta', 'abatta', 1),
  ('Cocody', 'Abatta village', 'abatta village', 2),
  ('Cocody', 'Akouédo', 'akouedo', 3),
  ('Cocody', 'Angré 7e, 8e et 9e tranche', 'angre 7e 8e et 9e tranche', 4),
  ('Cocody', 'Angré 81/82', 'angre 81 82', 5),
  ('Cocody', 'Angré Château', 'angre chateau', 6),
  ('Cocody', 'Angré Djibi', 'angre djibi', 7),
  ('Cocody', 'Angré Djorobité 1 et 2', 'angre djorobite 1 et 2', 8),
  ('Cocody', 'Anono', 'anono', 9),
  ('Cocody', 'Attoban', 'attoban', 10),
  ('Cocody', 'Belle Côte', 'belle cote', 11),
  ('Cocody', 'Blokosso', 'blokosso', 12),
  ('Cocody', 'Bonoumin', 'bonoumin', 13),
  ('Cocody', 'Centre Blaukoss', 'centre blaukoss', 14),
  ('Cocody', 'CGK', 'cgk', 15),
  ('Cocody', 'CIAD', 'ciad', 16),
  ('Cocody', 'Cocody', 'cocody', 17),
  ('Cocody', 'Faya', 'faya', 18),
  ('Cocody', 'Golf', 'golf', 19),
  ('Cocody', 'Institut Pasteur', 'institut pasteur', 20),
  ('Cocody', 'Jules Verne', 'jules verne', 21),
  ('Cocody', 'Les deux-Plateaux', 'les deux plateaux', 22),
  ('Cocody', 'Mbadon', 'mbadon', 23),
  ('Cocody', 'Mpouto', 'mpouto', 24),
  ('Cocody', 'Palmeraie', 'palmeraie', 25),
  ('Cocody', 'Riviera 2', 'riviera 2', 26),
  ('Cocody', 'Riviera 3', 'riviera 3', 27),
  ('Cocody', 'Riviera 4', 'riviera 4', 28),
  ('Cocody', 'Synacassi 1', 'synacassi 1', 29),
  ('Koumassi', 'Ancien Koumassi', 'ancien koumassi', 0),
  ('Koumassi', 'Koumassi', 'koumassi', 1),
  ('Marcory', 'Anoumabo', 'anoumabo', 0),
  ('Marcory', 'Biétry', 'bietry', 1),
  ('Marcory', 'Marcory', 'marcory', 2),
  ('Marcory', 'Zone 3', 'zone 3', 3),
  ('Marcory', 'Zone 4', 'zone 4', 4),
  ('Plateau', 'Le Plateau', 'le plateau', 0),
  ('Plateau', 'Plateau', 'plateau', 1),
  ('Port-Bouët', 'Centre aéroport', 'centre aeroport', 0),
  ('Port-Bouët', 'Gonzagueville', 'gonzagueville', 1),
  ('Port-Bouët', 'Modeste', 'modeste', 2),
  ('Port-Bouët', 'Port-Bouët', 'port bouet', 3),
  ('Port-Bouët', 'Vridi', 'vridi', 4),
  ('Port-Bouët', 'Zone portuaire', 'zone portuaire', 5),
  ('Treichville', 'Treichville', 'treichville', 0),
  ('Yopougon', 'Abadjin-Kouté', 'abadjin koute', 0),
  ('Yopougon', 'Akoué Santé', 'akoue sante', 1),
  ('Yopougon', 'Akouèdo Attié', 'akouedo attie', 2),
  ('Yopougon', 'Ananeraie', 'ananeraie', 3),
  ('Yopougon', 'Anonkoua-Kouté', 'anonkoua koute', 4),
  ('Yopougon', 'Attiécoubé Diené', 'attiecoube diene', 5),
  ('Yopougon', 'Attiécoubé Nématoulaye', 'attiecoube nematoulaye', 6),
  ('Yopougon', 'Attiékoi', 'attiekoi', 7),
  ('Yopougon', 'Audoin Santé', 'audoin sante', 8),
  ('Yopougon', 'Azito', 'azito', 9),
  ('Yopougon', 'Bagnon', 'bagnon', 10),
  ('Yopougon', 'Batim 1/2/3', 'batim 1 2 3', 11),
  ('Yopougon', 'Béago', 'beago', 12),
  ('Yopougon', 'Bimbresso', 'bimbresso', 13),
  ('Yopougon', 'Bokonisso', 'bokonisso', 14),
  ('Yopougon', 'Centre social', 'centre social', 15),
  ('Yopougon', 'Cité Ado (Maca)', 'cite ado maca', 16),
  ('Yopougon', 'Cité Verte', 'cite verte', 17),
  ('Yopougon', 'Feh Kessé', 'feh kesse', 18),
  ('Yopougon', 'Iboville', 'iboville', 19),
  ('Yopougon', 'Issouffou', 'issouffou', 20),
  ('Yopougon', 'Jean-Folly', 'jean folly', 21),
  ('Yopougon', 'Kilomètre 17', 'kilometre 17', 22),
  ('Yopougon', 'Kouamé', 'kouame', 23),
  ('Yopougon', 'Kouassi Koffi', 'kouassi koffi', 24),
  ('Yopougon', 'Lokodjoro', 'lokodjoro', 25),
  ('Yopougon', 'Lubrafrique', 'lubrafrique', 26),
  ('Yopougon', 'Nguéssankro', 'nguessankro', 27),
  ('Yopougon', 'Niangon Attié', 'niangon attie', 28),
  ('Yopougon', 'Niangon-Lokoa', 'niangon lokoa', 29),
  ('Yopougon', 'Niangon Sud', 'niangon sud', 30),
  ('Yopougon', 'Saint-Pierre', 'saint pierre', 31),
  ('Yopougon', 'Samaké', 'samake', 32),
  ('Yopougon', 'Santé', 'sante', 33),
  ('Yopougon', 'Sicogi', 'sicogi', 34),
  ('Yopougon', 'Siporex', 'siporex', 35),
  ('Yopougon', 'Terminus 27', 'terminus 27', 36),
  ('Yopougon', 'Yaokro', 'yaokro', 37),
  ('Yopougon', 'Yopougon', 'yopougon', 38),
  ('Yopougon', 'Yopougon-Attié', 'yopougon attie', 39),
  ('Yopougon', 'Yopougon-Kouté', 'yopougon koute', 40),
  ('Yopougon', 'Yopougon Port-Bouet', 'yopougon port bouet', 41),
  ('Yopougon', 'Yopougon-Santé', 'yopougon sante', 42),
  ('Anyama', 'Agbayaté', 'agbayate', 0),
  ('Anyama', 'Anyama', 'anyama', 1),
  ('Anyama', 'Anyama Ahouabo', 'anyama ahouabo', 2),
  ('Anyama', 'Anyama-Azaguié', 'anyama azaguie', 3),
  ('Anyama', 'Azaguié', 'azaguie', 4),
  ('Anyama', 'Azaguié-Ahoua', 'azaguie ahoua', 5),
  ('Anyama', 'Azaguié Blida', 'azaguie blida', 6),
  ('Anyama', 'Azaguié Makouguié', 'azaguie makouguie', 7),
  ('Anyama', 'Ebimpe', 'ebimpe', 8),
  ('Anyama', 'Ebimpé-N’dotré', 'ebimpe n dotre', 9),
  ('Bingerville', 'Belle Aire', 'belle aire', 0),
  ('Bingerville', 'Bingerville', 'bingerville', 1),
  ('Bingerville', 'Bingerville village', 'bingerville village', 2),
  ('Songon', 'Songon', 'songon', 0),
  ('Songon', 'Songon-Agban', 'songon agban', 1),
  ('Songon', 'Songon-Agban Attié II', 'songon agban attie ii', 2),
  ('Songon', 'Songon-Dagbé', 'songon dagbe', 3),
  ('Songon', 'Songon Gare', 'songon gare', 4),
  ('Songon', 'Songon-Kassemblé', 'songon kassemble', 5),
  ('Songon', 'Songon-Mbratté', 'songon mbratte', 6),
  ('Songon', 'Songon-Té', 'songon te', 7),
  ('Brodofoumé', 'Brofodoumé', 'brofodoume', 0),
  ('Grand-Bassam', 'Adjouffou', 'adjouffou', 0),
  ('Grand-Bassam', 'Attingué', 'attingue', 1),
  ('Grand-Bassam', 'Azuretti', 'azuretti', 2),
  ('Grand-Bassam', 'Bassam', 'bassam', 3),
  ('Grand-Bassam', 'Bonoua', 'bonoua', 4),
  ('Grand-Bassam', 'France', 'france', 5),
  ('Grand-Bassam', 'Grand-Bassam', 'grand bassam', 6),
  ('Grand-Bassam', 'Mbonouan', 'mbonouan', 7)
) AS v("commune", "name", "nameKey", "position")
JOIN "DeliveryZone" z ON z."type" = 'ABIDJAN' AND z."name" = v."commune"
ON CONFLICT ("zoneId", "nameKey") DO NOTHING;
