-- 1. Facebook de la marque (fourni par la cliente le 30 novembre 2026), seulement si le réglage est vide :
--    une valeur déjà saisie dans Paramètres est conservée. Même valeur que src/content/brand-contacts.ts (un test vérifie qu'elles concordent).
UPDATE "StoreSettings"
SET "facebookUrl" = COALESCE(NULLIF(btrim("facebookUrl"), ''), 'https://www.facebook.com/profile.php?id=61573797842925')
WHERE "id" = 'singleton';

-- 2. Stock de départ : 30 exemplaires pour chacun des six soins vendus à l'unité (mêmes identifiants que src/content/catalogue.ts).
--    Seulement là où le stock n'est pas suivi (NULL) : un stock déjà saisi par la vendeuse n'est jamais écrasé.
--    Les duos et la gamme complète n'ont pas de stock à eux : leur disponibilité se calcule à partir des soins qu'ils réunissent.
UPDATE "Product"
SET "stock" = 30
WHERE "slug" IN ('mousse-kinky', 'elixir-wunter', 'slik', 'brume', 'fluffy-kinks', 'velvet')
  AND "stock" IS NULL;
