// « Reçu à télécharger tout de suite » : posé au moment où la commande est enregistrée, lu et consommé par la
// page de confirmation. Sans lui (page rouverte plus tard, lien partagé), le reçu s'affiche mais ne se télécharge
// pas tout seul : on ne relance pas un téléchargement à chaque visite. Le stockage peut être indisponible
// (navigation privée stricte) : dans ce cas, aucun téléchargement automatique, jamais d'erreur.

const PREFIX = 'receipt-fresh:';

type FlagStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function defaultStorage(): FlagStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

export function markFreshReceipt(reference: string, storage: FlagStorage | null = defaultStorage()): void {
  try {
    storage?.setItem(`${PREFIX}${reference}`, '1');
  } catch {
    /* idem */
  }
}

export function isFreshReceipt(reference: string, storage: FlagStorage | null = defaultStorage()): boolean {
  try {
    return storage?.getItem(`${PREFIX}${reference}`) === '1';
  } catch {
    return false;
  }
}

export function clearFreshReceipt(reference: string, storage: FlagStorage | null = defaultStorage()): void {
  try {
    storage?.removeItem(`${PREFIX}${reference}`);
  } catch {
    /* idem */
  }
}

// « Reçu payé déjà remis » : le reçu « paiement reçu » se télécharge tout seul une fois, au retour du paiement en ligne ; ensuite, seulement
// par le bouton. Même règle de prudence que ci-dessus : stockage indisponible → pas de téléchargement automatique, jamais d'erreur.
const PAID_PREFIX = 'receipt-paid:';

export function markPaidReceiptDelivered(reference: string, storage: FlagStorage | null = defaultStorage()): void {
  try {
    storage?.setItem(`${PAID_PREFIX}${reference}`, '1');
  } catch {
    /* idem */
  }
}

export function isPaidReceiptDelivered(reference: string, storage: FlagStorage | null = defaultStorage()): boolean {
  // Sans stockage, on ne peut pas savoir : on considère le reçu comme déjà remis plutôt que de le retélécharger à chaque visite.
  if (storage === null) return true;
  try {
    return storage.getItem(`${PAID_PREFIX}${reference}`) === '1';
  } catch {
    return true;
  }
}
