'use client';

import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

// Relie le bloc « Payer en ligne » (qui interroge le serveur) et le reçu (qui se redessine) : le reçu passe à « PAIEMENT REÇU » seulement
// quand le serveur a confirmé un paiement VÉRIFIÉ et enregistré (RM-10). Hors fournisseur (ex. reçu de l'admin), rien ne change.

interface PaymentReceivedValue {
  receivedAmount: number | null;
  setReceivedAmount: (amount: number | null) => void;
}

const PaymentReceivedContext = createContext<PaymentReceivedValue | null>(null);
const ignore = (): void => undefined;

export function PaymentReceivedProvider({ children }: { children: ReactNode }) {
  const [receivedAmount, setReceivedAmount] = useState<number | null>(null);
  const value = useMemo(() => ({ receivedAmount, setReceivedAmount }), [receivedAmount]);
  return <PaymentReceivedContext.Provider value={value}>{children}</PaymentReceivedContext.Provider>;
}

/** Montant déjà ENREGISTRÉ par paiement en ligne pour la commande affichée ; null tant que rien n'est vérifié. */
export function useReceivedAmount(): number | null {
  return useContext(PaymentReceivedContext)?.receivedAmount ?? null;
}

/** Pour le bloc « Payer en ligne » : annonce le montant vérifié (ou null). */
export function useReportReceived(): (amount: number | null) => void {
  return useContext(PaymentReceivedContext)?.setReceivedAmount ?? ignore;
}
