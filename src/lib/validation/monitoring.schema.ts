import { z } from 'zod';
import { MANUAL_VERCEL_METRICS } from '@/lib/monitoring/metrics';

const METRIC_KEYS = MANUAL_VERCEL_METRICS.map((metric) => metric.key) as [(typeof MANUAL_VERCEL_METRICS)[number]['key'], ...(typeof MANUAL_VERCEL_METRICS)[number]['key'][]];

/** Saisie manuelle d'une consommation Vercel. `value` est dans l'unité de saisie : Go pour le transfert, nombre pour les requêtes et appels. */
export const monitoringUsageSchema = z
  .object({
    metric: z.enum(METRIC_KEYS, { errorMap: () => ({ message: 'Choisis la mesure à enregistrer.' }) }),
    value: z.number({ invalid_type_error: 'Saisis un nombre.', required_error: 'Saisis un nombre.' }).finite('Saisis un nombre.').min(0, 'La valeur ne peut pas être négative.'),
  })
  .strict()
  .superRefine((input, context) => {
    const definition = MANUAL_VERCEL_METRICS.find((metric) => metric.key === input.metric);
    if (definition && input.value > definition.max) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ['value'], message: 'Cette valeur est trop grande : vérifie l’unité.' });
    }
  });

export type MonitoringUsageInput = z.infer<typeof monitoringUsageSchema>;
