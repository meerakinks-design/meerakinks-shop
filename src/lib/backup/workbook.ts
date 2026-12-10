import { buildExportTable, formatAbidjanDateTime, neutralizeFormula, ORDERS_EXPORT_COLUMNS, type ExportCell, type ExportOrder, type ExportTable } from '@/lib/orders-export';
import { isEmailOnlyPhone } from '@/lib/shop/phone';

// Classeur Excel de la sauvegarde hebdomadaire : de quoi LIRE ses chiffres sans outil technique (ce n'est pas une sauvegarde restaurable).
// Contient les coordonnées des clientes (choix de la propriétaire, 7 déc. 2026) : le message d'accompagnement demande de ne pas le transférer.
// Fonctions pures : le fichier .xlsx est écrit par workbook-xlsx.ts. Toute saisie d'une cliente passe par neutralizeFormula (injection de formules).

export interface WorkbookCustomer {
  fullName: string;
  phone: string;
  email: string | null;
  anonymizedAt: Date | null;
  createdAt: Date;
  orderCount: number;
}

export interface WorkbookProduct {
  name: string;
  sku: string | null;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  categoryName: string | null;
  price: number;
  salePrice: number | null;
  stock: number | null;
  variants: readonly { label: string; stock: number | null; isActive: boolean }[];
}

export interface WorkbookData {
  generatedAt: Date;
  orders: readonly ExportOrder[];
  /** Vrai si la liste des commandes a été coupée au maximum autorisé. */
  ordersTruncated: boolean;
  customers: readonly WorkbookCustomer[];
  products: readonly WorkbookProduct[];
  feedback?: readonly WorkbookFeedback[];
}

export interface WorkbookFeedback {
  createdAt: Date;
  siteRating: number;
  serviceRating: number | null;
  topics: readonly string[];
  message: string | null;
  verified: boolean;
  status: string;
  published: boolean;
  displayName: string | null;
  contact: string | null;
}

export interface SheetSpec {
  name: string;
  table: ExportTable;
  widths: number[];
}

const DAY_MS = 86_400_000;
const PRODUCT_STATUS_LABELS: Record<WorkbookProduct['status'], string> = { DRAFT: 'Brouillon', PUBLISHED: 'Publié', ARCHIVED: 'Archivé' };
const text = (value: string | null | undefined): string => neutralizeFormula((value ?? '').trim());

function sheet(name: string, columns: readonly { header: string; width: number }[], rows: ExportCell[][]): SheetSpec {
  return { name, table: { headers: columns.map((column) => column.header), rows }, widths: columns.map((column) => column.width) };
}

export function buildSummarySheet(data: WorkbookData): SheetSpec {
  const weekAgo = data.generatedAt.getTime() - 7 * DAY_MS;
  const weekOrders = data.orders.filter((order) => order.createdAt.getTime() >= weekAgo);
  const published = data.products.filter((product) => product.status === 'PUBLISHED');
  const soldOut = published.filter((product) => product.stock !== null && product.stock <= 0);
  const rows: ExportCell[][] = [
    ['Sauvegarde du (Abidjan)', formatAbidjanDateTime(data.generatedAt)],
    ['Commandes (total)', data.orders.length],
    ['Commandes des 7 derniers jours', weekOrders.length],
    ['Montant des commandes des 7 derniers jours (FCFA)', weekOrders.reduce((sum, order) => sum + (order.total ?? 0), 0)],
    ['Clientes', data.customers.length],
    ['Soins publiés', published.length],
    ['Soins publiés épuisés', soldOut.length],
    ...(data.feedback ? ([['Retours clients', data.feedback.length]] as ExportCell[][]) : []),
    ...(data.ordersTruncated ? ([['Attention', 'La feuille « Commandes » est limitée aux commandes les plus récentes : la sauvegarde restaurable, elle, est complète.']] as ExportCell[][]) : []),
  ];
  return sheet('Résumé', [{ header: 'Indicateur', width: 48 }, { header: 'Valeur', width: 34 }], rows);
}

export function buildOrdersSheet(data: WorkbookData): SheetSpec {
  const table = buildExportTable(data.orders);
  return { name: 'Commandes', table, widths: ORDERS_EXPORT_COLUMNS.map((column) => column.width) };
}

export function buildCustomersSheet(data: WorkbookData): SheetSpec {
  const rows = data.customers.map((customer): ExportCell[] => [
    text(customer.fullName),
    text(isEmailOnlyPhone(customer.phone) ? '' : customer.phone),
    text(customer.email),
    customer.orderCount,
    { at: customer.createdAt },
    customer.anonymizedAt ? { at: customer.anonymizedAt } : null,
  ]);
  return sheet(
    'Clientes',
    [{ header: 'Nom', width: 26 }, { header: 'Téléphone', width: 18 }, { header: 'Email', width: 30 }, { header: 'Commandes', width: 12 }, { header: 'Fiche créée le', width: 18 }, { header: 'Données effacées le', width: 18 }],
    rows,
  );
}

export function buildProductsSheet(data: WorkbookData): SheetSpec {
  const rows = data.products.map((product): ExportCell[] => [
    text(product.name),
    text(product.sku),
    text(product.categoryName),
    PRODUCT_STATUS_LABELS[product.status],
    product.price,
    product.salePrice,
    product.stock === null ? 'Non suivi' : product.stock,
    text(product.variants.map((variant) => `${variant.label}${variant.isActive ? '' : ' (inactive)'} : ${variant.stock === null ? 'non suivi' : variant.stock}`).join('\n')),
  ]);
  return sheet(
    'Soins et stock',
    [{ header: 'Soin', width: 32 }, { header: 'Référence', width: 14 }, { header: 'Catégorie', width: 20 }, { header: 'Statut', width: 12 }, { header: 'Prix (FCFA)', width: 12 }, { header: 'Prix promo (FCFA)', width: 16 }, { header: 'Stock', width: 12 }, { header: 'Options et stock', width: 36 }],
    rows,
  );
}

export function buildFeedbackSheet(feedback: readonly WorkbookFeedback[]): SheetSpec {
  const rows = feedback.map((entry): ExportCell[] => [
    { at: entry.createdAt },
    entry.siteRating,
    entry.serviceRating,
    text(entry.topics.join(', ')),
    text(entry.message),
    entry.verified ? 'Oui' : 'Non',
    entry.status,
    entry.published ? 'Oui' : 'Non',
    text(entry.displayName),
    text(entry.contact),
  ]);
  return sheet(
    'Retours clients',
    [{ header: 'Date', width: 18 }, { header: 'Note site', width: 10 }, { header: 'Note service', width: 12 }, { header: 'À améliorer', width: 30 }, { header: 'Message', width: 50 }, { header: 'Client vérifié', width: 14 }, { header: 'Suivi', width: 12 }, { header: 'Publié', width: 10 }, { header: 'Prénom affiché', width: 16 }, { header: 'Contact', width: 24 }],
    rows,
  );
}

/** Les feuilles du classeur, dans l'ordre de lecture. Une feuille « Retours clients » n'existe que si la liste est fournie. */
export function buildWorkbookSheets(data: WorkbookData): SheetSpec[] {
  return [buildSummarySheet(data), buildOrdersSheet(data), buildCustomersSheet(data), buildProductsSheet(data), ...(data.feedback ? [buildFeedbackSheet(data.feedback)] : [])];
}
