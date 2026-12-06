'use client';

import { useSyncExternalStore } from 'react';
import { getConsentSnapshot, getPreferencesSnapshot, getServerConsentSnapshot, getServerPreferencesSnapshot, subscribeConsent, type ConsentState } from '@/lib/consent';

/** Choix actuel sur la MESURE D'AUDIENCE. « pending » côté serveur et pendant l'hydratation. */
export function useConsent(): ConsentState {
  return useSyncExternalStore(subscribeConsent, getConsentSnapshot, getServerConsentSnapshot);
}

/** Choix actuel sur les PRÉFÉRENCES (devise, langue). « pending » côté serveur et pendant l'hydratation. */
export function usePreferencesConsent(): ConsentState {
  return useSyncExternalStore(subscribeConsent, getPreferencesSnapshot, getServerPreferencesSnapshot);
}
