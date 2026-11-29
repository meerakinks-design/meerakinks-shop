-- Coordonnées officielles de Meëra Kinks (fournies par la cliente le 28 novembre 2026) :
-- WhatsApp de l'assistance client, e-mail, Instagram et TikTok (menu hamburger et pied de page).
-- On ne remplit que ce qui est vide (ou « À configurer » pour le numéro WhatsApp) : une valeur déjà saisie dans
-- Paramètres est conservée. Mêmes valeurs que src/content/brand-contacts.ts (un test vérifie qu'elles concordent).
UPDATE "StoreSettings"
SET
  "sellerWhatsApp" = CASE
    WHEN length(regexp_replace("sellerWhatsApp", '[^0-9]', '', 'g')) BETWEEN 8 AND 15 THEN "sellerWhatsApp"
    ELSE '+225 05 54 12 27 05'
  END,
  "contactEmail" = COALESCE(NULLIF(btrim("contactEmail"), ''), 'meerakinks@gmail.com'),
  "instagramUrl" = COALESCE(NULLIF(btrim("instagramUrl"), ''), 'https://www.instagram.com/meerakinks'),
  "tiktokUrl" = COALESCE(NULLIF(btrim("tiktokUrl"), ''), 'https://www.tiktok.com/@meerakinks')
WHERE "id" = 'singleton';
