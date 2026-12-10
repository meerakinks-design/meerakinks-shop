# Conservation des données clients et suppression sur demande

Point du cahier §10.2 « Politique de conservation des données clients et procédure de suppression sur demande (une commande figée ne doit pas casser l'historique) ».

> ⚠️ La **durée** (36 mois après la dernière commande) est une **valeur proposée 🟡**, pas une règle juridique : la durée de conservation est une question ❓ ouverte du cahier. Ce document n'est pas un avis juridique ; à faire valider par la cliente et un professionnel (cahier §14.2).

## Principe : on anonymise, on ne supprime pas

Une commande figée garde ses montants, ses articles et ses dates : la comptabilité et l'historique ne cassent jamais. L'effacement ne retire que ce qui permet d'identifier une personne.

| Donnée | Après effacement |
| --- | --- |
| Fiche client : prénom, nom | « Client » / « anonymisé » |
| Fiche client : téléphone | `anon-<identifiant de la fiche>` (unique, ne correspond à aucun numéro) |
| Fiche client : email | vide |
| Commande : adresse de livraison | « Adresse supprimée » |
| Commande : message du client, note interne | vides |
| Reçu (contenu figé) : client et adresse | remplacés ; montants, lignes et dates conservés |
| Emails adressés au client (confirmation, changement de statut) | supprimés |
| Inscription à la newsletter de la même adresse e-mail (et ses envois) | **supprimée** (suppression définitive) |
| Paiements et historique de statut : notes libres | vides (le motif d'annulation d'un paiement reste) |
| **Conservé** : commune/ville/pays, zone, montants, articles, dates, statuts, références de commande | oui |

Les commandes ne sont **jamais supprimées**. Seule une fiche sans commande ouverte peut être effacée : une commande qui n'est ni **livrée** ni **annulée** bloque l'effacement (409, message clair).

## 1. Suppression sur demande (propriétaire)

Back-office → **Données clients** (visible du compte propriétaire seulement) : saisir le numéro donné en commandant, cocher la confirmation, valider. L'opération est atomique (tout ou rien), répétable sans effet (une fiche déjà effacée n'est pas retouchée) et journalisée sans donnée personnelle (`CUSTOMER_ANONYMIZED` : identifiant de fiche et nombre de commandes).

API : `POST /api/v1/admin/customers/anonymize` avec `{ "phone": "...", "phoneDialCode": "225", "confirm": true }`. Sans `confirm: true`, rien n'est effacé.

## 2. Effacement automatique (fermé par défaut)

Une étape de la tâche quotidienne unique (`/api/cron/daily`, 06:00 UTC, déclarée dans `vercel.json`, voir `docs/MONITORING.md`) :
- **toujours** : supprime les empreintes anti-abus expirées (adresse IP et téléphone hachés) ;
- **seulement si `RETENTION_PURGE_ENABLED=1`** : anonymise par lot de 50 les clients dont la **dernière commande** a plus de `CUSTOMER_RETENTION_MONTHS` mois (36) et qui n'ont **aucune commande ouverte**. Les clients restants sont traités le lendemain.

Pour **activer** : valider la durée avec la cliente et un professionnel, ajuster `CUSTOMER_RETENTION_MONTHS` dans `src/lib/constants/retention.ts` si besoin (la politique de confidentialité et la page *Données clients* lisent la même valeur), puis définir `RETENTION_PURGE_ENABLED=1` sur Vercel et redéployer.

Lancement à la main (par exemple pour un premier essai) :
```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://<ton-site>/api/cron/retention
```
(`/api/cron/retention` reste disponible pour lancer cette seule étape.) Elle purge aussi les relevés et alertes de surveillance de plus de 400 jours : ce sont des compteurs, sans donnée personnelle.
La réponse indique le nombre de clients anonymisés, ignorés, en échec et restants. Chaque passage qui efface quelque chose est journalisé (`RETENTION_PURGE`).

Vercel (offre Hobby) : la tâche s'exécute une fois par jour, avec une précision d'environ ±59 minutes.

### Cookies de consentement (lot 3)

