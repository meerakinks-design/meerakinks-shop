# Livraison du 8 décembre 2026 — sauvegardes, retours clients, emojis du classement

Trois lots, validés ensemble : **A** sauvegarde hebdomadaire par e-mail, **B** retours clients, **C** médailles du classement. Cette archive ne contient que les fichiers modifiés ou ajoutés (à copier par-dessus le projet).

## À faire pour mettre en ligne (dans cet ordre)
1. Copier les fichiers, puis `npm install` (aucune nouvelle dépendance), `npx prisma generate`, **`npx prisma migrate deploy`** (deux migrations : `20261208000000_backup_runs`, `20261208100000_feedback`).
2. Générer la clé : `npx tsx scripts/restore-backup.ts --generate-key`. La ranger dans le gestionnaire de mots de passe **et** dans Vercel (`BACKUP_ENCRYPTION_KEY`). Facultatif : `BACKUP_EMAIL_COPY_TO` (copie au développeur). `NEXT_PUBLIC_FEEDBACK_ENABLED` : actif par défaut, `0` pour couper.
3. `npm run lint && npx tsc --noEmit && npm test` : **voir « Ce qui n'a pas pu être exécuté ».**
4. Publier. Dans *Admin → Infrastructure*, cliquer **Sauvegarder maintenant** : un e-mail doit arriver avec un `.mkbk` et un `.xlsx`. Envoyer un avis de test depuis le site, vérifier l'alerte et la pastille « Retours clients », puis le supprimer.
5. **Tester une restauration réelle** du premier `.mkbk` dans un projet Neon jetable (`docs/SAUVEGARDES-NEON.md` §5 bis) avant d'en avoir besoin.
6. Vérifier que Vercel accepte la **deuxième tâche planifiée** (`vercel.json`, dimanche 03 h 30) sur l'offre Hobby.

## Ce qui n'a pas pu être exécuté ici (honnêtement)
Pas de réseau ni de dépendances installées dans l'environnement de travail : **`tsc`, `eslint`, `vitest` complet, `prisma generate/migrate`, un vrai envoi Resend et une vraie restauration n'ont pas été lancés.**
- Vérifié par exécution : le chiffrement, le format de sauvegarde, l'ordre de restauration, l'Excel (données), les e-mails (sauvegarde, alerte, avis, « livrée »), le schéma de validation des avis — 41 tests au total, tous verts.
- Écrits mais **jamais exécutés** : les tests de services, de routes, de composants et de notifications (ils demandent vitest + base simulée), le composant du formulaire, le rendu de la landing, l'écran admin, le script de restauration face à une vraie base.
- Les deux migrations SQL sont **écrites à la main** : si `prisma migrate dev` signale une différence, la corriger avant de publier.
- Attendez-vous à quelques petites corrections à la première compilation (types, imports) : c'est le premier passage sur du code jamais compilé.

## Écarts avec le plan
- **Emojis (C)** : emojis Unicode 🥇🥈🥉👑 (rendu Apple sur iPhone), et non les images Fluent 3D auto-hébergées : elles n'étaient pas téléchargeables depuis l'environnement. Aucune licence tierce à ajouter. Les rangs 4 et plus restent des numéros ; le rang est toujours annoncé en toutes lettres.
- **Retours (B)** : pas de route publique `GET /api/v1/feedback/summary` : la landing lit le résumé côté serveur (moins de surface exposée). Le résumé et les citations suivent la régénération de la page (5 minutes) ou la publication depuis le back-office.

## Points 🟡 à valider (textes et durées proposés)
Durée de conservation des coordonnées d'avis (90 jours après « traité », 24 mois sinon), seuil de 5 avis pour les étoiles, textes du formulaire (`src/content/feedback.ts`), paragraphes ajoutés à la politique de confidentialité, durée de garde des e-mails de sauvegarde (~30 jours, `docs/CONSERVATION-DONNEES.md`).

## À savoir
- L'**Excel hebdomadaire contient les coordonnées des clientes, non chiffré** (choix validé) : il vit dans les boîtes mail. Ne pas le transférer ; supprimer les anciens e-mails.
- Sans la clé `BACKUP_ENCRYPTION_KEY`, les fichiers `.mkbk` sont illisibles : elle doit exister **hors de Vercel**.
- Le fichier `.env` qui accompagnait l'archive d'origine n'est pas repris ici. Si ses valeurs ont circulé hors de votre contrôle, changez les mots de passe et clés concernés.
- Après une restauration, refaire les effacements de données demandés depuis la date de la sauvegarde.

## Fichiers
Détail par lot : `docs/SAUVEGARDES-NEON.md` §4 bis et §5 bis (A), `docs/RETOURS-CLIENTS.md` (B). Nouveaux tests : `tests/unit/backup*.test.ts`, `feedback*.test.ts(x)`, `notifications.feedback.test.ts`.
