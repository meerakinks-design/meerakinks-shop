import { BackupButton } from '@/components/admin/infrastructure/BackupButton';
import { formatAbidjanDateTime } from '@/lib/analytics/classify';
import { BACKUP_ERROR_MESSAGES, BACKUP_STALE_AFTER_DAYS, BACKUP_STATUS_LABELS } from '@/lib/constants/backup';
import { formatBytes, type BackupStatusView } from '@/server/services/backup.service';

/** Carte « Sauvegarde » de la page Infrastructure : la dernière sauvegarde, ce qui manque pour qu'elle marche, et le bouton. */
export function BackupPanel({ status }: { status: BackupStatusView }) {
  const { last, lastOkAt, stale, configured } = status;
  const problems = [
    ...(configured.key ? [] : ['La clé de chiffrement (BACKUP_ENCRYPTION_KEY) manque sur Vercel : aucune sauvegarde ne peut être produite.']),
    ...(configured.email ? [] : ['L’envoi d’e-mails (Resend) n’est pas configuré : la sauvegarde ne peut pas partir.']),
  ];
  const ok = !stale && problems.length === 0;
  return (
    <section className="card stack backup-panel" aria-labelledby="backup-title">
      <div className="infra-card-head">
        <h2 id="backup-title">Sauvegarde</h2>
        <span className="health-chip" data-status={ok ? 'ok' : 'bad'}>
          <span className="health-dot" aria-hidden="true" /> {ok ? 'à jour' : 'à vérifier'}
        </span>
      </div>
      <p className="help-text">
        Chaque dimanche, une copie chiffrée de la base et un Excel lisible partent par e-mail. Le bouton ci-dessous en envoie une tout de suite : à utiliser avant une opération risquée.
      </p>
      <dl className="infra-health-list">
        <div className="infra-health-item" data-status={lastOkAt && !stale ? 'ok' : 'bad'}>
          <dt>Dernière sauvegarde réussie</dt>
          <dd>
            <span className="health-dot" aria-hidden="true" />
            <span>{lastOkAt ? formatAbidjanDateTime(lastOkAt) : 'aucune pour l’instant'}</span>
            <span className="sr-only"> ({lastOkAt && !stale ? 'en ordre' : 'à vérifier'})</span>
          </dd>
        </div>
        <div className="infra-health-item" data-status={last && last.status === 'OK' ? 'ok' : last ? 'bad' : 'ok'}>
          <dt>Dernier passage</dt>
          <dd>
            <span className="health-dot" aria-hidden="true" />
            <span>
              {last ? `${formatAbidjanDateTime(last.finishedAt)} · ${BACKUP_STATUS_LABELS[last.status]}${last.bytes > 0 ? ` · ${formatBytes(last.bytes)}` : ''}${last.trigger === 'MANUAL' ? ' · à la main' : ''}` : 'aucun'}
            </span>
          </dd>
        </div>
      </dl>
      {last && last.status !== 'OK' && last.errorCode ? <p className="alert-note" role="note">{BACKUP_ERROR_MESSAGES[last.errorCode] ?? BACKUP_ERROR_MESSAGES.ERROR}</p> : null}
      {problems.map((problem) => (
        <p key={problem} className="alert-note" role="note">{problem}</p>
      ))}
      {stale && problems.length === 0 ? (
        <p className="alert-note" role="note">Aucune sauvegarde réussie depuis plus de {BACKUP_STALE_AFTER_DAYS} jours. Lancez-en une maintenant ; si elle échoue, prévenez le développeur.</p>
      ) : null}
      <BackupButton />
    </section>
  );
}
