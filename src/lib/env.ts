import { z } from 'zod';

// Variables lues par l'application. Resend, Cloudinary et le secret du cron sont facultatifs : sans eux, la fonction
// correspondante reste simplement inactive (emails en attente, photos désactivées, tâche planifiée fermée).
// Une variable laissée vide (« RESEND_API_KEY= », comme dans .env.example) équivaut à une variable absente : sans cela,
// copier .env.example tel quel ferait échouer toute la validation et planter l'application.
const optional = <T extends z.ZodTypeAny>(schema: T) => z.preprocess((value) => (value === '' ? undefined : value), schema.optional());
const siteUrl = z.preprocess(
  (value) => typeof value === 'string' && value !== '' && !/^[a-z][a-z\d+.-]*:\/\//i.test(value) ? `https://${value}` : value,
  z.string().url(),
);

const serverEnvSchema = z.object({
  DATABASE_URL: z.string().min(1),
  NEXT_PUBLIC_SITE_URL: optional(siteUrl),
  RESEND_API_KEY: optional(z.string().min(1)),
  EMAIL_FROM: optional(z.string().min(1)),
  CLOUDINARY_CLOUD_NAME: optional(z.string().min(1)),
  CLOUDINARY_API_KEY: optional(z.string().min(1)),
  CLOUDINARY_API_SECRET: optional(z.string().min(1)),
  CRON_SECRET: optional(z.string().min(16)),
  // Sauvegarde automatique (lot A) : clé AES-256 (32 octets en base64 ; `npx tsx scripts/restore-backup.ts --generate-key`) et 2e destinataire facultatif
  // de la sauvegarde (le développeur). Sans clé, aucune sauvegarde n'est produite et la page Infrastructure le dit. Lues UNIQUEMENT côté serveur.
  BACKUP_ENCRYPTION_KEY: optional(z.string().min(1)),
  // Forme de l'adresse vérifiée à l'usage (backup.service.ts) : une valeur invalide ne doit pas empêcher le site de démarrer.
  BACKUP_EMAIL_COPY_TO: optional(z.string().min(1)),
  // Surveillance des services (lot 4), facultative : sans ces clés, la carte Neon n'affiche que la taille de la base et la carte
  // Vercel passe par la saisie manuelle. Lues UNIQUEMENT côté serveur, jamais renvoyées au navigateur ni écrites dans les journaux.
  NEON_API_KEY: optional(z.string().min(1)),
  NEON_PROJECT_ID: optional(z.string().min(1)),
  VERCEL_TOKEN: optional(z.string().min(1)),
  VERCEL_TEAM_ID: optional(z.string().min(1)),
  // Compte propriétaire du back-office. Validés (forme, longueur) par server/auth/env-admin.ts : une valeur refusée ne doit
  // pas empêcher le site de démarrer, seulement le compte de se créer.
  ADMIN_EMAIL: optional(z.string().min(1)),
  ADMIN_PASSWORD: optional(z.string().min(1)),
  ADMIN_NAME: optional(z.string().min(1)),
  // Paiement en ligne SasPay (facultatif) : sans la clé ET le secret du webhook, il reste simplement inactif et la commande se règle comme avant
  // (Wave, selon les indications de la vendeuse). Valeurs lues avec indulgence : une valeur inattendue désactive le paiement en ligne (voir
  // server/integrations/saspay.ts) sans empêcher le site de démarrer. Lues UNIQUEMENT côté serveur, jamais renvoyées au navigateur ni journalisées.
  SASPAY_API_KEY: optional(z.string().min(1)),
  SASPAY_WEBHOOK_SECRET: optional(z.string().min(1)),
  SASPAY_API_BASE: optional(z.string().min(1)),
  SASPAY_ENABLED: optional(z.string().min(1)),
  SASPAY_FEE_MODE: optional(z.string().min(1)),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cachedEnv: ServerEnv | undefined;

/** Valide l'environnement une fois. L'erreur ne cite que les NOMS des variables, jamais leurs valeurs. */
export function getServerEnv(): ServerEnv {
  if (cachedEnv) return cachedEnv;
  const parsed = serverEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const names = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Variables d'environnement invalides ou manquantes : ${names}`);
  }
  cachedEnv = parsed.data;
  return cachedEnv;
}
