import { limitFor } from '@/lib/monitoring/metrics';
import type { Collector } from '@/server/services/monitoring/types';

// Resend n'offre pas d'API de consommation : on COMPTE dans notre base les e-mails que la boîte d'envoi a réellement envoyés
// (commandes, alertes de visite, alertes de surveillance) et les envois de la newsletter, puis on compare à la limite configurée. Le jour et le mois sont des jours
// et mois UTC, comme le compteur de Resend (remise à zéro à minuit UTC ; Abidjan est en UTC toute l'année).
// Limite connue : les messages du formulaire de contact et les e-mails de confirmation d'inscription partent directement chez Resend, sans
// ligne en base : ils ne sont pas comptés (la réserve de la newsletter, dans service-limits.ts, laisse de la place pour eux).

export const startOfUtcDay = (date: Date): Date => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
export const startOfUtcMonth = (date: Date): Date => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));

export const collectResend: Collector = async (context) => {
  try {
    const [sentToday, sentMonth, failedMonth] = await Promise.all([
      context.db.countSentEmails(startOfUtcDay(context.now)),
      context.db.countSentEmails(startOfUtcMonth(context.now)),
      context.db.countFailedEmails(startOfUtcMonth(context.now)),
    ]);
    const configured = Boolean(context.env.RESEND_API_KEY && context.env.EMAIL_FROM);
    return {
      service: 'RESEND',
      state: 'ok',
      readings: [
        { metric: 'emails_day', used: sentToday, limit: limitFor('RESEND', 'emails_day'), unit: 'count', source: 'LOCAL_COUNT' },
        { metric: 'emails_month', used: sentMonth, limit: limitFor('RESEND', 'emails_month'), unit: 'count', source: 'LOCAL_COUNT' },
        { metric: 'emails_failed_month', used: failedMonth, limit: null, unit: 'count', source: 'LOCAL_COUNT' },
      ],
      message: configured ? null : 'Resend n’est pas configuré (RESEND_API_KEY et EMAIL_FROM) : aucun e-mail ne part pour l’instant.',
    };
  } catch {
    return { service: 'RESEND', state: 'error', readings: [], message: 'Le comptage des e-mails a échoué (lecture de la base de données).' };
  }
};
