import type { ServiceKey } from '@/lib/monitoring/metrics';
import { collectCloudinary } from '@/server/services/monitoring/cloudinary';
import { collectNeon } from '@/server/services/monitoring/neon';
import { collectResend } from '@/server/services/monitoring/resend';
import type { Collector } from '@/server/services/monitoring/types';
import { collectVercel } from '@/server/services/monitoring/vercel';

/** Un collecteur par service : chacun est indépendant (un service en panne n'empêche jamais les autres). */
export const COLLECTORS: Record<ServiceKey, Collector> = {
  NEON: collectNeon,
  CLOUDINARY: collectCloudinary,
  VERCEL: collectVercel,
  RESEND: collectResend,
};
