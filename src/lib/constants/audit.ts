// Actions inscrites au journal d'audit du back-office (table AdminAuditLog). Liste fermée : une action inconnue ne
// s'enregistre pas. Le journal ne contient jamais de donnée personnelle d'un client.

export const AUDIT_ACTIONS = [
  'ADMIN_PASSWORD_CHANGED', // changement de mot de passe (les autres sessions sont révoquées)
  'CUSTOMER_ANONYMIZED', // effacement d'un client sur demande (details : identifiant de la fiche, nombre de commandes)
  'RETENTION_PURGE', // purge planifiée de fin de conservation (details : nombre de clients anonymisés)
  'ORDERS_EXPORTED', // export Excel ou CSV des commandes (details : format, filtres, nombre de lignes)
  'ORDER_CANCELLED', // annulation d'une commande (details : référence, stock restitué, montant à rembourser)
  'ORDER_PAYMENT_RECORDED', // encaissement ou remboursement saisi (details : référence, type, mode, montant)
  'CATALOGUE_PATCH_APPLIED', // retouche du catalogue appliquée au déploiement (details : identifiant de la retouche, produits réalignés) ; sert de marque « déjà faite »
  'ORDER_WALK_IN_CREATED', // vente sur place saisie dans l'onglet « Reçu » (details : référence, nombre de lignes, total, montant encaissé, livraison oui ou non)
  'ORDER_PAYMENT_VOIDED', // paiement annulé pour erreur de saisie (details : référence, type, montant)
  'ONLINE_PAYMENT_RECEIVED', // paiement en ligne vérifié et enregistré par le système (details : référence, type, montant, identifiant de transaction)
  'ONLINE_PAYMENT_REVIEW', // paiement en ligne reçu mais NON enregistré, à trancher par la vendeuse (details : référence, motif, identifiant de transaction)
  'ORDER_FEE_SET', // frais d'expédition INTERNATIONAL confirmés par la vendeuse (details : référence, ancien montant, nouveau montant) ; avant le 9 déc. 2026, frais saisis à la main pour toutes les zones
  'SETTINGS_UPDATED', // paramètres de la boutique modifiés (details : noms des champs changés, jamais leurs valeurs)
  'EMAIL_REQUEUED', // email abandonné relancé depuis la fiche commande (details : référence, type)
  'MONITORING_COLLECTED', // collecte de la surveillance des services (details : déclencheur, état et motif de chaque service, alertes créées)
  'MONITORING_USAGE_RECORDED', // consommation saisie à la main (details : service, métrique, valeur)
  'CANCELLED_ORDERS_DELETED', // corbeille : commandes annulées supprimées pour de bon (details : nombre supprimé, nombre gardé car encore de l'argent encaissé)
  'CUSTOMERS_DELETED', // corbeille : clients sans aucune commande supprimés (details : nombre)
  'DAILY_JOB_RUN', // passage de la tâche planifiée quotidienne (details : état de chaque étape)
  'PROMOTION_CREATED', // promotion lancée ou programmée (details : identifiant, nom, pourcentage, portée, début, fin)
  'PROMOTION_UPDATED', // nom, texte du bandeau ou date de fin d'une promotion modifiés (details : identifiant, champs changés)
  'PROMOTION_STOPPED', // promotion arrêtée à la main (details : identifiant, nom)
  'SUBSCRIBER_DELETED', // abonnée à la newsletter supprimée définitivement (details : identifiant, jamais l'adresse)
  'SUBSCRIBERS_EXPORTED', // export CSV des abonnées (details : nombre de lignes)
  'CAMPAIGN_CANCELLED', // campagne d'annonce annulée (details : identifiant de la campagne)
  'SMASH_PLAYER_HIDDEN', // classement du mini-jeu : joueur masqué ou ré-affiché (details : identifiant du joueur, masqué ou non ; jamais le pseudo)
  'BACKUP_RUN', // sauvegarde lancée à la main depuis la page Infrastructure (details : état, taille, nombre d'e-mails partis ; jamais le contenu)
  'FEEDBACK_PUBLISHED', // retour client affiché sur le site, ou retiré de l'affichage (details : identifiant, publié ou non ; jamais le texte)
  'FEEDBACK_DELETED', // retour client supprimé définitivement (details : identifiant)
  'ANALYTICS_EXPORTED', // export Excel ou CSV des statistiques de visites (details : période, format, nombre de visiteurs et d'événements ; jamais le contenu)
  'VISITOR_ALERTS_TOGGLED', // interrupteur des e-mails « Nouvelle visite » (details : allumé ou éteint, nombre d'envois en attente annulés)
  'SMASH_PLAYER_DELETED', // classement du mini-jeu : joueur et parties supprimés par la modération (details : identifiant du joueur)
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

/** Seules des valeurs simples sont admises : impossible d'y glisser un objet client entier. */
export type AuditDetails = Record<string, string | number | boolean | null>;
