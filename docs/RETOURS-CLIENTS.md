# Retours clients (bouton « Avis »)

Ajouté le 8 décembre 2026. Les clientes donnent une note au site (obligatoire) et au service (facultatif), cochent des sujets à améliorer et peuvent écrire un message.

## Ce qui se passe
1. **Bouton « FB »** en bas à droite, au-dessus de WhatsApp. Il ouvre une fenêtre (formulaire accessible au clavier). Adresse `/?avis=CMD-XXXXXXXX` (lien du courriel « livrée ») : la fenêtre s'ouvre avec la référence remplie. La page de confirmation de commande propose aussi de donner son avis.
2. **Enregistrement** (`POST /api/v1/feedback`) : 5 avis par heure et par appareil (empreinte hachée, aucune adresse IP gardée), champ piège anti-robot, double envoi sans effet (clé d'envoi). Une référence de commande connue marque l'avis « cliente vérifiée » ; on ne dit jamais à l'internaute si la référence existait.
3. **Alerte à la vendeuse** par e-mail (boîte d'envoi, adresse de notification des paramètres) : notes, sujets, message ; sujet « ⚠️ » si une note est ≤ 2. **Jamais les coordonnées** de la cliente (elles restent dans le back-office).
4. **Back-office → Retours clients** (`/admin/retours`, groupe Ventes, pastille = nombre de « Nouveau ») : lire, marquer « traité », répondre (WhatsApp / e-mail), afficher une citation sur le site, supprimer. Filtres : statut, notes basses.
5. **Page d'accueil** : étoiles remplies **au proportionnel** de la moyenne, affichées **à partir de 5 avis** (`FEEDBACK_MIN_RATINGS_TO_SHOW`). La moyenne compte **toutes** les notes. Les citations apparaissent seulement si la cliente a coché l'accord ET que la vendeuse a cliqué « Afficher sur le site » (note ≥ 4). Pas de balisage « AggregateRating » pour les moteurs de recherche.

## Réglages
- `NEXT_PUBLIC_FEEDBACK_ENABLED=0` : bouton, invitations et route fermés (figé au build).
- Textes : `src/content/feedback.ts`. Sujets, seuils, durées : `src/lib/constants/feedback.ts`.
- 🟡 À valider : durées de conservation (90 jours après « traité », 24 mois sinon), seuil de 5 avis, formulations du formulaire et de la politique de confidentialité.

## Données et effacement
Voir `docs/CONSERVATION-DONNEES.md` §3 ter. Table `Feedback` incluse dans la sauvegarde hebdomadaire (feuille « Retours clients » de l'Excel, avec les coordonnées demandées pour une réponse).

## Mise en service
1. Appliquer les migrations : `npx prisma migrate deploy` (deux nouvelles : `20261208000000_backup_runs`, `20261208100000_feedback`). Ensuite `npx prisma generate`.
2. Publier, puis envoyer un avis de test depuis le site ; vérifier l'alerte, la pastille du menu, et supprimer l'avis de test.
