// Contrat des routes /api/v1/admin côté navigateur : un composant appelle `adminApi.*`, jamais une URL.
import { deleteJson, patchJson, postJson, putJson } from '@/lib/api-client';
import { ADMIN_ORDERS_API_PATH } from '@/lib/constants/admin-orders';
import { WALK_IN_API_PATH } from '@/lib/constants/walk-in';
import type { WalkInSaleBody } from '@/lib/validation/walk-in-sale.schema';
import type { WalkInSaleResult } from '@/server/services/walk-in-sale.service';
import { BACKUP_MANUAL_API_PATH, type BackupRunStatus } from '@/lib/constants/backup';
import type { CloudinaryResourceType, UploadKind } from '@/lib/constants/images';
import { MONITORING_REFRESH_API_PATH, MONITORING_USAGE_API_PATH } from '@/lib/constants/service-limits';
import type { DeliveryStatusValue } from '@/lib/constants/order-status';
import type { UsageLevel } from '@/lib/monitoring/levels';
import type { ManualVercelMetric, ServiceKey } from '@/lib/monitoring/metrics';
import type { StockSignal } from '@/lib/shop/stock';
import type { CategoryFormInput } from '@/lib/validation/category.schema';
import type { DeliveryNotesFormInput, DeliveryZoneFormInput } from '@/lib/validation/delivery-zone.schema';
import type { NeighborhoodCreateInput, NeighborhoodUpdateInput } from '@/lib/validation/neighborhood.schema';
import type { ProductFormInput } from '@/lib/validation/product.schema';
import type { PromotionCreateInput, PromotionUpdateInput } from '@/lib/validation/promotion.schema';
import type { BatchSummary } from '@/server/services/newsletter-campaign.service';
import type { StoreSettingsFormInput } from '@/lib/validation/settings.schema';
import type { HeroMediaCreateInput, HeroMediaUpdateInput } from '@/lib/validation/hero-media.schema';
import type { VideoOrientation, VideoProvider } from '@/lib/video-link';
import type { TestimonialCreateInput, TestimonialUpdateInput } from '@/lib/validation/testimonial.schema';
import type { DeliveryChangeResult, DeliveryFeeResult, PaymentResult } from '@/server/services/orders-admin.service';

/** Ce que le navigateur envoie pour un paiement (la date et la note sont facultatives). */
export interface PaymentFormInput {
  kind: 'DEPOSIT' | 'BALANCE' | 'FULL' | 'REFUND';
  method: 'WAVE' | 'CASH' | 'OTHER';
  amount: number;
  receivedAt?: string;
  note?: string;
}

/** Lien vidéo vérifié par le serveur. */
export interface VideoLinkInfo {
  url: string;
  provider: VideoProvider;
  providerLabel: string;
  orientation: VideoOrientation;
}

export interface UploadSignature {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  folder: string;
  allowedFormats: string;
  /** Type de média signé : détermine l'adresse d'envoi chez Cloudinary (/image/upload ou /video/upload). */
  resourceType: CloudinaryResourceType;
  signature: string;
}

/** Résultat de « Actualiser » : état de chaque service et nombre d'alertes créées. */
export interface MonitoringRefreshResult {
  collectedAt: string;
  services: { service: ServiceKey; state: 'ok' | 'partial' | 'not_configured' | 'error'; message: string | null }[];
  alertsCreated: number;
}

/** Réponse du bouton « Sauvegarder maintenant » : l'état et des compteurs, jamais de donnée de client. */
export interface BackupRunResult {
  status: BackupRunStatus;
  errorCode: string | null;
  bytes: number;
  emailsSent: number;
  recipients: number;
}

const BASE = '/api/v1/admin';

