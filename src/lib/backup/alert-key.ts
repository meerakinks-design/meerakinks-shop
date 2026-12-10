// Clé de déduplication des alertes de sauvegarde dans la boîte d'envoi : `backup-alert:<MOTIF>:<jeton>`.
// Le motif est relu au moment de composer l'e-mail ; le jeton rend la ligne unique (identifiant du passage, ou numéro de semaine pour le retard).

export type BackupAlertKind = 'STALE' | 'INCOMPLETE' | 'TOO_LARGE' | 'FAILED';

export const backupAlertDedupeKey = (kind: BackupAlertKind, token: string): string => `backup-alert:${kind}:${token}`;

export function parseBackupAlertKey(dedupeKey: string): { kind: BackupAlertKind } | null {
  const [prefix, kind] = dedupeKey.split(':');
  return prefix === 'backup-alert' && (kind === 'STALE' || kind === 'INCOMPLETE' || kind === 'TOO_LARGE' || kind === 'FAILED') ? { kind } : null;
}
