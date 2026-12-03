# Surveillance des services : `/admin/infrastructure` (lot 4)

Page réservée au **compte propriétaire**. Elle montre ce que consomme le site chez ses quatre services gratuits, prévient par e-mail quand une limite approche, et garde un historique de 30 jours.

| Service | Ce qui est mesuré | D'où vient le chiffre |
| --- | --- | --- |
| Neon | taille de la base ; heures de calcul et transfert du mois | la base elle-même (`pg_database_size`) ; l'API Neon si `NEON_API_KEY` et `NEON_PROJECT_ID` existent |
| Cloudinary | crédits du mois (avec stockage, bande passante, transformations) | Admin API « usage » (les trois clés Cloudinary déjà utilisées pour les photos) |
| Vercel | transfert, requêtes CDN, appels de fonctions du mois | API de facturation si `VERCEL_TOKEN` existe, sinon **saisie manuelle datée** dans la carte |
| Resend | e-mails envoyés aujourd'hui et ce mois-ci, e-mails abandonnés | **comptés dans notre base** (Resend n'a pas d'API de consommation) |

Chaque chiffre porte son étiquette de source (API, Base, Comptage, Saisie) et sa date. Un service qui ne répond pas affiche l'état « Erreur du fournisseur » avec la raison : les trois autres cartes ne sont jamais bloquées.

## Niveaux et alertes

| Consommation | Niveau | Ce qui se passe |
| --- | --- | --- |
| 0 – 69 % | Normal | rien |
| 70 – 84 % | Attention | badge jaune + e-mail |
| 85 – 94 % | Avertissement | e-mail : préparer l'optimisation |
| 95 – 99 % | Critique | e-mail : intervention prioritaire |
| 100 % et plus | Limite atteinte | e-mail : plan d'action |

- Le niveau se calcule sur le pourcentage exact ; l'affichage arrondit vers le bas (69,9 % reste « Normal » et s'affiche 69 %).
- **Une alerte par niveau, par mesure et par mois** : clé `monitor:SERVICE:MESURE:NIVEAU:AAAA-MM`, unique en base (`ServiceAlert`). L'alerte et sa ligne d'e-mail naissent dans la même transaction. Si la consommation saute de 60 % à 97 %, un seul e-mail part (niveau Critique).
- L'e-mail passe par la boîte d'envoi existante (type `MONITOR_ALERT`) : mêmes reprises, même limite de tentatives. Il est envoyé à l'adresse de notification des paramètres de la boutique. **Sans adresse, aucune alerte n'est consommée** : elle partira dès qu'une adresse existera.
- Les mesures sans limite propre (stockage et bande passante Cloudinary, e-mails abandonnés) n'ont ni barre ni niveau.
- Une saisie manuelle d'un mois terminé, ou une mesure de plus de 48 h, est affichée « Mesure ancienne » et n'est plus qualifiée.

## Quand la collecte tourne

- **Chaque jour à 06:00 UTC** : `/api/cron/daily` enchaîne (1) la collecte, (2) l'envoi des e-mails en attente, (3) la rétention des données. Une étape en échec n'empêche pas les suivantes. Vercel Hobby n'autorise qu'un passage par jour, avec une précision d'environ une heure.
- **Bouton « Actualiser »** : une collecte immédiate, une seule par minute pour tous les comptes.
- **Si un jour la boutique passe au plan Pro** pour relancer les e-mails plus souvent (`*/10 * * * *`, voir ARBORESCENCE.md n° 020) : garder `/api/cron/daily` **une fois par jour** et ajouter à côté un cron `/api/cron/send-emails` à `*/10`. Ne pas mettre `/api/cron/daily` à `*/10` : la collecte interrogerait les fournisseurs toutes les dix minutes.
- **À la main** : `curl -H "Authorization: Bearer $CRON_SECRET" https://<site>/api/cron/daily`. Les routes `/api/cron/send-emails` et `/api/cron/retention` restent disponibles pour relancer une seule étape.
- L'état de chaque service et le dernier passage de la tâche quotidienne sont notés dans le journal d'audit (`MONITORING_COLLECTED`, `DAILY_JOB_RUN`) : c'est de là que la page les relit. Si la tâche n'est pas passée depuis 36 h, la page le dit.

## Changer une limite

Toutes les limites, les seuils et les durées sont dans `src/lib/constants/service-limits.ts`, chacune avec sa source et sa date de vérification (**2026-12-01**). Les fournisseurs changent leurs offres : relis leurs pages avant de te fier à un chiffre, et si la boutique passe à une offre payante, modifie la valeur **là**, nulle part ailleurs. Deux points à connaître :
- Neon Free : 1 Go de stockage d'après la FAQ du fournisseur (mise à jour le 2026-11-03) ; certaines pages anciennes indiquent encore 0,5 Go.
- Vercel Hobby est réservé à l'usage non commercial : la carte Vercel affiche un rappel tant que `VERCEL_PLAN` vaut `'hobby'`.

## Variables d'environnement (toutes facultatives, serveur seulement)

`NEON_API_KEY`, `NEON_PROJECT_ID`, `VERCEL_TOKEN`, `VERCEL_TEAM_ID`. Elles ne sont jamais renvoyées au navigateur ni écrites dans les journaux ; les messages d'erreur affichés ne contiennent ni clé, ni adresse appelée, ni corps de réponse.

## Limites connues

- Les messages du **formulaire de contact** partent directement chez Resend, sans ligne en base : le compteur d'e-mails ne les voit pas.
- Les heures de calcul Neon sont `compute_time_seconds ÷ 3 600` : à recouper avec la console Neon la première fois.
- Le rapprochement des lignes de l'API de facturation Vercel se fait sur le texte de la ligne (« Fast Data Transfer », « Edge/CDN Requests », « Function Invocations ») ; une ligne non reconnue est ignorée, jamais devinée.
- **Ni l'API Neon, ni l'API Cloudinary, ni l'API Vercel n'ont été appelées pour de vrai** pendant le développement (aucun accès réseau) : les lectures sont testées sur des réponses simulées. Première vérification à faire : cliquer sur « Actualiser » avec les vraies clés.

## Fichiers

`prisma/migrations/20261201020000_monitoring` · `src/lib/constants/service-limits.ts` · `src/lib/monitoring/{metrics,levels,format}.ts` · `src/server/services/monitoring/{types,http,neon,cloudinary,resend,vercel,index}.ts` · `src/server/services/{monitoring,daily-job}.service.ts` · `src/server/services/notifications.service.ts` et `email-templates.ts` (alerte `MONITOR_ALERT`) · `src/app/api/cron/daily/route.ts` · `src/app/api/v1/admin/monitoring/{refresh,usage}/route.ts` · `src/app/admin/(protege)/infrastructure/page.tsx` · `src/components/admin/infrastructure/*` · `vercel.json`.