export const adminApi = {
  // Surveillance des services (écran /admin/infrastructure, propriétaire). La collecte interroge quatre fournisseurs : on laisse 60 s.
  monitoring: {
    refresh: () => postJson<MonitoringRefreshResult>(MONITORING_REFRESH_API_PATH, {}, { timeoutMs: 60_000 }),
    recordUsage: (input: { metric: ManualVercelMetric; value: number }) => postJson<{ metric: ManualVercelMetric; level: UsageLevel | null; alertsCreated: number }>(MONITORING_USAGE_API_PATH, input),
  },
  // Sauvegarde à la demande (page /admin/infrastructure, propriétaire). Lecture de la base + Excel + envois d'e-mail : on laisse 60 s.
  backup: {
    run: () => postJson<BackupRunResult>(BACKUP_MANUAL_API_PATH, {}, { timeoutMs: 60_000 }),
  },
  products: {
    create: (input: ProductFormInput) => postJson<{ id: string; slug: string }>(`${BASE}/products`, input),
    update: (id: string, input: ProductFormInput) => putJson<{ id: string; slug: string }>(`${BASE}/products/${encodeURIComponent(id)}`, input),
    remove: (id: string) => deleteJson<Record<string, never>>(`${BASE}/products/${encodeURIComponent(id)}`),
    /** La vendeuse signale l'état du stock d'un soin : disponible, presque épuisé ou épuisé. */
    setStock: (id: string, signal: StockSignal) => putJson<{ id: string; signal: StockSignal; stock: number }>(`${BASE}/products/${encodeURIComponent(id)}/stock`, { signal }),
  },
  categories: {
    create: (input: CategoryFormInput) => postJson<{ id: string; slug: string }>(`${BASE}/categories`, input),
    update: (id: string, input: CategoryFormInput) => putJson<{ id: string; slug: string }>(`${BASE}/categories/${encodeURIComponent(id)}`, input),
    remove: (id: string) => deleteJson<Record<string, never>>(`${BASE}/categories/${encodeURIComponent(id)}`),
  },
  // Zones de livraison et textes de délais (écran /admin/livraison, propriétaire).
  deliveryZones: {
    create: (input: DeliveryZoneFormInput) => postJson<{ id: string }>(`${BASE}/delivery-zones`, input),
    update: (id: string, input: DeliveryZoneFormInput) => putJson<{ id: string }>(`${BASE}/delivery-zones/${encodeURIComponent(id)}`, input),
    remove: (id: string) => deleteJson<Record<string, never>>(`${BASE}/delivery-zones/${encodeURIComponent(id)}`),
  },
  // Quartiers des communes d'Abidjan : ajouter, valider une saisie de cliente (isActive: true), retirer ou supprimer.
  neighborhoods: {
    create: (input: NeighborhoodCreateInput) => postJson<{ id: string }>(`${BASE}/neighborhoods`, input),
    update: (id: string, input: NeighborhoodUpdateInput) => putJson<{ id: string }>(`${BASE}/neighborhoods/${encodeURIComponent(id)}`, input),
    remove: (id: string) => deleteJson<Record<string, never>>(`${BASE}/neighborhoods/${encodeURIComponent(id)}`),
  },
  deliveryNotes: {
    update: (input: DeliveryNotesFormInput) => putJson<Record<string, never>>(`${BASE}/delivery-notes`, input),
  },
  // Paramètres de la boutique (écran /admin/parametres, propriétaire).
  settings: {
    update: (input: StoreSettingsFormInput) => putJson<{ changed: number }>(`${BASE}/settings`, input),
  },
  orders: {
    resendEmail: (id: string, emailId: string) => postJson<{ queued: true }>(`${ADMIN_ORDERS_API_PATH}/${encodeURIComponent(id)}/emails/${encodeURIComponent(emailId)}/resend`),
    changeStatus: (id: string, status: DeliveryStatusValue, note?: string) =>
      postJson<DeliveryChangeResult>(`${ADMIN_ORDERS_API_PATH}/${encodeURIComponent(id)}/status`, { status, ...(note ? { note } : {}) }),
    recordPayment: (id: string, input: PaymentFormInput) => postJson<PaymentResult>(`${ADMIN_ORDERS_API_PATH}/${encodeURIComponent(id)}/payments`, input),
    voidPayment: (id: string, paymentId: string, reason: string) =>
      postJson<PaymentResult>(`${ADMIN_ORDERS_API_PATH}/${encodeURIComponent(id)}/payments/${encodeURIComponent(paymentId)}/void`, { reason }),
    /** Frais d'expédition confirmés d'une commande hors Côte d'Ivoire (FCFA entiers). */
    setDeliveryFee: (id: string, fee: number) => putJson<DeliveryFeeResult>(`${ADMIN_ORDERS_API_PATH}/${encodeURIComponent(id)}/delivery-fee`, { fee }),
    setNote: (id: string, note: string) => putJson<{ note: string | null }>(`${ADMIN_ORDERS_API_PATH}/${encodeURIComponent(id)}/note`, { note }),
  },
  // Vente sur place (onglet « Reçu ») : enregistre la vente et son encaissement, renvoie de quoi dessiner le ticket.
  walkInSales: {
    create: (input: WalkInSaleBody) => postJson<WalkInSaleResult>(WALK_IN_API_PATH, input),
  },
  // Captures d'écran de retours clients (écran /admin/temoignages) : affichées en slide sur la landing, avant la FAQ.
  feedback: {
    update: (id: string, input: { status?: 'NEW' | 'SEEN' | 'TREATED'; isPublished?: boolean }) => patchJson<{ isPublished: boolean }>(`${BASE}/feedback/${encodeURIComponent(id)}`, input),
    remove: (id: string) => deleteJson<Record<string, never>>(`${BASE}/feedback/${encodeURIComponent(id)}`),
  },
  testimonials: {
    create: (input: TestimonialCreateInput) => postJson<{ id: string }>(`${BASE}/testimonials`, input),
    update: (id: string, input: TestimonialUpdateInput) => putJson<{ id: string }>(`${BASE}/testimonials/${encodeURIComponent(id)}`, input),
    remove: (id: string) => deleteJson<Record<string, never>>(`${BASE}/testimonials/${encodeURIComponent(id)}`),
    reorder: (ids: string[]) => putJson<Record<string, never>>(`${BASE}/testimonials/order`, { ids }),
  },
  // Classement du mini-jeu (écran /admin/classement) : masquer un joueur (triche, pseudo déplacé) ou le supprimer (demande d'effacement).
  smash: {
    setHidden: (id: string, hidden: boolean) => patchJson<Record<string, never>>(`${BASE}/smash/players/${encodeURIComponent(id)}`, { hidden }),
    remove: (id: string) => deleteJson<Record<string, never>>(`${BASE}/smash/players/${encodeURIComponent(id)}`),
  },
  // Médias du héro de la landing (écran /admin/hero) : image, GIF ou courte vidéo pour les événements.
  hero: {
    create: (input: HeroMediaCreateInput) => postJson<{ id: string }>(`${BASE}/hero`, input),
    update: (id: string, input: HeroMediaUpdateInput) => putJson<{ id: string }>(`${BASE}/hero/${encodeURIComponent(id)}`, input),
    remove: (id: string) => deleteJson<Record<string, never>>(`${BASE}/hero/${encodeURIComponent(id)}`),
  },
  /** Vérifie un lien vidéo collé (YouTube, TikTok, Facebook…) et rend son adresse définitive : de quoi l'aperçu avant d'enregistrer. */
  videoLinks: {
    check: (url: string, context: 'usage' | 'hero') => postJson<VideoLinkInfo>(`${BASE}/video-link`, { url, context }),
  },
  // Promotions (écran /admin/promotions) : pourcentage, portée, dates. Le pourcentage et la portée ne changent plus après la création.
  promotions: {
    create: (input: PromotionCreateInput) => postJson<{ id: string; campaignId: string | null }>(`${BASE}/promotions`, input),
    /** Prévient les abonnées (une seule annonce par promotion). */
    announce: (id: string) => postJson<{ campaignId: string; created: boolean }>(`${BASE}/promotions/${encodeURIComponent(id)}/announce`),
    update: (id: string, input: PromotionUpdateInput) => patchJson<{ id: string }>(`${BASE}/promotions/${encodeURIComponent(id)}`, input),
    stop: (id: string) => postJson<{ id: string }>(`${BASE}/promotions/${encodeURIComponent(id)}/stop`),
  },
  // Newsletter : abonnées et annonces de promotion (écrans /admin/abonnes et /admin/campagnes).
  newsletter: {
    deleteSubscriber: (id: string) => deleteJson<{ id: string }>(`${BASE}/newsletter/subscribers/${encodeURIComponent(id)}`),
    /** Un lot d'une campagne ; l'écran rappelle tant qu'il reste des envois. */
    sendBatch: (campaignId: string) => postJson<BatchSummary>(`${BASE}/newsletter/campaigns/${encodeURIComponent(campaignId)}/send-batch`),
    cancelCampaign: (campaignId: string) => postJson<{ id: string }>(`${BASE}/newsletter/campaigns/${encodeURIComponent(campaignId)}/cancel`),
  },
  // Onglet Analytics : interrupteur des e-mails « Nouvelle visite » (l'export est un simple téléchargement, voir AnalyticsExportButtons).
  analytics: {
    setVisitorAlerts: (enabled: boolean) => putJson<{ enabled: boolean; cancelled: number }>(`${BASE}/analytics/alerts`, { enabled }),
  },
  uploads: {
    sign: (kind: UploadKind = 'image') => postJson<UploadSignature>(`${BASE}/uploads/sign`, { kind }),
  },
};