- **Deux cookies, un par catégorie** : `boutique_consent` (mesure d'audience, inchangé) et `boutique_consent_prefs` (préférences : devise et langue). Chacun est gardé `CONSENT_COOKIE_DAYS` (180) jours et ne contient que « granted » ou « denied ». Ils sont **nécessaires** : sans eux, le site ne pourrait pas retenir le choix.
- **Préférences refusées** : la devise (`boutique_devise`), le repère « pays déjà vérifié » (stockage de l'onglet) et la langue (`googtrans`, effacée sous tous ses domaines) sont **effacés**, et rien n'est réécrit ; la devise et la langue ne valent alors que pour la visite en cours. Google Traduction n'est pas chargé.
- **Visiteur d'avant la mise à jour** (préférences « jamais interrogées ») : la devise et la langue qu'il avait lui-même choisies sont conservées ; rien de nouveau n'est écrit tant qu'il n'a pas activé les préférences. La bannière n'est pas rejouée.
- **Mesure d'audience refusée** : comme avant, les identifiants d'analytique sont effacés ; les préférences ne sont pas touchées.

### Newsletter (lot 2)

- **Inscription en attente** (jamais confirmée) : supprimée par la tâche quotidienne au bout de `PENDING_PURGE_DAYS` (7) jours, sans condition (`src/lib/constants/newsletter.ts`). La tâche des e-mails (`/api/cron/send-emails`) fait aussi ce nettoyage.
- **Inscription active** : gardée tant que la personne reste inscrite. **Désinscrite** : seule l'adresse est gardée, marquée « désinscrite », pour ne plus jamais lui écrire (liste d'opposition).
- **Suppression sur demande** : Back-office → **Abonnées** → « Supprimer définitivement » (l'adresse et ses envois disparaissent ; le journal garde l'identifiant, jamais l'adresse). L'anonymisation d'un client supprime aussi l'inscription de son adresse e-mail.
- **Preuve du consentement** : chaque inscription garde la date et la **version du texte** acceptée (`NEWSLETTER_CONSENT_VERSION`). Changer la phrase de la case ou les engagements : changer cette version.
- **Export CSV** des abonnées : réservé au compte propriétaire, journalisé (`SUBSCRIBERS_EXPORTED`).

## 3. Ce que cette procédure ne couvre pas

- **Sauvegardes par e-mail (hebdomadaires)** : chaque dimanche, la boutique (et le développeur si `BACKUP_EMAIL_COPY_TO` est renseignée) reçoit un fichier chiffré et un Excel **avec coordonnées des clientes, non chiffré**. Ces e-mails restent dans les boîtes de réception : **supprimer ceux de plus de ~30 jours 🟡 (durée à valider)**. Une cliente effacée sur demande figure encore dans les e-mails antérieurs. Voir `docs/SAUVEGARDES-NEON.md` §4 bis.
- **Sauvegardes** : une copie antérieure contient encore les données effacées. Voir `docs/SAUVEGARDES-NEON.md` (durée de conservation des copies, effacements à refaire après une restauration).
- **WhatsApp** : les conversations avec la cliente sont sur le téléphone de la vendeuse, hors du site.
- **Resend** : le prestataire d'emails garde ses propres journaux d'envoi, selon son offre. À vérifier dans son tableau de bord.
- **Hébergeur** : les journaux techniques de Vercel suivent sa propre politique.
- **Reçus déjà téléchargés** par le client : copies sur son appareil.

## 3 bis. Mini-jeu : pseudo et classement

Données **sans lien avec les clients ni les commandes** (aucune clé commune). Le pseudo et le meilleur résultat sont gardés **24 mois après la dernière partie** ; le détail des parties **180 jours** ; une partie annoncée mais jamais terminée **48 heures** (`SMASH_RETENTION`). La tâche quotidienne s'en charge (`purgeSmashData`, dans l'étape « conservation » : son compte rendu figure dans le détail de l'étape). Le joueur peut tout supprimer à tout moment depuis le jeu ; la propriétaire peut supprimer un joueur depuis `/admin/classement` (journalisé). Voir `docs/JEU-CLASSEMENT.md`.

## 3 ter. Retours clients (bouton « Avis »)

Table `Feedback` : notes (site, service), sujets, message, et — **seulement si la cliente les a donnés pour cet usage** — e-mail ou téléphone (« on me répond »), prénom (accord d'affichage). Aucune adresse IP (la limite d'envois utilise une empreinte hachée).

- **Coordonnées** (e-mail, téléphone) : effacées **90 jours après « traité »** et au plus tard **24 mois après réception** pour un avis jamais traité 🟡 (durées à valider, `FEEDBACK_RETENTION`). La tâche quotidienne s'en charge (étape « conservation »). Les notes et le message restent, sans coordonnées.
- **Affichage sur le site** : jamais sans l'accord de la cliente ET la validation de la vendeuse (`/admin/retours`, bouton « Afficher sur le site »). Retirer = un clic ; supprimer un retour le retire aussi de la moyenne.
- **Effacement d'une cliente** (§1) : les retours rattachés à sa fiche (référence de commande saisie) perdent coordonnées, prénom et message, et sont retirés de l'affichage ; leurs notes restent dans la moyenne.
- **Alerte e-mail à la vendeuse** : contient les notes et le message, **jamais** les coordonnées (elles restent dans le back-office).
- Interrupteur : `NEXT_PUBLIC_FEEDBACK_ENABLED=0` masque le bouton et ferme l'envoi.

## 4. À faire valider (professionnel)

Durée de conservation ; base juridique et obligations comptables locales sur les pièces de vente ; déclaration éventuelle auprès de l'autorité de protection des données ; texte de la politique de confidentialité (`src/content/privacy.ts`, marquée « provisoire » tant que `PRIVACY_TEXTS_VALIDATED` vaut `false` dans `src/content/legal-status.ts`).
