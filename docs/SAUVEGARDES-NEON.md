# Sauvegardes Neon — vérifier, tester, restaurer

Ce document couvre le point « Sauvegardes Neon » du cahier §10.2 : **vérifier la fenêtre de restauration du plan** et **tester une restauration**. Ce sont des opérations dans la console Neon : elles n'ont **pas** été exécutées (aucun accès à ton compte Neon depuis l'environnement de développement). Le script de contrôle (`scripts/verify-restore.ts`) est testé pour sa logique de comparaison, mais n'a jamais tourné contre une vraie base.

Les chiffres de Neon ci-dessous viennent de sa documentation consultée le 20/11/2026 ([fenêtre d'historique](https://neon.com/docs/introduction/restore-window), [restauration instantanée](https://neon.com/docs/postgres/backup-restore/branch-restore), [vue d'ensemble](https://neon.com/docs/guides/backup-restore)). Les offres changent : **relis la page avant de t'y fier**.

## 1. Vérifier la fenêtre de restauration

Console Neon → ton projet → **Settings** → réglage « History window » (la doc l'appelle aussi « Instant restore »). Le réglage vaut pour toutes les branches du projet.

| Offre Neon | Fenêtre par défaut | Maximum |
| --- | --- | --- |
| Free | 6 heures | 6 heures (historique plafonné à 1 Go) |
| Launch | 1 jour | 7 jours |
| Scale | 1 jour | 30 jours |

Ce que ça veut dire pour la boutique : **sur l'offre Free, une erreur découverte le lendemain matin n'est plus restaurable** avec la restauration instantanée. Une fois la boutique ouverte aux commandes, c'est à décider avec la cliente : passer à une offre avec une fenêtre de plusieurs jours, et/ou ajouter la sauvegarde hors Neon de la section 4.

À noter dans le tableau de suivi (section 6) : l'offre, la fenêtre réglée, la date de vérification.

## 2. Tester une restauration sans rien risquer

La restauration instantanée (« Restore from history ») **écrase les données actuelles** de la branche et coupe les connexions le temps de l'opération ; Neon garde l'état d'avant dans une branche de secours nommée `<branche>_old_<horodatage>`. Elle ne fonctionne que sur une **branche racine** (la branche de production en général), pas sur une branche enfant. **Ne t'entraîne donc pas dessus sur la production.**

Le test sûr passe par un **instantané (snapshot)** restauré **dans une nouvelle branche**, qu'on contrôle puis qu'on supprime :

1. **Enregistrer l'état de la production** (lecture seule, compteurs et dates, aucune donnée personnelle) :
   ```bash
   npm run db:verify-restore -- --url "<URL de connexion de la production>" --save etat-avant.json
   ```
2. Dans la console Neon, sur la branche de production : **créer un instantané manuel** (page *Backup & Restore*). Un instantané manuel est possible sur toutes les offres (limite : 1 sur Free).
3. **Restaurer cet instantané en plusieurs étapes**, ce qui crée une **nouvelle branche** à inspecter sans toucher à la production. Récupère l'URL de connexion de cette nouvelle branche.
4. **Comparer** :
   ```bash
   npm run db:verify-restore -- --url "<URL de la branche restaurée>" --compare etat-avant.json
   ```
   Attendu : « Identique » (si personne n'a commandé entre l'étape 1 et l'instantané ; sinon des différences s'expliquent par ces commandes, à vérifier à la main).
5. **Supprimer la branche de test** (et l'instantané s'il n'est plus utile, ce qui libère l'unique place de l'offre Free).
6. Noter le résultat dans le tableau de suivi.

Pour vérifier que l'historique « minute par minute » existe bien, tu peux aussi utiliser **Time Travel Assist** (requêtes en lecture seule à un instant passé, dans la fenêtre) : par exemple `SELECT COUNT(*) FROM "Order";` à une heure d'hier. Rien n'est modifié.

Si tu veux t'entraîner à une vraie restauration instantanée de bout en bout, fais-le dans un **projet Neon séparé et jetable** (recopié depuis la production avec `pg_dump`/`pg_restore`, section 4), jamais sur la production.

## 3. En cas d'incident réel (données effacées ou corrompues)

1. **Arrêter l'écriture** si possible (la commande en ligne s'éteint avec `NEXT_PUBLIC_CHECKOUT_ENABLED` vide puis un redéploiement) pour ne pas aggraver.
2. **Trouver l'heure juste avant l'incident** avec Time Travel Assist (rester dans la fenêtre !).
3. **Restore from history** sur la branche de production à cette heure. L'URL de connexion ne change pas : le site se reconnecte tout seul quand l'opération est finie.
4. **Contrôler** avec `scripts/verify-restore.ts` : compteurs et dernière commande cohérents avec ce que tu attends.
5. Les commandes passées **entre l'heure restaurée et l'incident** ne sont plus dans la base : elles sont dans la branche de secours `<branche>_old_<horodatage>`. Récupère-les à la main (ou rappelle les clientes par WhatsApp) avant de supprimer cette branche.
6. **Effacements sur demande** : si une demande d'effacement (page *Données clients*) date d'après l'heure restaurée, la fiche du client **réapparaît avec ses données**. Refais l'effacement (le numéro est dans la conversation de la demande). Note donc la date de chaque demande d'effacement, hors de la base.

## 4. Sauvegarde hors Neon (complément recommandé)

La restauration Neon dépend du compte Neon. Une copie indépendante protège aussi d'une erreur de compte ou de projet. Avec les outils PostgreSQL (`pg_dump`, `pg_restore`) et l'URL **directe** (`DIRECT_URL`, pas l'URL poolée) :

```bash
pg_dump "$DIRECT_URL" --format=custom --file="boutique-$(date +%F).dump"
# restauration dans une base vide :
pg_restore --no-owner --dbname="<URL de la base vide>" "boutique-AAAA-MM-JJ.dump"
```

Cette commande n'est **pas** testée ici. Deux précautions :
- le fichier contient les **données personnelles des clients** : chiffre-le, ne l'envoie pas par WhatsApp ni par email, garde-le sur un support protégé ;
- **durée de conservation des copies** : un client effacé sur demande reste présent dans une copie plus ancienne. Garde les copies peu de temps (par exemple 30 jours, à décider) et dis-le dans la politique de confidentialité si tu en fais.

## 4 bis. Sauvegarde automatique hebdomadaire par e-mail (en place)

Chaque **dimanche vers 03 h 30 (Abidjan)**, le site envoie un e-mail (Resend) à l'adresse de notification de la boutique, et en copie à `BACKUP_EMAIL_COPY_TO` si elle est renseignée. Deux pièces jointes :

| Fichier | Contenu | Usage |
| --- | --- | --- |
| `meera-kinks-sauvegarde-AAAA-MM-JJ.mkbk` | Toute la base (sauf sessions, compteurs anti-abus, visites), **chiffrée** (AES-256-GCM) | Restauration complète |
| `meera-kinks-donnees-AAAA-MM-JJ.xlsx` | Commandes, clientes **avec coordonnées**, produits, retours | Lecture par la vendeuse, **non chiffré** |

**Mise en place (une seule fois)**
1. `npx tsx scripts/restore-backup.ts --generate-key` : affiche une clé. La ranger dans le gestionnaire de mots de passe **et** dans Vercel (`BACKUP_ENCRYPTION_KEY`). Sans elle, les fichiers `.mkbk` sont illisibles. Ne jamais la mettre dans le code ni dans un e-mail.
2. Facultatif : `BACKUP_EMAIL_COPY_TO` = adresse du développeur (copie des e-mails).
3. Redéployer, puis ouvrir *Admin → Infrastructure* et cliquer **Sauvegarder maintenant** : un e-mail doit arriver avec les deux fichiers.

**Garde-fous**
- Le passage est noté dans *Infrastructure* (réussi, incomplet, e-mail refusé, échec). Un envoi n'est jamais présenté comme réussi s'il n'est pas parti.
- Base trop volumineuse (délai de 30 s ou fichiers > 25 Mo) : **aucun fichier partiel** n'est envoyé, un message d'alerte arrive à la place.
- Aucune sauvegarde réussie depuis **9 jours** : alerte par e-mail (au plus une par semaine), vérifiée par la tâche quotidienne.
- Le bouton manuel est limité à 3 par heure et réservé à la propriétaire.

**Limites à connaître**
- Les e-mails restent dans les boîtes de réception : le fichier Excel contient des **données personnelles en clair**. Ne pas le transférer, supprimer les anciens e-mails (voir `docs/CONSERVATION-DONNEES.md`).
- Une sauvegarde reçue avant un effacement sur demande contient encore la fiche effacée.
- Deuxième tâche planifiée (`vercel.json`) : à confirmer au premier déploiement que Vercel l'accepte sur l'offre Hobby (une exécution par jour maximum, précision d'une heure).

## 5. Ce qui n'est pas couvert

- Les **images** des produits sont sur Cloudinary, pas dans la base : elles ne sont pas restaurées par Neon.
- Les **emails déjà envoyés** par Resend et les **conversations WhatsApp** ne sont pas dans la base.

## 5 bis. Restaurer depuis un fichier `.mkbk`

À faire dans une base **neuve** (nouveau projet ou nouvelle branche Neon), jamais directement dans la production.

1. Créer la base neuve ; avec `DATABASE_URL` et `DIRECT_URL` pointant vers elle : `npx prisma migrate deploy`.
2. Vérifier le fichier sans rien écrire : `npx tsx scripts/restore-backup.ts --file <fichier>.mkbk --key "<clé>" --dry-run` (affiche les lignes par table).
3. Restaurer : `npx tsx scripts/restore-backup.ts --file <fichier>.mkbk --key "<clé>" --url "<URL de la base neuve>"`. Le script refuse une base non vide (sauf `--force`), demande de taper OUI, puis contrôle que chaque table a le bon nombre de lignes.
4. Pointer `DATABASE_URL` et `DIRECT_URL` de Vercel vers la base neuve, redéployer, **refaire les effacements demandés après la date de la sauvegarde**.

> **À tester une fois en vrai** (non exécuté lors du développement, faute de base disponible) : restaurer le premier `.mkbk` reçu dans un projet Neon jetable, avant d'en avoir besoin.

## 6. Tableau de suivi (à remplir)

| Date | Offre Neon | Fenêtre réglée | Test fait (oui/non) | Test de restauration d'un `.mkbk` (oui/non) | Résultat | Par qui |
| --- | --- | --- | --- | --- | --- | --- |
|  |  |  |  |  |  |  |
