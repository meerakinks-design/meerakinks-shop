import { formatFcfa } from '@/lib/money';
import type { OnlinePaymentKind } from '@/lib/shop/online-payment';

// Textes du paiement en ligne (SasPay). Ils s'AJOUTENT aux textes validés de `livraison.ts` sans les modifier : le paiement en ligne est une
// option de plus, le règlement selon les indications de l'équipe (Wave) reste possible. Rien n'est promis sur les moyens de paiement :
// la cliente les voit et les choisit sur la page sécurisée du prestataire. « Reçu » n'est affiché qu'une fois le paiement VÉRIFIÉ.

export const ONLINE_PAY_TITLE = 'Payer en ligne';

export const onlinePayIntro = (kind: OnlinePaymentKind, amount: number) =>
  `${kind === 'DEPOSIT' ? `Réglez votre acompte de ${formatFcfa(amount)}` : `Réglez ${formatFcfa(amount)}`} en ligne, sur la page sécurisée de notre prestataire de paiement : vous y choisissez votre moyen de paiement. La confirmation est automatique.`;

export const onlinePayButton = (amount: number) => `Payer ${formatFcfa(amount)}`;
export const ONLINE_PAY_REDIRECTING = 'Redirection vers la page de paiement sécurisée…';
export const ONLINE_PAY_ALTERNATIVE = 'Vous préférez régler autrement ? Notre équipe vous indiquera comment faire après confirmation de la commande.';

export const ONLINE_PAY_CHECKING = 'Nous vérifions votre paiement…';
export const ONLINE_PAY_CHECKING_HINT = 'Cette page se met à jour toute seule, inutile de la recharger.';
export const ONLINE_PAY_NOT_CONFIRMED =
  'Nous n’avons pas encore reçu la confirmation de votre paiement. Si vous avez bien payé, ne payez pas une seconde fois : notre équipe vérifiera et vous répondra.';

export const onlinePayReceived = (amount: number) => `Paiement reçu : ${formatFcfa(amount)}. Merci !`;
