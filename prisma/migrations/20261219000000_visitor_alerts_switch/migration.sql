-- Interrupteur « e-mails de nouvelle visite » (onglet Analytics, 19 déc. 2026). Allumé par défaut : rien ne change tant que la propriétaire ne l'éteint pas.
-- Colonne ajoutée avec une valeur par défaut : la ligne de paramètres existante passe à « allumé », aucune donnée n'est modifiée ni supprimée.
ALTER TABLE "StoreSettings" ADD COLUMN "visitorAlertsEnabled" BOOLEAN NOT NULL DEFAULT true;
