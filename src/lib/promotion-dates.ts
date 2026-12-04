// Dates du formulaire « Promotions ». Fuseau : Africa/Abidjan = UTC, sans changement d'heure. Le champ « date et heure » du navigateur
// (type datetime-local) est donc lu et écrit EN UTC : aucune conversion fragile, quel que soit le fuseau de l'appareil.

/** « 2026-12-15T23:59 » (valeur d'un champ datetime-local) à partir d'une date. */
export function toLocalInput(date: Date): string {
  return date.toISOString().slice(0, 16);
}

/** Valeur d'un champ datetime-local → date ISO (UTC), ou null si le champ est vide ou invalide. */
export function fromLocalInput(value: string): string | null {
  const text = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(text)) return null;
  const parsed = new Date(`${text}Z`);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

/** Fin proposée par défaut : dans 7 jours, à 23 h 59. */
export function defaultPromotionEnd(now: Date): Date {
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 7, 23, 59, 0, 0));
  return end;
}
