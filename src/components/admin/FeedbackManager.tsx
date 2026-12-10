'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { adminApi } from '@/lib/admin-api';
import { FEEDBACK_STATUS_LABELS, FEEDBACK_TOPIC_LABELS, type FeedbackStatus, type FeedbackTopic } from '@/lib/constants/feedback';
import { whatsappLink } from '@/lib/shop/whatsapp';
import { StarsText } from './StarsText';

export interface FeedbackItem {
  id: string;
  siteRating: number;
  serviceRating: number | null;
  topics: FeedbackTopic[];
  message: string | null;
  wantsReply: boolean;
  contactEmail: string | null;
  contactPhone: string | null;
  contactPurged: boolean;
  publishConsent: boolean;
  firstName: string | null;
  isPublished: boolean;
  verified: boolean;
  status: FeedbackStatus;
  /** Date déjà mise en forme côté serveur (fuseau d'Abidjan). */
  receivedAt: string;
}

const canPublish = (item: FeedbackItem) => item.publishConsent && Boolean(item.message) && Boolean(item.firstName);

/**
 * Liste des retours : lire, marquer « traité » (ce qui lance le compte à rebours de l'effacement des coordonnées), répondre par WhatsApp ou e-mail,
 * afficher une citation sur le site (seulement si la cliente a donné son accord), supprimer.
 */
export function FeedbackManager({ items }: { items: FeedbackItem[] }) {
  const router = useRouter();
  const [list, setList] = useState(items);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => setList(items), [items]);

  async function run(id: string, action: () => Promise<{ ok: boolean; error?: { message: string } }>, apply: (item: FeedbackItem) => FeedbackItem | null) {
    setBusyId(id);
    setProblem(null);
    const result = await action();
    setBusyId(null);
    if (!result.ok) {
      setProblem(result.error?.message ?? 'Action impossible.');
      return;
    }
    setList((current) => current.flatMap((item) => (item.id === id ? [apply(item)].filter((value): value is FeedbackItem => value !== null) : [item])));
    router.refresh();
  }

  const setStatus = (item: FeedbackItem, status: FeedbackStatus) => run(item.id, () => adminApi.feedback.update(item.id, { status }), (current) => ({ ...current, status }));
  const setPublished = (item: FeedbackItem, isPublished: boolean) => run(item.id, () => adminApi.feedback.update(item.id, { isPublished }), (current) => ({ ...current, isPublished }));
  const remove = (item: FeedbackItem) => {
    if (!window.confirm('Supprimer définitivement ce retour ? Sa note sort aussi de la moyenne.')) return;
    void run(item.id, () => adminApi.feedback.remove(item.id), () => null);
  };

  return (
    <div className="stack">
      <div aria-live="polite">
        {problem && (
          <p className="field-error" role="alert">
            {problem}
          </p>
        )}
      </div>
      {list.length === 0 ? (
        <div className="empty-state">
          <h2>Aucun retour pour le moment</h2>
          <p>Les avis envoyés depuis le bouton « Avis » du site apparaîtront ici.</p>
        </div>
      ) : (
        <ul className="plain-list feedback-list">
          {list.map((item) => {
            const wa = item.contactPhone ? whatsappLink(item.contactPhone.replace(/^\+/, '')) : null;
            return (
              <li key={item.id} className={`card feedback-card${item.status === 'NEW' ? ' is-new' : ''}`}>
                <div className="feedback-head">
                  <span className={`badge ${item.status === 'NEW' ? 'badge-solid' : item.status === 'SEEN' ? 'badge-outline' : 'badge-ok'}`}>{FEEDBACK_STATUS_LABELS[item.status]}</span>
                  <time className="help-text">{item.receivedAt}</time>
                  {item.verified && <span className="badge badge-ok">Cliente vérifiée</span>}
                </div>
                <p className="feedback-ratings">
                  <span>
                    Site <StarsText value={item.siteRating} label="Note du site" />
                  </span>
                  {item.serviceRating !== null && (
                    <span>
                      Service <StarsText value={item.serviceRating} label="Note du service" />
                    </span>
                  )}
                </p>
                {item.topics.length > 0 && (
                  <ul className="plain-list badge-row" aria-label="À améliorer">
                    {item.topics.map((topic) => (
                      <li key={topic} className="badge badge-muted">
                        {FEEDBACK_TOPIC_LABELS[topic]}
                      </li>
                    ))}
                  </ul>
                )}
                {item.message ? <p className="feedback-message">{item.message}</p> : <p className="help-text">Pas de message écrit.</p>}

                {item.wantsReply && (item.contactEmail || item.contactPhone) && (
                  <p className="feedback-contact">
                    <strong>Souhaite une réponse :</strong>{' '}
                    {item.contactEmail && <a href={`mailto:${item.contactEmail}`}>{item.contactEmail}</a>}
                    {item.contactEmail && item.contactPhone && ' · '}
                    {item.contactPhone && (wa ? <a href={wa} target="_blank" rel="noopener noreferrer">{item.contactPhone} (WhatsApp)</a> : item.contactPhone)}
                  </p>
                )}
                {item.contactPurged && <p className="help-text">Coordonnées effacées (durée de conservation écoulée).</p>}

                <p className="help-text">
                  {item.publishConsent
                    ? item.firstName
                      ? `Accord d’affichage donné — prénom : ${item.firstName}.`
                      : 'Accord d’affichage donné, mais sans prénom.'
                    : 'Pas d’accord d’affichage : ce message reste privé.'}
                </p>

                <div className="badge-row feedback-actions">
                  {item.status !== 'SEEN' && item.status !== 'TREATED' && (
                    <button type="button" className="btn btn-small" disabled={busyId === item.id} onClick={() => setStatus(item, 'SEEN')}>
                      Marquer comme lu
                    </button>
                  )}
                  {item.status !== 'TREATED' ? (
                    <button type="button" className="btn btn-small" disabled={busyId === item.id} onClick={() => setStatus(item, 'TREATED')}>
                      Marquer comme traité
                    </button>
                  ) : (
                    <button type="button" className="btn btn-small btn-quiet" disabled={busyId === item.id} onClick={() => setStatus(item, 'SEEN')}>
                      Rouvrir
                    </button>
                  )}
                  {canPublish(item) && (
                    <button type="button" className="btn btn-small" disabled={busyId === item.id} onClick={() => setPublished(item, !item.isPublished)} aria-pressed={item.isPublished}>
                      {item.isPublished ? 'Retirer du site' : 'Afficher sur le site'}
                    </button>
                  )}
                  <button type="button" className="btn btn-small btn-danger" disabled={busyId === item.id} onClick={() => remove(item)}>
                    Supprimer
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
