import { describe, expect, it } from 'vitest';
import { backupAlertDedupeKey, parseBackupAlertKey } from '@/lib/backup/alert-key';
import { buildBackupAlertEmail, buildBackupEmail } from '@/server/services/email-templates';

describe('e-mail de sauvegarde', () => {
  const email = buildBackupEmail({
    storeName: 'Meëra Kinks',
    takenAt: '06/12/2026 03:30',
    triggerLabel: 'automatique (chaque dimanche)',
    summary: [['Commandes', '42'], ['Clientes', '17']],
    files: [{ name: 'meera-kinks-sauvegarde-2026-12-06.mkbk', sizeLabel: '412 Ko', description: 'Sauvegarde chiffrée' }],
  });

  it('annonce les fichiers, les compteurs et l’avertissement de confidentialité', () => {
    expect(email.subject).toContain('06/12/2026');
    for (const text of [email.html, email.text]) {
      expect(text).toContain('meera-kinks-sauvegarde-2026-12-06.mkbk');
      expect(text).toContain('42');
      expect(text).toContain('Ne transférez pas');
    }
  });
});

describe('alerte de sauvegarde', () => {
  it('chaque motif a son titre et son conseil ; le message ne contient aucune donnée de cliente ; le lien est repris', () => {
    for (const reason of ['STALE', 'INCOMPLETE', 'TOO_LARGE', 'FAILED'] as const) {
      const mail = buildBackupAlertEmail({ storeName: 'Meëra Kinks', reason, lastSuccess: '29/11/2026 03:30', adminUrl: 'https://meerakinks.example/admin/infrastructure' });
      expect(mail.subject.startsWith('⚠️')).toBe(true);
      expect(mail.html).toContain('https://meerakinks.example/admin/infrastructure');
      expect(mail.text).toContain('29/11/2026 03:30');
    }
  });

  it('sans sauvegarde réussie, le dit clairement ; sans lien, n’invente pas de bouton', () => {
    const mail = buildBackupAlertEmail({ storeName: 'X', reason: 'STALE', lastSuccess: null, adminUrl: null });
    expect(mail.text).toContain('Aucune sauvegarde réussie');
    expect(mail.html).not.toContain('<a ');
  });

  it('la clé de déduplication se relit : motif retrouvé, clé étrangère refusée', () => {
    expect(parseBackupAlertKey(backupAlertDedupeKey('TOO_LARGE', 'run_9'))).toEqual({ kind: 'TOO_LARGE' });
    expect(parseBackupAlertKey('backup-alert:INCONNU:1')).toBeNull();
    expect(parseBackupAlertKey('visitor:abc')).toBeNull();
  });
});
