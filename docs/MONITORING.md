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
- Les mesures sans limite propre (stockage et bande passante Cloudinary, e-mails abandonnés) n'ont ni anneau ni niveau.
- Une saisie manuelle d'un mois terminé, ou une mesure de plus de 48 h, est affichée « Mesure ancienne » et n'est plus qualifiée.

## Lecture de la page : diagrammes circulaires (4 décembre 2026)
La page se lit de haut en bas, du plus synthétique au plus détaillé :
1. **Bandeau d'état** : la liste des alertes à surveiller ; ou, quand il n'y en a aucune **et** qu'au moins une mesure récente existe, « Tout va bien » (jamais de rassurance sans mesure).
2. **Consommation actuelle** : un **anneau (Recharts) par mesure qui a une limite** (six aujourd'hui : base, calcul et transfert Neon, crédits Cloudinary, e-mails du jour et du mois Resend). Pourcentage au centre (arrondi vers le bas : 99,9 % s'affiche 99 %), couleur selon le niveau, et toujours écrits à côté : nom, valeur sur limite, niveau en toutes lettres. Anneau plein au-delà de 100 % (le vrai pourcentage reste écrit). Une mesure ancienne est grise et non qualifiée ; une mesure qui n'existe pas encore est un anneau vide, « — » et « Pas encore de mesure ». Légende des seuils sous les anneaux. Deux colonnes sur téléphone, trois puis six selon la **largeur de la carte** (le menu latéral en prend une part).
3. **Santé du site** : trois pastilles (vert / rouge) pour la base, la dernière collecte et la tâche quotidienne ; le texte de l'état reste écrit (et lu par les lecteurs d'écran).
4. **Une carte par service** : le détail (valeur, limite, pourcentage, niveau, source, date). Deux **répartitions en anneau** quand elles ont un sens : Cloudinary « Ce qui consomme les crédits » (1 crédit = 1 Go de stockage = 1 Go de bande passante = 1 000 transformations : une **estimation**, le chiffre officiel reste « Crédits utilisés ») et Resend « Fiabilité des envois ce mois-ci » (envoyés / abandonnés, taux de réussite arrondi vers le bas : jamais 100 % tant qu'un e-mail est abandonné). Pas de répartition si une des mesures manque, est ancienne ou si le total est nul.

Accessibilité : chaque anneau de consommation est un `role="meter"` (valeur et texte de la valeur), chaque répartition un `role="img"` avec sa phrase ; le dessin n'est jamais la seule source d'information, et les anneaux ne prennent pas le focus clavier.

Technique : le HTML du serveur contient un **anneau statique** (cercles et tirets, sans trigonométrie, mêmes dimensions que celui de Recharts) ; Recharts le remplace dès que la page est active et ajoute l'info-bulle des répartitions. Sans cela, Node et le navigateur n'arrondissent pas toujours le dernier chiffre des arcs pareil et React signale une différence d'hydratation en développement. Pas de case vide ni de saut de page au chargement, et l'anneau reste visible sans JavaScript. Aucune nouvelle dépendance (Recharts servait déjà à la courbe d'historique).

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

`prisma/migrations/20261201020000_monitoring` · `src/lib/constants/service-limits.ts` · `src/lib/monitoring/{metrics,levels,format,donut}.ts` · `src/components/admin/infrastructure/{UsageOverview,UsageDonut,SplitBlock,ServiceCard,UsageBar}.tsx` · `src/server/services/monitoring/{types,http,neon,cloudinary,resend,vercel,index}.ts` · `src/server/services/{monitoring,daily-job}.service.ts` · `src/server/services/notifications.service.ts` et `email-templates.ts` (alerte `MONITOR_ALERT`) · `src/app/api/cron/daily/route.ts` · `src/app/api/v1/admin/monitoring/{refresh,usage}/route.ts` · `src/app/admin/(protege)/infrastructure/page.tsx` · `src/components/admin/infrastructure/*` · `vercel.json`.
