// Reçu de commande façon ticket de caisse, dessiné en canvas puis exporté en PNG, au format de l'imprimante à tickets POS-58 (papier 58 mm :
// 384 points de large, texte noir sur fond blanc, ~32 caractères par ligne, logo de la marque en haut).
// Une seule source de dessin : l'image de l'animation d'impression, le fichier téléchargé par la cliente et le PNG joint à l'e-mail de la
// vendeuse (dessiné côté serveur par integrations/receipt-image.ts) viennent du MÊME code, ils ne peuvent pas diverger.
//
// Règles du cahier respectées : aucun paiement n'est présenté comme reçu (RM-10, RM-25), frais et total
// « à confirmer » tant qu'ils ne sont pas fixés (RM-03), pied « ne constitue pas une facture » (P-35).
// Le reçu ne contient aucune donnée personnelle du client (ni nom, ni téléphone, ni adresse précise).

import { ORDER_NOTICE_CONFIRMATION_INTRO, ORDER_NOTICE_CONFIRMATION_STEPS, ORDER_THANKS, deliveryFeeText, totalText } from '@/content/livraison';
import { RECEIPT_PAID_TEXT, RECEIPT_TEXT, upfrontLabel } from '@/content/receipt';
import { BRAND_TICKET_LOGO_SRC } from '@/lib/constants/brand';
import { cld } from '@/lib/cloudinary-static';
import { formatFcfa } from '@/lib/money';
import type { OrderRecap } from '@/lib/shop/order-types';
import { TICKET_FONT_FAMILY } from '@/lib/shop/receipt-font-name';
import { formatKilograms } from '@/lib/shop/shipping-weight';

// ---------------------------------------------------------------------------
// Modèle (pur, testable sans navigateur)
// ---------------------------------------------------------------------------

export interface TicketLine {
  /** « 2 × Sérum éclat » */
  label: string;
  total: string;
  /** « 10 000 FCFA l’unité » : le prix unitaire figure sur chaque ligne, quelle que soit la quantité. */
  unitNote: string;
}

export interface TicketTotal {
  label: string;
  value: string;
  emphasis: boolean;
}

export interface TicketModel {
  shopName: string;
  title: string;
  issuedLabel: string;
  reference: string;
  placeLabel: string;
  lines: TicketLine[];
  totals: TicketTotal[];
  stamp: string;
  stampNote: string;
  /** « pending » : tampon d'alerte (commande enregistrée) ; « confirmed » : tampon de la marque (commande prise en charge) ; « paid » : paiement vérifié et enregistré. */
  stampTone: 'pending' | 'confirmed' | 'paid';
  stepsIntro: string;
  steps: string[];
  thanks: string;
  footer: string;
  /** Texte encodé dans le code-barres : la référence de la commande. */
  barcodeText: string;
}

/** Le formatage français insère des espaces fines insécables que beaucoup de polices monospace ne dessinent pas. */
export const plain = (text: string): string => text.replace(/[\u202f\u00a0]/g, ' ');

const money = (amount: number): string => plain(formatFcfa(amount));
const moneyOrPending = (amount: number | null): string => (amount === null ? RECEIPT_TEXT.toConfirm : money(amount));

