# Paiement en ligne : SasPay (boutique-10)

**Facultatif et réversible.** Sans `SASPAY_API_KEY` **et** `SASPAY_WEBHOOK_SECRET`, rien ne change : la commande se règle comme avant (Wave, selon les indications de la vendeuse), les textes validés ne bougent pas. Pour revenir en arrière après un essai : `SASPAY_ENABLED=0` (ou retirer la clé) et redéployer. Les paiements déjà enregistrés restent dans le registre.

## Comment ça marche

1. Sur la confirmation de commande, un bloc **« Payer en ligne »** propose : à **Abidjan** l'acompte (2 000 FCFA, ou moins si le total est plus bas) ; **ailleurs** le reste à payer (paiement intégral). Le **montant est recalculé par le serveur** à partir de la commande enregistrée : le navigateur n'envoie que la référence.
2. Le serveur ouvre une **session de paiement hébergée** chez SasPay (`POST /checkout-sessions/`, montant en chaîne `"2000.00"`, devise `XOF`, référence de commande et identifiant de tentative en `metadata`) puis redirige la cliente vers la page sécurisée de SasPay. Une session déjà ouverte pour le même montant est reprise (un double clic n'en crée pas deux).
3. SasPay prévient le site par **webhook signé** (`POST /api/v1/webhooks/saspay`). Le site **vérifie la signature** (HMAC SHA-256 sur le corps brut, âge ≤ 300 s), puis **redemande le statut réel** (`GET /payments/{id}/verify/`). Seul un paiement `SUCCESS`, en `XOF`, du bon montant et rattaché à **une de nos tentatives** est inscrit au registre (`Payment`, mode **En ligne**, `providerRef` unique : un rejeu ne crée jamais de doublon). Le statut de paiement de la commande est recalculé, l'historique et le journal d'audit sont écrits, la cliente reçoit un e-mail « Paiement reçu » (si elle a laissé un e-mail) et la vendeuse une alerte.
4. Au retour sur le site (`?paiement=retour`), la page affiche **« Nous vérifions votre paiement… »** et interroge le serveur toutes les 5 s (2 minutes au plus). **Elle n'écrit jamais « payé » sur la seule redirection.**

### Ce qui n'est jamais enregistré tout seul : « à vérifier »
Si l'argent est arrivé mais que quelque chose cloche, rien n'est crédité : la tentative passe en **« à vérifier »**, la fiche commande affiche un encadré rouge dans « Paiements » avec le motif, et la vendeuse reçoit un e-mail. Cas : montant différent de celui attendu, devise autre que le FCFA, commande annulée entre-temps, commande déjà réglée par ailleurs, **second paiement** pour la même tentative (doublon). La vendeuse vérifie dans SasPay, puis enregistre le paiement à la main ou rembourse depuis SasPay.

## Mise en route (sandbox d'abord)

1. **SasPay → Développeur → clés API** : créer une clé `SANDBOX` (préfixe `sk_test_`) avec le scope **`PAYIN`** (le plus restreint suffit : encaisser). La clé complète n'est montrée **qu'une fois**.
2. **SasPay → Développeur → Webhooks → Ajouter** (la création de webhooks se fait **uniquement depuis le tableau de bord**, pas par l'API) :
   - URL : `https://<adresse-du-site>/api/v1/webhooks/saspay` ;
   - secret de signature : en générer un (`openssl rand -hex 32`) et le coller **ici et dans Vercel** (laisser vide = valeur générée, affichée une seule fois) ;
   - événements : `transaction.success`, `transaction.failed`, `webhook.test`.
3. **Vercel → Settings → Environment Variables** (voir `.env.example`) : `SASPAY_API_KEY`, `SASPAY_WEBHOOK_SECRET`, et `SASPAY_FEE_MODE` (voir plus bas). **`NEXT_PUBLIC_SITE_URL` doit être renseignée** (adresse de retour après paiement). Redéployer.
4. **Migration** : `npx prisma migrate deploy` (migration `20261204000000_online_payments` : mode « En ligne », deux types d'e-mail, table `PaymentAttempt`).
5. Dans SasPay, envoyer l'événement **`webhook.test`** : la réponse doit être `200` et les journaux Vercel doivent contenir `saspay.webhook.processed` avec `outcome: ignored`.

### Essai complet en sandbox (à faire avant `sk_live_`)
- Commande à Abidjan → **Payer 2 000 FCFA** → payer dans le sandbox → retour sur la page : « Nous vérifions… » puis « Paiement reçu : 2 000 FCFA ».
- Back-office : la ligne **Acompte · En ligne**, statut **Acompte reçu**, historique, e-mails reçus.
- Renvoyer le même événement depuis SasPay : **aucun** second paiement.
- Annuler une commande puis payer sa session ouverte : l'encadré **« à vérifier »** apparaît, rien n'est crédité.
- Seulement ensuite : clé `sk_live_`, nouveau webhook en mode LIVE (son propre secret), un vrai paiement de petit montant.

### À calibrer au premier essai (non vérifié ici)
La spécification ne détaille pas le contenu exact de `data` dans les webhooks ni le lien entre session et paiement. Le rattachement lit donc plusieurs endroits plausibles (`metadata`, session, libellé) et **ne crédite que si le montant attendu correspond**. Si un paiement sandbox n'est pas crédité, chercher **`saspay.webhook.unmatched`** dans les journaux Vercel : la ligne liste les **noms** des champs reçus (jamais leurs valeurs). Envoyer ces noms suffit à ajuster `extractHints` dans `src/lib/shop/online-payment.ts`.

## Frais SasPay : à décider avec la vendeuse
`SASPAY_FEE_MODE` :
- `DEDUCTED` (**par défaut**) : la cliente paie **exactement** le montant affiché ; les frais sont prélevés sur ce que reçoit la vendeuse. Le registre note le montant de la commande ; le **net reçu** est écrit dans la note du paiement quand il diffère.
- `ADD_ON` : les frais s'**ajoutent** au prix payé par la cliente.

## Sécurité
Clé API et secret du webhook : variables d'environnement serveur uniquement, jamais envoyées au navigateur, jamais journalisées. Signature comparée en temps constant sur les octets reçus ; anti-rejeu 300 s ; corps limité à 64 Ko ; montant toujours calculé côté serveur ; vérification auprès de SasPay avant tout enregistrement ; lien de paiement accepté seulement en `https` ; frein par adresse IP et par commande sur l'ouverture de paiement. La clé `sk_live_` ne doit jamais être collée dans une conversation, un zip ou Git.

## Règles qui évoluent (à valider)
- **RM-10** (« jamais « payé » sans paiement saisi par la vendeuse ») : un paiement peut maintenant aussi être enregistré **par le système**, mais seulement après vérification auprès du prestataire (voir ci-dessus). Quand le paiement en ligne est inactif, la règle est inchangée.
- **Textes validés** (`content/livraison.ts`) : deux phrases modifiées le 4 décembre 2026 (« hors d'Abidjan » précisé : ailleurs en Côte d'Ivoire / hors Côte d'Ivoire ; TapTapSend ajouté pour les paiements depuis l'étranger), reprises aussi dans la FAQ, les conditions (§ 6), la page Aide (livraison internationale), la politique de confidentialité et `llms.txt` ; l'annexe B du cahier des charges n'est pas encore mise à jour. Les nouveaux textes sont dans `content/paiement-en-ligne.ts`. Le texte « le paiement s'effectue par Wave (ou par TapTapSend depuis l'étranger) au numéro communiqué par notre équipe » reste affiché à côté du bloc « Payer en ligne » : à reformuler si la vendeuse choisit le paiement en ligne comme voie principale.
- **Reçu « paiement reçu »** (5 décembre 2026) : une fois le paiement en ligne VÉRIFIÉ et enregistré, le reçu de la page de confirmation se redessine (tampon vert « PAIEMENT REÇU », ligne « Paiement reçu », « Reste à régler ») et se télécharge une fois tout seul au retour du paiement (`recu-CMD-….-paye.png`). Il ne change jamais sur la seule redirection, ni quand un paiement est « à vérifier ». Le premier reçu (« PAIEMENT EN ATTENTE ») reste celui de l'enregistrement de la commande. Le reçu est dessiné dans le navigateur : l'e-mail « Paiement reçu » ne le joint pas.
- **E-mail client absent** : SasPay exige un e-mail ; à défaut, celui de contact de la boutique est transmis (la cliente « WhatsApp » n'en laisse pas toujours).

## Pas fait (volontairement)
- **Expiration des commandes non payées** (stock réservé dès la commande) : à décider avec la vendeuse.
- **Rapprochement automatique** d'un paiement dont le webhook se perd : la vendeuse le voit dans SasPay et l'enregistre à la main.
- **E-mail au client quand la vendeuse saisit un paiement à la main** (flux Wave) : non ajouté, le flux manuel est inchangé.

## Fichiers
`prisma/schema.prisma` + migration `20261204000000_online_payments` · `src/lib/shop/online-payment.ts` (règles pures) · `src/server/integrations/saspay.ts` (configuration, signature, appels) · `src/server/services/online-payments.service.ts` (ouverture, webhook, enregistrement) · `src/app/api/v1/orders/[ref]/pay/route.ts` · `src/app/api/v1/webhooks/saspay/route.ts` · `src/components/shop/PayOnline.tsx` · `src/content/paiement-en-ligne.ts` · gabarits d'e-mail dans `email-templates.ts` · tests `online-payment`, `saspay`, `online-payments.service`, `saspay-webhook.route`, `order-pay.route`, `payment-emails`.
