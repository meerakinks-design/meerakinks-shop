-- Trois zones de livraison ajoutées à « Abidjan » : Grand-Bassam, Williamsville, Abatta.
-- Idempotent : une zone déjà présente (même nom) est laissée telle quelle, et les positions existantes ne bougent pas.
INSERT INTO "DeliveryZone" ("id", "name", "type", "isActive", "position")
SELECT
  'zone-abidjan-' || lower(v."name"),
  v."name",
  'ABIDJAN'::"ZoneType",
  true,
  COALESCE((SELECT MAX("position") FROM "DeliveryZone" WHERE "type" = 'ABIDJAN'), -1) + v."rank"
FROM (VALUES ('Grand-Bassam', 1), ('Williamsville', 2), ('Abatta', 3)) AS v("name", "rank")
ON CONFLICT ("type", "name") DO NOTHING;