/** « 18 nov. 2026 · 06:26 », à l'heure d'Abidjan quel que soit le fuseau de l'appareil. */
export function formatIssuedAt(date: Date): string {
  const parts = new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'Africa/Abidjan',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('day')} ${part('month')} ${part('year')} · ${part('hour')}:${part('minute')}`;
}

/** Montant reçu valide (FCFA entier > 0) ou null : le reçu « paiement reçu » ne se dessine que sur un montant réellement enregistré. */
const validPaidAmount = (value: number | null | undefined): number | null => (typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null);

export function buildTicketModel(
  order: OrderRecap,
  options: { shopName?: string | undefined; issuedAt: Date; confirmed?: boolean | undefined; paidAmount?: number | null | undefined },
): TicketModel {
  const confirmed = options.confirmed === true;
  const paidAmount = validPaidAmount(options.paidAmount);
  const paidText = paidAmount === null ? null : money(paidAmount);
  const remaining = paidAmount === null || order.total === null ? null : Math.max(order.total - paidAmount, 0);
  const remainingText = remaining !== null && remaining > 0 ? money(remaining) : null;
  const weight = order.zoneType === 'INTERNATIONAL' ? (order.parcelWeightGrams ?? null) : null;
  const totals: TicketTotal[] = [
    { label: RECEIPT_TEXT.subtotalLabel, value: money(order.subtotal), emphasis: false },
    ...(weight === null ? [] : [{ label: RECEIPT_TEXT.parcelWeightLabel, value: plain(formatKilograms(weight)), emphasis: false }]),
    { label: RECEIPT_TEXT.deliveryFeeLabel, value: plain(deliveryFeeText(order.zoneType, order.deliveryFee, RECEIPT_TEXT.toConfirm, weight)), emphasis: false },
    { label: RECEIPT_TEXT.totalLabel, value: plain(totalText(order.zoneType, order.deliveryFee, order.total, RECEIPT_TEXT.toConfirm)), emphasis: true },
    { label: upfrontLabel(order.zoneType), value: moneyOrPending(order.upfrontAmount), emphasis: false },
  ];
  if (paidText !== null) {
    totals.push({ label: RECEIPT_PAID_TEXT.receivedLabel, value: paidText, emphasis: false });
    if (remaining !== null) totals.push({ label: RECEIPT_PAID_TEXT.remainingLabel, value: money(remaining), emphasis: true });
  }
  const paidSteps: string[] = [...RECEIPT_PAID_TEXT.steps];
  if (order.zoneType === 'ABIDJAN' && remainingText !== null) paidSteps.splice(1, 0, RECEIPT_PAID_TEXT.balanceStep(remainingText));
  return {
    shopName: plain(options.shopName?.trim() || RECEIPT_TEXT.fallbackShopName),
    title: RECEIPT_TEXT.title,
    issuedLabel: formatIssuedAt(options.issuedAt),
    reference: order.reference,
    placeLabel: plain(order.placeLabel),
    lines: order.lines.map((line) => ({
      label: plain(`${line.quantity} × ${line.name}`),
      total: money(line.lineTotal),
      unitNote: `${money(line.unitPrice)} l’unité`,
    })),
    totals,
    stamp: paidText !== null ? RECEIPT_PAID_TEXT.stamp : confirmed ? RECEIPT_TEXT.confirmedStamp : RECEIPT_TEXT.stamp,
    stampNote: paidText !== null ? RECEIPT_PAID_TEXT.note(paidText, remainingText, remaining === 0) : confirmed ? RECEIPT_TEXT.confirmedStampNote : RECEIPT_TEXT.stampNote,
    stampTone: paidText !== null ? 'paid' : confirmed ? 'confirmed' : 'pending',
    stepsIntro: paidText !== null ? RECEIPT_PAID_TEXT.stepsIntro : confirmed ? RECEIPT_TEXT.confirmedStepsIntro : ORDER_NOTICE_CONFIRMATION_INTRO,
    steps: paidText !== null ? paidSteps : confirmed ? [...RECEIPT_TEXT.confirmedSteps] : [...ORDER_NOTICE_CONFIRMATION_STEPS],
    thanks: ORDER_THANKS,
    footer: RECEIPT_TEXT.footer,
    barcodeText: order.reference,
  };
}

/** Nom du fichier téléchargé. La référence est déjà au format sûr CMD-XXXXXXXX. */
export const receiptFilename = (reference: string, confirmed = false, paid = false): string =>
  `recu-${reference}${paid ? '-paye' : confirmed ? '-confirme' : ''}.png`;

/** Texte alternatif de l'image du ticket : « paiement reçu » seulement si un paiement vérifié est enregistré. */
export function ticketAltText(order: OrderRecap, paidAmount?: number | null): string {
  const total = order.total === null ? `sous-total ${money(order.subtotal)}, frais et total à confirmer` : `total ${money(order.total)}`;
  const paid = validPaidAmount(paidAmount);
  return `Reçu de commande ${order.reference} : ${total}. ${paid === null ? 'Paiement non reçu à ce stade.' : RECEIPT_PAID_TEXT.alt(money(paid))}`;
}

// ---------------------------------------------------------------------------
// Code-barres Code 39 (lisible par n'importe quel lecteur ; la référence n'utilise que A-Z, 0-9 et « - »)
// ---------------------------------------------------------------------------

// 9 éléments par caractère (barre, espace, barre…) : n = étroit, w = large. Toujours 3 larges sur 9.
const CODE39: Readonly<Record<string, string>> = {
  '0': 'nnnwwnwnn', '1': 'wnnwnnnnw', '2': 'nnwwnnnnw', '3': 'wnwwnnnnn', '4': 'nnnwwnnnw',
  '5': 'wnnwwnnnn', '6': 'nnwwwnnnn', '7': 'nnnwnnwnw', '8': 'wnnwnnwnn', '9': 'nnwwnnwnn',
  A: 'wnnnnwnnw', B: 'nnwnnwnnw', C: 'wnwnnwnnn', D: 'nnnnwwnnw', E: 'wnnnwwnnn',
  F: 'nnwnwwnnn', G: 'nnnnnwwnw', H: 'wnnnnwwnn', I: 'nnwnnwwnn', J: 'nnnnwwwnn',
  K: 'wnnnnnnww', L: 'nnwnnnnww', M: 'wnwnnnnwn', N: 'nnnnwnnww', O: 'wnnnwnnwn',
  P: 'nnwnwnnwn', Q: 'nnnnnnwww', R: 'wnnnnnwwn', S: 'nnwnnnwwn', T: 'nnnnwnwwn',
  U: 'wwnnnnnnw', V: 'nwwnnnnnw', W: 'wwwnnnnnn', X: 'nwnnwnnnw', Y: 'wwnnwnnnn',
  Z: 'nwwnwnnnn', '-': 'nwnnnnwnw', '.': 'wwnnnnwnn', ' ': 'nwwnnnwnn', '*': 'nwnnwnwnn',
};

export const CODE39_TABLE = CODE39;

export interface BarcodeRun {
  bar: boolean;
  wide: boolean;
}

export const isCode39Text = (text: string): boolean => text.length > 0 && [...text].every((char) => char !== '*' && char in CODE39);

/** Éléments du code (départ « * », texte, arrêt « * », un espace étroit entre deux caractères) ; null si non encodable. */
export function code39Runs(text: string): BarcodeRun[] | null {
  if (!isCode39Text(text)) return null;
  const runs: BarcodeRun[] = [];
  [...`*${text}*`].forEach((char, index) => {
    if (index > 0) runs.push({ bar: false, wide: false });
    [...(CODE39[char] as string)].forEach((element, position) => runs.push({ bar: position % 2 === 0, wide: element === 'w' }));
  });
  return runs;
}

// ---------------------------------------------------------------------------
// Découpage du texte (pur : la mesure est injectée)
// ---------------------------------------------------------------------------

export function wrapText(text: string, maxWidth: number, measure: (value: string) => number): string[] {
  const lines: string[] = [];
  let current = '';
  const push = (value: string) => {
    if (value) lines.push(value);
  };
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const candidate = current ? `${current} ${word}` : word;
    if (measure(candidate) <= maxWidth) {
      current = candidate;
      continue;
    }
    push(current);
    current = '';
    if (measure(word) <= maxWidth) {
      current = word;
      continue;
    }
    // Mot plus large que la ligne : on le coupe au caractère.
    let chunk = '';
    for (const char of word) {
      if (measure(chunk + char) > maxWidth && chunk) {
        lines.push(chunk);
        chunk = '';
      }
      chunk += char;
    }
    current = chunk;
  }
  push(current);
  return lines;
}

/** Limite le nombre de lignes ; la dernière se termine par « … » quand du texte est coupé. */
export function clampLines(lines: string[], max: number, measure: (value: string) => number, maxWidth: number): string[] {
  if (lines.length <= max) return lines;
  const kept = lines.slice(0, max);
  let last = kept[max - 1] ?? '';
  while (last.length > 1 && measure(`${last}…`) > maxWidth) last = last.slice(0, -1);
  kept[max - 1] = `${last.trimEnd()}…`;
  return kept;
}

// ---------------------------------------------------------------------------
// Dessin (navigateur ET serveur : le même code, une fabrique de canvas est injectée)
// ---------------------------------------------------------------------------

/** Ce que le dessin attend d'un canvas : celui du navigateur ou celui de @napi-rs/canvas côté serveur. */
export interface TicketCanvas {
  width: number;
  height: number;
  getContext(type: '2d'): CanvasRenderingContext2D | null;
}
export type CanvasFactory = (width: number, height: number) => TicketCanvas;

/** Logo de la marque, déjà converti en noir (voir `prepareLogo`) et à la taille du ticket. */
export interface TicketLogo {
  canvas: TicketCanvas;
  /** Dimensions LOGIQUES (avant `TICKET_SCALE`). */
  width: number;
  height: number;
}

export interface TicketTheme {
  ink: string;
  muted: string;
  accent: string;
  /** Tampon de la version « commande confirmée » ou « paiement reçu ». */
  success: string;
}

/** Ticket à imprimer : tout en noir pur (une imprimante thermique ne rend pas les gris fins), seul le tampon garde sa couleur (assez sombre pour sortir en noir). */
export const THERMAL_THEME: TicketTheme = { ink: '#000000', muted: '#000000', accent: '#a3200f', success: '#1f5a1f' };
const FALLBACK_SCREEN_THEME: TicketTheme = { ink: '#231f1c', muted: '#4a423c', accent: '#b42318', success: '#2f6b2f' };

/** Couleurs de la charte pour l'aperçu à l'écran (animation d'impression). Le fichier téléchargé et le PNG de l'e-mail utilisent THERMAL_THEME. */
export function readTicketTheme(): TicketTheme {
  if (typeof document === 'undefined') return FALLBACK_SCREEN_THEME;
  const style = getComputedStyle(document.documentElement);
  const token = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
  return {
    ink: token('--color-text', FALLBACK_SCREEN_THEME.ink),
    muted: token('--color-text-muted', FALLBACK_SCREEN_THEME.muted),
    accent: token('--color-danger', FALLBACK_SCREEN_THEME.accent),
    // La teinte du jeton --color-success est claire : on la fonce pour que le tampon reste lisible sur le papier.
    success: FALLBACK_SCREEN_THEME.success,
  };
}

const MONO = `"${TICKET_FONT_FAMILY}", "DejaVu Sans Mono", Menlo, Consolas, "Courier New", monospace`;
const PAPER_TOP = '#fffefb';
const PAPER_BOTTOM = '#f5f1e8';

/**
 * Format POS-58 : 58 mm de papier = 384 points imprimables (203 dpi). La largeur LOGIQUE est ce nombre de points ; l'image exportée est 2 fois plus
 * large (768 px) : le pilote de l'imprimante la réduit d'un facteur exact, les traits restent nets. Caractères : 18 px de haut → ~32 par ligne.
 */
export const TICKET_WIDTH = 384;
export const TICKET_SCALE = 2;
const PAD = 16;
const TOOTH = 12;
const TOOTH_DEPTH = 6;
const MAX_NAME_LINES = 4;
const LOGO_WIDTH = 300;
/** Largeur d'image (px, échelle comprise) demandée au logo avant conversion en noir. */
export const LOGO_SOURCE_WIDTH = 800;
const SIZE = { small: 15, body: 18, big: 22, title: 17, note: 14 } as const;
const LINE = 23;
/** Code 39 : (étroit, large, espace entre caractères) en points, du plus gros au plus fin ; on prend le premier qui tient. */
const BARCODE_GEOMETRIES = [[3, 7, 3], [2, 5, 2], [2, 4, 1], [1, 3, 1]] as const;

interface Painter {
  ctx: CanvasRenderingContext2D;
  draw: boolean;
}

function setFont(ctx: CanvasRenderingContext2D, size: number, weight = 400): void {
  ctx.font = `${weight} ${size}px ${MONO}`;
}

/** Texte espacé lettre à lettre (le support de `letterSpacing` varie selon les navigateurs). */
function spacedWidth(ctx: CanvasRenderingContext2D, text: string, spacing: number): number {
  return [...text].reduce((sum, char) => sum + ctx.measureText(char).width + spacing, 0) - spacing;
}

function paintSpaced(p: Painter, text: string, centerX: number, y: number, size: number, weight: number, color: string, spacing: number): void {
  setFont(p.ctx, size, weight);
  if (!p.draw) return;
  p.ctx.fillStyle = color;
  p.ctx.textAlign = 'left';
  let x = centerX - spacedWidth(p.ctx, text, spacing) / 2;
  for (const char of text) {
    p.ctx.fillText(char, x, y);
    x += p.ctx.measureText(char).width + spacing;
  }
}

function paintText(p: Painter, text: string, x: number, y: number, size: number, weight: number, color: string, align: CanvasTextAlign = 'left'): void {
  setFont(p.ctx, size, weight);
  if (!p.draw) return;
  p.ctx.fillStyle = color;
  p.ctx.textAlign = align;
  p.ctx.fillText(text, x, y);
}

/** Séparateur en pointillés : trait de 2 points (un trait d'1 point disparaît à l'impression thermique). */
function paintRule(p: Painter, y: number, color: string): void {
  if (!p.draw) return;
  const { ctx } = p;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  ctx.moveTo(PAD, y);
  ctx.lineTo(TICKET_WIDTH - PAD, y);
  ctx.stroke();
  ctx.restore();
}

/** Géométrie du code-barres : la première (barres les plus larges) qui tient dans la largeur utile. */
export function barcodeGeometry(runs: BarcodeRun[], available: number): { narrow: number; wide: number; gap: number; total: number } {
  const widthAt = (narrow: number, wide: number) => runs.reduce((sum, run) => sum + (run.wide ? wide : narrow), 0);
  for (const [narrow, wide, gap] of BARCODE_GEOMETRIES) {
    // Les « espaces entre caractères » sont des éléments étroits dans `runs` : on les remplace par `gap`.
    const gaps = runs.filter((run, index) => !run.bar && !run.wide && index % 10 === 9).length;
    const total = widthAt(narrow, wide) - gaps * narrow + gaps * gap;
    if (total <= available) return { narrow, wide, gap, total };
  }
  const [narrow, wide, gap] = [1, 3, 1] as const;
  return { narrow, wide, gap, total: widthAt(narrow, wide) };
}

function paintBarcode(p: Painter, runs: BarcodeRun[], y: number, height: number, color: string): void {
  const geometry = barcodeGeometry(runs, TICKET_WIDTH - PAD * 2);
  if (!p.draw) return;
  const { ctx } = p;
  ctx.fillStyle = color;
  let x = (TICKET_WIDTH - geometry.total) / 2;
  runs.forEach((run, index) => {
    const isGap = !run.bar && !run.wide && index % 10 === 9;
    const w = isGap ? geometry.gap : run.wide ? geometry.wide : geometry.narrow;
    if (run.bar) ctx.fillRect(x, y, w, height);
    x += w;
  });
}

/** Texte centré sur plusieurs lignes ; renvoie la hauteur utilisée. */
function paintCentered(p: Painter, lines: string[], center: number, y: number, size: number, weight: number, color: string, lineHeight: number): number {
  lines.forEach((text, index) => paintText(p, text, center, y + index * lineHeight, size, weight, color, 'center'));
  return lines.length * lineHeight;
}

/** Dessine tout le ticket ; en mode mesure (`draw` faux) ne peint rien et renvoie seulement la hauteur utile. */
function paintTicket(p: Painter, model: TicketModel, theme: TicketTheme, logo: TicketLogo | null): number {
  const { ctx } = p;
  const center = TICKET_WIDTH / 2;
  const inner = TICKET_WIDTH - PAD * 2;
  const measure = (size: number, weight: number) => (value: string) => {
    setFont(ctx, size, weight);
    return ctx.measureText(value).width;
  };
  let y = 14;

  // --- En-tête : le logo de la marque ; à défaut (logo introuvable), le nom en lettres espacées ---
  if (logo) {
    if (p.draw) ctx.drawImage(logo.canvas as unknown as CanvasImageSource, (TICKET_WIDTH - logo.width) / 2, y, logo.width, logo.height);
    y += logo.height + 18;
  } else {
    let size = SIZE.big;
    setFont(ctx, size, 700);
    while (size > 12 && spacedWidth(ctx, model.shopName.toUpperCase(), 2) > inner) {
      size -= 1;
      setFont(ctx, size, 700);
    }
    y += size;
    paintSpaced(p, model.shopName.toUpperCase(), center, y, size, 700, theme.ink, 2);
    y += 20;
  }
  paintSpaced(p, model.title, center, y, SIZE.title, 700, theme.ink, 2);
  y += 24;
  paintText(p, model.issuedLabel, center, y, SIZE.small, 400, theme.muted, 'center');
  y += 16;
  paintRule(p, y, theme.ink);
  y += 26;

  // --- Référence et destination ---
  paintText(p, RECEIPT_TEXT.referenceLabel, PAD, y, SIZE.small, 400, theme.muted);
  paintText(p, model.reference, TICKET_WIDTH - PAD, y, SIZE.body, 700, theme.ink, 'right');
  y += 26;
  if (model.placeLabel) {
    const placeWidth = inner - 104;
    const placeLines = clampLines(wrapText(model.placeLabel, placeWidth, measure(SIZE.small + 1, 400)), 3, measure(SIZE.small + 1, 400), placeWidth);
    paintText(p, RECEIPT_TEXT.deliveryLabel, PAD, y, SIZE.small, 400, theme.muted);
    placeLines.forEach((line, index) => paintText(p, line, TICKET_WIDTH - PAD, y + index * 20, SIZE.small + 1, 400, theme.ink, 'right'));
    y += placeLines.length * 20 + 2;
  }
  paintRule(p, y, theme.ink);
  y += 28;

  // --- Articles : le nom sur toute la largeur, puis « prix unitaire …… total » ---
  for (const line of model.lines) {
    const nameLines = clampLines(wrapText(line.label, inner, measure(SIZE.body, 400)), MAX_NAME_LINES, measure(SIZE.body, 400), inner);
    nameLines.forEach((text, index) => paintText(p, text, PAD, y + index * LINE, SIZE.body, 400, theme.ink));
    y += (nameLines.length - 1) * LINE + 23;
    paintText(p, line.unitNote, PAD + 18, y, SIZE.small, 400, theme.muted);
    paintText(p, line.total, TICKET_WIDTH - PAD, y, SIZE.body, 700, theme.ink, 'right');
    y += 32;
  }
  y -= 10;
  paintRule(p, y, theme.ink);
  y += 28;

  // --- Montants : « libellé …… valeur » sur une ligne, ou sur deux si les deux ne tiennent pas côte à côte ---
  for (const row of model.totals) {
    const size = row.emphasis ? SIZE.big : SIZE.body - 1;
    const valueWeight = row.emphasis ? 700 : 600;
    const labelWeight = row.emphasis ? 700 : 400;
    const fits = measure(size, labelWeight)(row.label) + measure(size, valueWeight)(row.value) + 14 <= inner;
    if (row.emphasis) y += 6;
    paintText(p, row.label, PAD, y, size, labelWeight, row.emphasis ? theme.ink : theme.muted);
    if (fits) {
      paintText(p, row.value, TICKET_WIDTH - PAD, y, size, valueWeight, theme.ink, 'right');
      y += row.emphasis ? 32 : 27;
    } else {
      y += size + 6;
      paintText(p, row.value, TICKET_WIDTH - PAD, y, size, valueWeight, theme.ink, 'right');
      y += row.emphasis ? 32 : 28;
    }
  }
  y += 2;
  paintRule(p, y, theme.ink);
  y += 26;

  // --- Tampon : « paiement non reçu » (RM-10, RM-25) ; vert après confirmation par l'équipe ou après un paiement vérifié. Droit : un texte penché devient crénelé en thermique. ---
  const stampColor = model.stampTone === 'pending' ? theme.accent : theme.success;
  const stampWidth = inner - 8;
  const noteLines = clampLines(wrapText(model.stampNote, stampWidth - 28, measure(SIZE.small, 400)), 3, measure(SIZE.small, 400), stampWidth - 28);
  const stampHeight = 28 + 26 + noteLines.length * 19 + 8;
  if (p.draw) {
    const left = (TICKET_WIDTH - stampWidth) / 2;
    ctx.save();
    ctx.strokeStyle = stampColor;
    ctx.lineWidth = 3;
    roundedRectPath(ctx, left, y, stampWidth, stampHeight, 6);
    ctx.stroke();
    ctx.lineWidth = 1.5;
    roundedRectPath(ctx, left + 5, y + 5, stampWidth - 10, stampHeight - 10, 3);
    ctx.stroke();
    ctx.restore();
    const sub: Painter = { ctx, draw: true };
    let stampSize = SIZE.body + 1;
    setFont(ctx, stampSize, 700);
    while (stampSize > 12 && spacedWidth(ctx, model.stamp, 1) > stampWidth - 28) {
      stampSize -= 1;
      setFont(ctx, stampSize, 700);
    }
    paintSpaced(sub, model.stamp, center, y + 36, stampSize, 700, stampColor, 1);
    noteLines.forEach((text, index) => paintText(sub, text, center, y + 62 + index * 19, SIZE.small, 400, stampColor, 'center'));
  }
  y += stampHeight + 28;

  // --- Étapes suivantes (textes de content/livraison.ts) ; absentes d'une vente remise en main propre ---
  const introLines = model.stepsIntro ? wrapText(model.stepsIntro, inner, measure(SIZE.small, 400)) : [];
  introLines.forEach((text, index) => paintText(p, text, PAD, y + index * 20, SIZE.small, 400, theme.muted));
  y += introLines.length > 0 ? introLines.length * 20 + 6 : 0;
  for (const step of model.steps) {
    const stepLines = wrapText(step, inner - 20, measure(SIZE.small, 400));
    paintText(p, '›', PAD + 2, y, SIZE.small, 700, theme.ink);
    stepLines.forEach((text, index) => paintText(p, text, PAD + 20, y + index * 20, SIZE.small, 400, theme.ink));
    y += stepLines.length * 20 + 5;
  }
  y += introLines.length > 0 || model.steps.length > 0 ? 14 : 0;

  // --- Code-barres de la référence ---
  const runs = code39Runs(model.barcodeText);
  if (runs) {
    paintBarcode(p, runs, y, 56, theme.ink);
    y += 56 + 22;
    paintSpaced(p, model.barcodeText, center, y, SIZE.small + 1, 700, theme.ink, 3);
    y += 30;
  }

  // --- Pied ---
  paintRule(p, y - 10, theme.ink);
  y += 18;
  const thanksLines = wrapText(model.thanks, inner, measure(SIZE.body, 700));
  y += paintCentered(p, thanksLines, center, y, SIZE.body, 700, theme.ink, 23);
  y += 2;
  const footerLines = wrapText(model.footer, inner, measure(SIZE.note, 400));
  y += paintCentered(p, footerLines, center, y, SIZE.note, 400, theme.muted, 18);

  // Marge blanche sous le dernier texte : l'imprimante avance le papier avant la coupe.
  return y + TOOTH_DEPTH + 40;
}

/** Petit générateur déterministe : la texture du papier est la même à chaque rendu d'une même commande. */
function seededRandom(seed: string): () => number {
  let state = 0;
  for (const char of seed) state = (Math.imul(state, 31) + char.charCodeAt(0)) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sawtoothPath(ctx: CanvasRenderingContext2D, height: number): void {
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(TICKET_WIDTH, 0);
  ctx.lineTo(TICKET_WIDTH, height - TOOTH_DEPTH);
  const teeth = Math.round(TICKET_WIDTH / TOOTH);
  const step = TICKET_WIDTH / teeth;
  for (let i = 0; i < teeth; i += 1) {
    const xRight = TICKET_WIDTH - i * step;
    ctx.lineTo(xRight - step / 2, height);
    ctx.lineTo(xRight - step, height - TOOTH_DEPTH);
  }
  ctx.closePath();
}

/** Rectangle à coins arrondis sans `roundRect` (absent des navigateurs un peu anciens). */
function roundedRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Logo → noir sur fond transparent, à la taille du ticket. Une imprimante thermique ne sait imprimer que du noir : l'orange du logo, trop clair,
 * disparaîtrait. Tout ce qui est coloré devient noir. « Kinks » (orange foncé) chevauche « Meëra » (orange clair) : en noir ils fusionneraient,
 * on laisse donc un liseré blanc autour des lettres foncées là où elles croisent les claires, comme sur le logo en couleurs.
 */
const DARK_LUMINANCE = 140;
const HALO_RADIUS = 7;
export function prepareLogo(factory: CanvasFactory, source: CanvasImageSource, sourceWidth: number, sourceHeight: number): TicketLogo | null {
  if (!(sourceWidth > 0) || !(sourceHeight > 0)) return null;
  const width = Math.round(LOGO_WIDTH * TICKET_SCALE);
  const height = Math.max(1, Math.round((width * sourceHeight) / sourceWidth));
  const canvas = factory(width, height);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);
  const image = ctx.getImageData(0, 0, width, height);
  const px = image.data;
  const pixels = width * height;
  const darkness = new Float32Array(pixels);
  const dark = new Uint8Array(pixels);
  for (let n = 0; n < pixels; n += 1) {
    const i = n * 4;
    const luminance = 0.299 * (px[i] ?? 255) + 0.587 * (px[i + 1] ?? 255) + 0.114 * (px[i + 2] ?? 255);
    darkness[n] = Math.min(1, Math.max(0, (235 - luminance) / 60));
    if (luminance < DARK_LUMINANCE) dark[n] = 1;
  }
  for (let n = 0; n < pixels; n += 1) {
    const i = n * 4;
    let alpha = darkness[n] ?? 0;
    if (alpha > 0 && !dark[n]) {
      const x = n % width;
      const y = (n - x) / width;
      search: for (let dy = -HALO_RADIUS; dy <= HALO_RADIUS; dy += 1) {
        const yy = y + dy;
        if (yy < 0 || yy >= height) continue;
        for (let dx = -HALO_RADIUS; dx <= HALO_RADIUS; dx += 1) {
          const xx = x + dx;
          if (xx >= 0 && xx < width && dark[yy * width + xx]) {
            alpha = 0;
            break search;
          }
        }
      }
    }
    px[i] = 0;
    px[i + 1] = 0;
    px[i + 2] = 0;
    px[i + 3] = Math.round(alpha * 255);
  }
  ctx.putImageData(image, 0, 0);
  return { canvas, width: LOGO_WIDTH, height: height / TICKET_SCALE };
}

export type TicketStyle = 'paper' | 'flat';

/**
 * Le ticket seul. « flat » : fond blanc uni, bords droits, noir pur : le fichier à imprimer, à télécharger et à joindre à l'e-mail.
 * « paper » : papier crème avec grain et dents de scie : l'aperçu de l'animation d'impression à l'écran.
 */
export function renderTicketCanvas(factory: CanvasFactory, model: TicketModel, theme: TicketTheme, logo: TicketLogo | null, style: TicketStyle = 'flat'): TicketCanvas {
  const scratch = factory(1, 1).getContext('2d');
  if (!scratch) throw new Error('Canvas indisponible');
  scratch.scale(TICKET_SCALE, TICKET_SCALE);
  const height = Math.ceil(paintTicket({ ctx: scratch, draw: false }, model, theme, logo));

  const canvas = factory(Math.ceil(TICKET_WIDTH * TICKET_SCALE), Math.ceil(height * TICKET_SCALE));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas indisponible');
  ctx.scale(TICKET_SCALE, TICKET_SCALE);

  if (style === 'flat') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, TICKET_WIDTH, height);
    paintTicket({ ctx, draw: true }, model, theme, logo);
    return canvas;
  }

  // Papier : dégradé chaud, dents de scie en bas, fin grain.
  ctx.save();
  sawtoothPath(ctx, height);
  ctx.clip();
  const paper = ctx.createLinearGradient(0, 0, 0, height);
  paper.addColorStop(0, PAPER_TOP);
  paper.addColorStop(1, PAPER_BOTTOM);
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, TICKET_WIDTH, height);
  const random = seededRandom(model.reference);
  for (let i = 0; i < 1100; i += 1) {
    ctx.fillStyle = `rgba(70, 55, 40, ${(0.02 + random() * 0.04).toFixed(3)})`;
    ctx.fillRect(random() * TICKET_WIDTH, random() * height, 1, 1);
  }
  paintTicket({ ctx, draw: true }, model, theme, logo);
  ctx.restore();
  return canvas;
}

// ---------------------------------------------------------------------------
// Navigateur : polices, logo, export
// ---------------------------------------------------------------------------

const browserCanvas: CanvasFactory = (width, height) => {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width);
  canvas.height = Math.ceil(height);
  return canvas;
};

const base64ToBytes = (base64: string): ArrayBuffer => Uint8Array.from(atob(base64), (char) => char.charCodeAt(0)).buffer as ArrayBuffer;

let fontsReady: Promise<void> | null = null;
/** Charge la police du ticket (une fois). Un échec n'est pas bloquant : le ticket se dessine alors avec une police monospace de l'appareil. */
function ensureTicketFonts(): Promise<void> {
  fontsReady ??= (async () => {
    if (typeof FontFace === 'undefined' || !document.fonts) return;
    const fonts = await import('./receipt-font');
    const faces = [
      new FontFace(TICKET_FONT_FAMILY, base64ToBytes(fonts.TICKET_FONT_REGULAR_BASE64), { weight: '400' }),
      new FontFace(TICKET_FONT_FAMILY, base64ToBytes(fonts.TICKET_FONT_BOLD_BASE64), { weight: '700' }),
    ];
    await Promise.all(faces.map((face) => face.load()));
    faces.forEach((face) => document.fonts.add(face));
  })().catch(() => {
    fontsReady = null;
  });
  return fontsReady;
}

const LOGO_TIMEOUT_MS = 6000;
let logoImage: Promise<HTMLImageElement | null> | null = null;
function loadImageFrom(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    const timer = window.setTimeout(() => resolve(null), LOGO_TIMEOUT_MS);
    image.crossOrigin = 'anonymous';
    image.onload = () => {
      window.clearTimeout(timer);
      resolve(image.naturalWidth > 0 ? image : null);
    };
    image.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    image.src = src;
  });
}
/**
 * Charge le logo : Cloudinary d'abord, puis le fichier du site (tant que `npm run media:sync` n'a pas envoyé le logo du ticket, Cloudinary répond 404).
 * Introuvable partout : null, le ticket affiche alors le nom de la boutique.
 */
function loadLogoImage(): Promise<HTMLImageElement | null> {
  logoImage ??= (async () => {
    const preferred = cld(BRAND_TICKET_LOGO_SRC, { width: LOGO_SOURCE_WIDTH });
    const image = (await loadImageFrom(preferred)) ?? (preferred === BRAND_TICKET_LOGO_SRC ? null : await loadImageFrom(BRAND_TICKET_LOGO_SRC));
    if (!image) logoImage = null; // on réessaiera au prochain reçu
    return image;
  })();
  return logoImage;
}

async function loadBrowserLogo(): Promise<TicketLogo | null> {
  try {
    const image = await loadLogoImage();
    return image ? prepareLogo(browserCanvas, image, image.naturalWidth, image.naturalHeight) : null;
  } catch {
    return null;
  }
}

function toBlob(canvas: TicketCanvas): Promise<Blob> {
  return new Promise((resolve, reject) => {
    (canvas as HTMLCanvasElement).toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Export PNG impossible'))), 'image/png');
  });
}

export interface RenderedReceipt {
  /** Ticket sur papier crème (grain, dents de scie) : l'image de l'animation d'impression. */
  preview: Blob;
  /** Ticket au format POS-58 (fond blanc, noir pur) : le fichier téléchargé, prêt à imprimer. */
  download: Blob;
  /** Dimensions logiques du ticket (pour réserver la place avant le chargement de l'image). */
  width: number;
  height: number;
}

export async function renderReceipt(model: TicketModel, theme: TicketTheme = readTicketTheme()): Promise<RenderedReceipt> {
  const [, logo] = await Promise.all([ensureTicketFonts(), loadBrowserLogo()]);
  const paper = renderTicketCanvas(browserCanvas, model, theme, logo, 'paper');
  const flat = renderTicketCanvas(browserCanvas, model, THERMAL_THEME, logo, 'flat');
  const [preview, download] = await Promise.all([toBlob(paper), toBlob(flat)]);
  return { preview, download, width: paper.width / TICKET_SCALE, height: paper.height / TICKET_SCALE };
}

/** Lance le téléchargement d'un fichier déjà en mémoire (aucun appel réseau). */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Laisse au navigateur le temps de démarrer le téléchargement avant de libérer l'adresse.
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
