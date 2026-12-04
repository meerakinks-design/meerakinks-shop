import { ORDER_NOTICE_CONFIRMATION_STEPS, ORDER_NOTICE_OUTSIDE, ORDER_THANKS, deliveryFeeText, orderNoticeAbidjan } from '@/content/livraison';
import { NEWSLETTER_TEXT } from '@/content/newsletter';
import { DELIVERY_STATUS_LABELS, type DeliveryStatusValue } from '@/lib/constants/order-status';
import { LEVEL_ADVICE, LEVEL_LABELS, type UsageLevel } from '@/lib/monitoring/levels';
import { formatFcfa } from '@/lib/money';
import { DELAY_DISCLAIMER, delaySentence, effectiveDelay } from '@/lib/shop/delivery-delay';
import { formatPlaceLabel } from '@/lib/shop/order-types';
import { formatPhoneDisplay, isEmailOnlyPhone } from '@/lib/shop/phone';
import { whatsappLink } from '@/lib/shop/whatsapp';
import type { ReceiptData } from '@/server/services/receipt.service';

// Gabarits des emails (RM-41 : les textes de paiement viennent de la source unique `content/livraison.ts`).
// Fonctions PURES. Tout ce que le client a saisi (nom, adresse, note) est ÉCHAPPÉ : un email HTML qui reprendrait du
// texte brut permettrait d'injecter du contenu dans la boîte de la vendeuse. Rien n'est inventé (RM-42) : ni délai de
// livraison, ni promesse, ni coordonnée absente.

export interface EmailContent {
  subject: string;
  html: string;
  text: string;
}

// Palette de la charte Meëra Kinks (src/styles/tokens.css) : orange de marque, beige crème, marron chocolat. Les emails n'ont ni image
// distante ni police web (bloquées par beaucoup de messageries) : tout passe par des tableaux et des styles en ligne.
const INK = '#4A2210'; // marron profond : texte courant (contraste élevé sur blanc et sur beige)
const BROWN = '#7F3F20';
const ORANGE = '#F47C26';
const GOLD = '#FF9500';
const BEIGE = '#F8EEDC';
const SURFACE = '#FFF9F0';
const BORDER = '#E8C8AD';
const MUTED = '#96664D';
const TINT = '#FDE7D3';
const FONT = "Poppins,'Segoe UI',Helvetica,Arial,sans-serif";
/** Coins inégaux des boutons du site (« forme déformée » de la charte), en valeurs fixes pour les messageries. */
const BLOB = '30px 22px 34px 24px';

export const escapeHtml = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** Un sujet tient sur une ligne : retours à la ligne et caractères de contrôle retirés, longueur bornée. */
export function toSubject(value: string, max = 150): string {
  return value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

const money = (amount: number | null, fallback = 'à confirmer') => (amount === null ? fallback : formatFcfa(amount));
const fullName = (receipt: ReceiptData) => receipt.customer.fullName;
/** « Délai indicatif : 24 h. » : celui figé dans le reçu, sinon celui du type de zone (reçus plus anciens). */
const delayOf = (receipt: ReceiptData): string => {
  const { zoneType, delay } = receipt.delivery;
  return delaySentence(delay ?? effectiveDelay(zoneType, null, null));
};
const placeOf = (receipt: ReceiptData) => formatPlaceLabel(receipt.delivery.zoneType, receipt.delivery.city, receipt.delivery.country);

function noticeFor(receipt: ReceiptData): string {
  const { zoneType } = receipt.delivery;
  if (zoneType !== 'ABIDJAN') return ORDER_NOTICE_OUTSIDE;
  return receipt.amounts.upfrontAmount === null ? receipt.paymentTerms : orderNoticeAbidjan(receipt.amounts.upfrontAmount);
}

// ---------------------------------------------------------------------------
// Briques HTML (tableaux + styles en ligne : seul moyen fiable d'obtenir le même rendu partout, Gmail et Outlook compris)
// ---------------------------------------------------------------------------

const ROW_PAD = '0 24px 12px';

/** Ligne libre (hors carte) : salutation, phrase d'introduction. */
const intro = (html: string) => `<tr><td style="padding:0 24px 14px;font-family:${FONT};font-size:15px;line-height:1.55;color:${INK}">${html}</td></tr>`;

const paragraph = (html: string) => `<p style="margin:0 0 8px;font-size:15px;line-height:1.55;color:${INK}">${html}</p>`;
const muted = (html: string) => `<span style="color:${MUTED}">${html}</span>`;

/** Carte blanche à bordure beige-orangé : un bloc d'information (client, livraison, articles…). */
const card = (title: string | null, inner: string) =>
  `<tr><td style="padding:${ROW_PAD}"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#ffffff" style="background:#ffffff;border:1px solid ${BORDER};border-radius:14px"><tr><td style="padding:16px 18px 10px;font-family:${FONT};color:${INK}">${
    title ? `<p style="margin:0 0 8px;font-size:13px;font-weight:700;color:${BROWN}">${escapeHtml(title)}</p>` : ''
  }${inner}</td></tr></table></td></tr>`;

/** Encadré teinté orange : ce qu'il faut absolument voir (acompte à régler, modalité de paiement). */
const callout = (html: string) =>
  `<tr><td style="padding:${ROW_PAD}"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="${TINT}" style="background:${TINT};border-radius:14px"><tr><td style="padding:14px 18px;font-family:${FONT};font-size:15px;line-height:1.5;color:${INK}">${html}</td></tr></table></td></tr>`;

/** Bouton « bulletproof » (un lien dans une cellule colorée) : s'affiche aussi sous Outlook. */
const button = (label: string, href: string) =>
  `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:10px 0 6px"><tr><td bgcolor="${ORANGE}" style="background:${ORANGE};border-radius:${BLOB}"><a href="${escapeHtml(href)}" style="display:inline-block;padding:12px 24px;font-family:${FONT};font-size:15px;font-weight:700;color:${INK};text-decoration:none">${escapeHtml(label)}</a></td></tr></table>`;

/** Pastille de référence de commande. */
const referencePill = (reference: string) =>
  `<span style="display:inline-block;padding:4px 14px;border-radius:999px;background:${ORANGE};color:${INK};font-family:${FONT};font-size:13px;font-weight:700;letter-spacing:.04em">${escapeHtml(reference)}</span>`;

/** Étapes numérotées : le numéro a un sens (c'est un ordre à suivre). */
function stepList(steps: readonly string[]): string {
  const rows = steps
    .map(
      (step, index) =>
        `<tr><td width="34" valign="top" style="padding:0 0 8px"><span style="display:inline-block;width:24px;height:24px;border-radius:12px;background:${BROWN};color:#ffffff;font-family:${FONT};font-size:12px;font-weight:700;line-height:24px;text-align:center">${index + 1}</span></td><td valign="top" style="padding:2px 0 8px;font-family:${FONT};font-size:14px;line-height:1.45;color:${INK}">${escapeHtml(step.charAt(0).toUpperCase() + step.slice(1))}</td></tr>`,
    )
    .join('');
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0">${rows}</table>`;
}

/** Lignes « libellé / valeur » (alerte de visite). */
function keyValueRows(rows: readonly [string, string][]): string {
  const html = rows
    .map(
      ([label, value], index) =>
        `<tr><td valign="top" style="padding:8px 12px 8px 0;${index > 0 ? `border-top:1px dashed ${BORDER};` : ''}font-family:${FONT};font-size:13px;color:${MUTED};white-space:nowrap">${escapeHtml(label)}</td><td valign="top" style="padding:8px 0;${index > 0 ? `border-top:1px dashed ${BORDER};` : ''}font-family:${FONT};font-size:14px;color:${INK}">${escapeHtml(value)}</td></tr>`,
    )
    .join('');
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0">${html}</table>`;
}

function linesTable(receipt: ReceiptData): string {
  const rows = receipt.lines
    .map(
      (line) =>
        `<tr><td style="padding:9px 12px 9px 0;border-bottom:1px dashed ${BORDER};font-family:${FONT};font-size:14px;line-height:1.35;color:${INK}"><strong>${escapeHtml(line.name)}</strong><br><span style="color:${MUTED};font-size:12px">${line.quantity} × ${escapeHtml(formatFcfa(line.unitPrice))}</span></td><td valign="top" style="padding:9px 0;border-bottom:1px dashed ${BORDER};font-family:${FONT};font-size:14px;font-weight:700;text-align:right;white-space:nowrap;color:${INK}">${escapeHtml(formatFcfa(line.lineTotal))}</td></tr>`,
    )
    .join('');
  const total = (label: string, value: string, strong = false) =>
    `<tr><td style="padding:${strong ? '10px' : '4px'} 0 4px;font-family:${FONT};font-size:${strong ? '16px' : '14px'};color:${strong ? INK : MUTED};${strong ? 'font-weight:800;' : ''}">${escapeHtml(label)}</td><td style="padding:${strong ? '10px' : '4px'} 0 4px;font-family:${FONT};font-size:${strong ? '18px' : '14px'};text-align:right;color:${strong ? BROWN : INK};${strong ? 'font-weight:800;' : ''}">${escapeHtml(value)}</td></tr>`;
  const { amounts } = receipt;
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse">${rows}${total('Sous-total', money(amounts.subtotal))}${total('Frais de livraison', deliveryFeeText(receipt.delivery.zoneType, amounts.deliveryFee))}${total('Total', money(amounts.total), true)}</table>`;
}

interface LayoutInput {
  /** Titre du document (onglet, aperçu). */
  title: string;
  /** Texte d'aperçu affiché par la messagerie à côté de l'objet (invisible dans l'email). */
  preheader: string;
  /** Grand titre de l'email. */
  heading: string;
  /** Pastille sous le titre (référence de commande). */
  badgeHtml?: string;
  /** Lignes <tr> du corps (briques ci-dessus). */
  body: string;
  storeName: string;
  /** Pied de page personnalisé (newsletter : motif de l'envoi + désinscription). Par défaut : « Email envoyé automatiquement par… ». */
  footerHtml?: string;
}

function layout(input: LayoutInput): string {
  const band = `<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td width="34%" height="6" bgcolor="${GOLD}" style="background:${GOLD};height:6px;font-size:6px;line-height:6px">&nbsp;</td><td width="33%" height="6" bgcolor="${ORANGE}" style="background:${ORANGE};height:6px;font-size:6px;line-height:6px">&nbsp;</td><td width="33%" height="6" bgcolor="${BROWN}" style="background:${BROWN};height:6px;font-size:6px;line-height:6px">&nbsp;</td></tr></table>`;
  const hidden = 'display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all';
  return (
    `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${escapeHtml(input.title)}</title></head>` +
    `<body style="margin:0;padding:0;background:${BEIGE}" bgcolor="${BEIGE}"><div style="${hidden}">${escapeHtml(input.preheader)}</div>` +
    `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="${BEIGE}" style="background:${BEIGE}"><tr><td align="center" style="padding:24px 12px">` +
    `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="${SURFACE}" style="max-width:600px;background:${SURFACE};border:1px solid ${BORDER};border-radius:18px;overflow:hidden">` +
    `<tr><td>${band}</td></tr>` +
    `<tr><td style="padding:20px 24px 4px;font-family:${FONT};font-size:15px;font-weight:800;letter-spacing:.14em;color:${BROWN}">${escapeHtml(input.storeName)}</td></tr>` +
    `<tr><td style="padding:14px 24px 16px;font-family:${FONT}"><h1 style="margin:0 0 10px;font-size:26px;line-height:1.2;font-weight:800;color:${INK}">${escapeHtml(input.heading)}</h1>${input.badgeHtml ?? ''}</td></tr>` +
    `${input.body}` +
    `<tr><td style="padding:10px 24px 22px;font-family:${FONT};font-size:12px;line-height:1.5;color:${MUTED};text-align:center">${input.footerHtml ?? `Email envoyé automatiquement par ${escapeHtml(input.storeName)}.`}</td></tr>` +
    `</table></td></tr></table></body></html>`
  );
}

const textLines = (receipt: ReceiptData): string[] =>
  receipt.lines.map((line) => `- ${line.name} — ${line.quantity} × ${formatFcfa(line.unitPrice)} = ${formatFcfa(line.lineTotal)}`);

const textTotals = (receipt: ReceiptData): string[] => [
  `Sous-total : ${money(receipt.amounts.subtotal)}`,
  `Frais de livraison : ${deliveryFeeText(receipt.delivery.zoneType, receipt.amounts.deliveryFee)}`,
  `Total : ${money(receipt.amounts.total)}`,
];

// ---------------------------------------------------------------------------
// Alerte à la vendeuse — NEW_ORDER_SELLER (le reçu PDF est joint par l'envoi)
// ---------------------------------------------------------------------------

export interface SellerEmailInput {
  reference: string;
  receipt: ReceiptData;
  customerNote: string | null;
  storeName: string;
  /** Adresse de la commande dans le back-office : ajoute le bouton « Ouvrir la commande » (absente = pas de bouton). */
  adminUrl?: string | null;
}

export function buildSellerNewOrderEmail(input: SellerEmailInput): EmailContent {
  const { receipt, reference } = input;
  const name = fullName(receipt);
  const emailOnly = isEmailOnlyPhone(receipt.customer.phone);
  const contactLink = whatsappLink(receipt.customer.phone);
  const phone = formatPhoneDisplay(receipt.customer.phone);
  const upfront = receipt.amounts.upfrontAmount === null ? 'montant confirmé par notre équipe' : formatFcfa(receipt.amounts.upfrontAmount);
  const upfrontLabel = receipt.delivery.zoneType === 'ABIDJAN' ? 'Acompte pour confirmer' : 'À régler avant expédition';
  const steps = ORDER_NOTICE_CONFIRMATION_STEPS;

  const body = [
    card('Client', `${paragraph(`<strong style="font-size:17px">${escapeHtml(name)}</strong><br>${escapeHtml(phone)}${receipt.customer.email ? `<br>${escapeHtml(receipt.customer.email)}` : ''}`)}${contactLink ? button('Écrire sur WhatsApp', contactLink) : ''}`),
    card('Livraison', paragraph(`<strong>${escapeHtml(placeOf(receipt))}</strong><br>${escapeHtml(receipt.delivery.address).replace(/\n/g, '<br>')}<br>${muted(escapeHtml(delayOf(receipt)))}`)),
    card('Articles', linesTable(receipt)),
    callout(`${escapeHtml(upfrontLabel)} : <strong style="font-size:17px;color:${BROWN};white-space:nowrap">${escapeHtml(upfront)}</strong>`),
    ...(input.customerNote ? [card('Note du client', paragraph(escapeHtml(input.customerNote).replace(/\n/g, '<br>')))] : []),
    card('Modalité de paiement annoncée', paragraph(escapeHtml(receipt.paymentTerms))),
    card('À faire', `${paragraph(emailOnly ? 'Ce client a choisi l’e-mail (pas de WhatsApp) : écrivez-lui à l’adresse ci-dessus afin de :' : 'Contactez le client sur WhatsApp afin de :')}${stepList(steps)}`),
    ...(input.adminUrl ? [`<tr><td style="padding:0 24px 8px">${button('Ouvrir la commande', input.adminUrl)}</td></tr>`] : []),
    intro(muted('Le reçu est joint en PDF. Aucun paiement n’est enregistré à ce stade.')),
  ].join('');

  const text = [
    `Nouvelle commande ${reference}`,
    '',
    `Client : ${name}`,
    `Téléphone : ${phone}${contactLink ? ` (${contactLink})` : ''}`,
    ...(receipt.customer.email ? [`Email : ${receipt.customer.email}`] : []),
    '',
    `Livraison : ${placeOf(receipt)}`,
    `Adresse : ${receipt.delivery.address.replace(/\s*\n\s*/g, ', ')}`,
    delayOf(receipt),
    '',
    'Articles :',
    ...textLines(receipt),
    '',
    ...textTotals(receipt),
    `${upfrontLabel} : ${upfront}`,
    ...(input.customerNote ? ['', `Note du client : ${input.customerNote.replace(/\s*\n\s*/g, ' ')}`] : []),
    '',
    `Modalité de paiement annoncée : ${receipt.paymentTerms}`,
    '',
    `À faire : ${emailOnly ? 'écrivez au client par e-mail (pas de WhatsApp)' : 'contactez le client sur WhatsApp'} afin de : ${steps.join(' ; ')}.`,
    'Le reçu est joint en PDF. Aucun paiement n’est enregistré à ce stade.',
  ].join('\n');

  const preheader = `${name} · ${placeOf(receipt)} · ${money(receipt.amounts.total, 'total à confirmer')}`;
  return {
    subject: toSubject(`Nouvelle commande ${reference} — ${name}`),
    html: layout({ title: `Nouvelle commande ${reference}`, preheader, heading: 'Nouvelle commande', badgeHtml: referencePill(reference), body, storeName: input.storeName }),
    text,
  };
}

// ---------------------------------------------------------------------------
// Accusé de réception au client — ORDER_RECEIVED_CUSTOMER
// ---------------------------------------------------------------------------

export interface CustomerEmailInput {
  reference: string;
  receipt: ReceiptData;
  storeName: string;
  /** Lien de confirmation d'inscription aux offres (case cochée à la commande, adresse encore « en attente ») ; absent : aucun bloc. */
  newsletterConfirmUrl?: string | null;
}

export function buildCustomerReceivedEmail(input: CustomerEmailInput): EmailContent {
  const { receipt, reference } = input;
  const notice = noticeFor(receipt);
  const steps = ORDER_NOTICE_CONFIRMATION_STEPS;
  const contact = [receipt.shop.contactPhone, receipt.shop.contactEmail].filter((value): value is string => Boolean(value));

  const body = [
    intro(`Bonjour ${escapeHtml(receipt.customer.fullName)},`),
    intro(`${escapeHtml(ORDER_THANKS)} Votre commande <strong>${escapeHtml(reference)}</strong> est bien enregistrée.`),
    card('Récapitulatif', linesTable(receipt)),
    card('Livraison', `${paragraph(`<strong>${escapeHtml(placeOf(receipt))}</strong>`)}${paragraph(muted(escapeHtml(`${delayOf(receipt)} ${DELAY_DISCLAIMER}`)))}`),
    callout(`<strong>Paiement</strong><br>${escapeHtml(notice)}`),
    card('Et ensuite ?', `${paragraph('Après réception de la commande, l’équipe vous écrit par e-mail, à cette adresse, afin de :')}${stepList(steps)}`),
    ...(input.newsletterConfirmUrl
      ? [card(NEWSLETTER_TEXT.orderReceipt.title, `${paragraph(escapeHtml(NEWSLETTER_TEXT.orderReceipt.body))}${button(NEWSLETTER_TEXT.orderReceipt.button, input.newsletterConfirmUrl)}`)]
      : []),
    ...(contact.length > 0 ? [intro(muted(`Une question ? ${escapeHtml(contact.join(' · '))}`))] : []),
  ].join('');

  const text = [
    `Bonjour ${receipt.customer.fullName},`,
    '',
    `${ORDER_THANKS} Votre commande ${reference} est bien enregistrée.`,
    '',
    'Récapitulatif :',
    ...textLines(receipt),
    '',
    ...textTotals(receipt),
    `Livraison : ${placeOf(receipt)}`,
    '',
    notice,
    `${delayOf(receipt)} ${DELAY_DISCLAIMER}`,
    `Après réception de la commande, l’équipe vous écrit par e-mail, à cette adresse, afin de : ${steps.join(' ; ')}.`,
    ...(input.newsletterConfirmUrl ? ['', `${NEWSLETTER_TEXT.orderReceipt.body} ${input.newsletterConfirmUrl}`] : []),
    ...(contact.length > 0 ? ['', `Une question ? ${contact.join(' · ')}`] : []),
  ].join('\n');

  return {
    subject: toSubject(`Votre commande ${reference} est enregistrée`),
    html: layout({ title: `Commande ${reference}`, preheader: `Récapitulatif de votre commande ${reference} · ${money(receipt.amounts.total, 'total à confirmer')}`, heading: 'Votre commande est enregistrée', badgeHtml: referencePill(reference), body, storeName: input.storeName }),
    text,
  };
}

// ---------------------------------------------------------------------------
// Changement de statut — STATUS_CHANGED_CUSTOMER (déclenché par l'écran des commandes, étape 10)
// ---------------------------------------------------------------------------

export interface StatusEmailInput {
  reference: string;
  receipt: ReceiptData;
  storeName: string;
  deliveryStatus: DeliveryStatusValue;
}

export function buildStatusChangedEmail(input: StatusEmailInput): EmailContent {
  const label = DELIVERY_STATUS_LABELS[input.deliveryStatus];
  const name = input.receipt.customer.fullName;
  const body = [
    intro(`Bonjour ${escapeHtml(name)},`),
    card(null, paragraph(`Le statut de votre commande <strong>${escapeHtml(input.reference)}</strong> est maintenant : <strong>${escapeHtml(label)}</strong>.`)),
  ].join('');
  const text = [`Bonjour ${name},`, '', `Le statut de votre commande ${input.reference} est maintenant : ${label}.`].join('\n');
  return {
    subject: toSubject(`Votre commande ${input.reference} : ${label}`),
    html: layout({ title: `Commande ${input.reference}`, preheader: `Votre commande ${input.reference} : ${label}`, heading: 'Mise à jour de votre commande', badgeHtml: referencePill(input.reference), body, storeName: input.storeName }),
    text,
  };
}

// ---------------------------------------------------------------------------
// Alerte analytics — NEW_VISITOR (P-45 : aucune donnée personnelle, aucune adresse IP)
// ---------------------------------------------------------------------------

export interface NewVisitorEmailInput {
  storeName: string;
  /** Provenance lisible (« Instagram », « Accès direct »…). */
  sourceLabel: string;
  landingPath: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  device: string | null;
  browser: string | null;
  /** Heure d'arrivée, déjà au format d'Abidjan. */
  arrivedAt: string;
}

export function buildNewVisitorEmail(input: NewVisitorEmailInput): EmailContent {
  const place = [input.region ?? input.city, input.country].filter(Boolean).join(', ') || 'zone inconnue';
  const details = [input.city && input.city !== input.region ? input.city : null, input.region, input.country].filter(Boolean).join(', ') || 'non précisée';
  const device = [input.device, input.browser].filter(Boolean).join(' · ') || 'non précisé';
  const body = [
    intro('<strong>Un nouveau visiteur a accepté les statistiques anonymes et vient d’arriver sur le site.</strong>'),
    card(null, keyValueRows([
      ['Zone approximative', details],
      ['Provenance', input.sourceLabel],
      ['Page d’arrivée', input.landingPath || '/'],
      ['Appareil', device],
      ['Heure (Abidjan)', input.arrivedAt],
    ])),
    intro(muted('Aucune adresse IP, aucune identité et aucune donnée de commande ne figurent dans cette alerte. Le détail est dans l’onglet Analytics du back-office.')),
  ].join('');
  const text = [
    'Nouvelle visite',
    '',
    `Zone approximative : ${details}`,
    `Provenance : ${input.sourceLabel}`,
    `Page d’arrivée : ${input.landingPath || '/'}`,
    `Appareil : ${device}`,
    `Heure (Abidjan) : ${input.arrivedAt}`,
    '',
    'Aucune adresse IP, aucune identité et aucune donnée de commande ne figurent dans cette alerte.',
  ].join('\n');
  return {
    subject: toSubject(`Nouvelle visite depuis ${place}`),
    html: layout({ title: 'Nouvelle visite', preheader: `${input.sourceLabel} · ${place}`, heading: 'Nouvelle visite', body, storeName: input.storeName }),
    text,
  };
}

// ---------------------------------------------------------------------------
// Message du formulaire de contact — même habillage que les emails de commande (bandeau, cartes, boutons, pied)
// ---------------------------------------------------------------------------

export interface ContactMessageEmailInput {
  storeName: string;
  /** Sujet choisi par le client, en clair (« Ma commande »). */
  topic: string;
  name: string;
  /** Canal de réponse voulu. */
  replyChannel: 'WHATSAPP' | 'EMAIL';
  /** Numéro déjà mis en forme (+225 07 00 00 00 00), sinon null. */
  phoneDisplay: string | null;
  /** Lien wa.me vers ce numéro, sinon null. */
  whatsappUrl: string | null;
  email: string | null;
  orderReference: string | null;
  message: string;
}

/** Tout ce que le client a saisi est ÉCHAPPÉ (jamais de HTML brut dans la boîte de la vendeuse). Le sujet tient sur une ligne. */
export function buildContactMessageEmail(input: ContactMessageEmailInput): EmailContent {
  const preferred = input.replyChannel === 'WHATSAPP' ? 'WhatsApp' : 'E-mail';
  const reply = input.replyChannel === 'WHATSAPP' && input.phoneDisplay ? `WhatsApp : ${input.phoneDisplay}` : `E-mail : ${input.email ?? ''}`;
  const clientLines = [
    `<strong style="font-size:17px">${escapeHtml(input.name)}</strong>`,
    input.phoneDisplay ? escapeHtml(input.phoneDisplay) : '',
    input.email ? escapeHtml(input.email) : '',
  ].filter(Boolean);
  const buttons = [
    input.whatsappUrl ? button('Écrire sur WhatsApp', input.whatsappUrl) : '',
    input.email ? button('Répondre par e-mail', `mailto:${input.email}`) : '',
  ].join('');

  const body = [
    card('Client', `${paragraph(clientLines.join('<br>'))}${buttons}`),
    card(null, keyValueRows([
      ['Sujet', input.topic],
      ['Répondre par', preferred],
      ...(input.orderReference ? ([['Commande', input.orderReference]] as [string, string][]) : []),
    ])),
    card('Message', paragraph(escapeHtml(input.message).replace(/\r?\n/g, '<br>'))),
    intro(muted('Répondez directement à ce courriel si le client a donné son adresse e-mail, ou écrivez-lui sur WhatsApp.')),
  ].join('');

  const text = [
    `${input.storeName} — nouveau message du formulaire de contact`,
    '',
    `Sujet : ${input.topic}`,
    `Nom : ${input.name}`,
    `Réponse souhaitée : ${reply}`,
    input.email && input.replyChannel === 'WHATSAPP' ? `E-mail : ${input.email}` : '',
    input.orderReference ? `Commande : ${input.orderReference}` : '',
    '',
    input.message,
  ]
    .filter((line, index, all) => line !== '' || (index > 0 && all[index - 1] !== ''))
    .join('\n');

  return {
    subject: toSubject(`Nouveau message : ${input.topic} — ${input.name}`),
    html: layout({
      title: 'Nouveau message de contact',
      preheader: `${input.name} · ${input.topic}${input.orderReference ? ` · ${input.orderReference}` : ''}`,
      heading: 'Nouveau message de contact',
      ...(input.orderReference ? { badgeHtml: referencePill(input.orderReference) } : {}),
      body,
      storeName: input.storeName,
    }),
    text,
  };
}

// ---------------------------------------------------------------------------
// Alerte de seuil de consommation d'un service (lot 4, surveillance /admin/infrastructure)
// ---------------------------------------------------------------------------

export interface MonitorAlertEmailInput {
  storeName: string;
  /** Nom court du service : « Resend ». */
  serviceLabel: string;
  /** Mesure concernée : « E-mails envoyés aujourd’hui ». */
  metricLabel: string;
  level: UsageLevel;
  /** Valeurs déjà mises en forme (« 82 », « 412 Mo »). */
  usedLabel: string;
  limitLabel: string;
  /** Pourcentage déjà arrondi vers le bas. */
  percent: number;
  /** Date du relevé, à l'heure d'Abidjan. */
  measuredAt: string;
  /** Adresse de la page Infrastructure ; null sans NEXT_PUBLIC_SITE_URL (pas de bouton). */
  adminUrl?: string | null;
}

export function buildMonitorAlertEmail(input: MonitorAlertEmailInput): EmailContent {
  const levelLabel = LEVEL_LABELS[input.level];
  const advice = LEVEL_ADVICE[input.level];
  const consumption = `${input.usedLabel} sur ${input.limitLabel} (${input.percent} %)`;
  const subject =
    input.level === 'LIMIT'
      ? `Limite atteinte : ${input.serviceLabel} — ${input.metricLabel}`
      : `${levelLabel} : ${input.serviceLabel} à ${input.percent} % de la limite — ${input.metricLabel}`;
  const body = [
    intro(`<strong>${escapeHtml(input.serviceLabel)} approche de la limite de son offre gratuite.</strong>`),
    callout(`<strong>${escapeHtml(levelLabel)}.</strong> ${escapeHtml(advice)}`),
    card(null, keyValueRows([
      ['Service', input.serviceLabel],
      ['Mesure', input.metricLabel],
      ['Consommation', consumption],
      ['Niveau', levelLabel],
      ['Relevé (Abidjan)', input.measuredAt],
    ])),
    ...(input.adminUrl ? [`<tr><td style="padding:0 24px 8px">${button('Ouvrir l’infrastructure', input.adminUrl)}</td></tr>`] : []),
    intro(muted('Cette alerte n’est envoyée qu’une fois par niveau, par mesure et par mois. Aucune clé ni donnée de client ne figure dans ce message.')),
  ].join('');
  const text = [
    `${levelLabel} : ${input.serviceLabel}`,
    '',
    advice,
    '',
    `Mesure : ${input.metricLabel}`,
    `Consommation : ${consumption}`,
    `Relevé (Abidjan) : ${input.measuredAt}`,
    ...(input.adminUrl ? ['', `Ouvrir l’infrastructure : ${input.adminUrl}`] : []),
    '',
    'Cette alerte n’est envoyée qu’une fois par niveau, par mesure et par mois.',
  ].join('\n');
  return {
    subject: toSubject(subject),
    html: layout({ title: `${levelLabel} : ${input.serviceLabel}`, preheader: `${input.metricLabel} : ${consumption}`, heading: `${levelLabel} : ${input.serviceLabel}`, body, storeName: input.storeName }),
    text,
  };
}

// ---------------------------------------------------------------------------
// Newsletter : confirmation d'inscription (double opt-in) et annonce de promotion. Mêmes garanties que les autres e-mails :
// aucune image distante, aucun script, version texte, tout contenu variable ÉCHAPPÉ.
// ---------------------------------------------------------------------------

export interface NewsletterConfirmEmailInput {
  storeName: string;
  confirmUrl: string;
}

export function buildNewsletterConfirmEmail(input: NewsletterConfirmEmailInput): EmailContent {
  const t = NEWSLETTER_TEXT.confirmEmail;
  const body = [
    intro(escapeHtml(t.greeting)),
    intro(escapeHtml(t.body(input.storeName))),
    `<tr><td style="padding:0 24px 14px">${button(t.button, input.confirmUrl)}</td></tr>`,
    intro(muted(escapeHtml(t.ignore))),
  ].join('');
  const text = [t.greeting, '', t.body(input.storeName), '', `${t.button} : ${input.confirmUrl}`, '', t.ignore].join('\n');
  return {
    subject: toSubject(t.subject(input.storeName)),
    html: layout({
      title: t.heading,
      preheader: t.preheader,
      heading: t.heading,
      body,
      storeName: input.storeName,
      footerHtml: escapeHtml(t.footer(input.storeName)),
    }),
    text,
  };
}

export interface PromoAnnouncementEmailInput {
  storeName: string;
  percent: number;
  /** « Nos soins », « Nos soins et Nos duos » ou « tout le site ». */
  scopeLabel: string;
  endsAt: Date;
  /** Adresse de la boutique avec le filtre « offres ». */
  shopUrl: string;
  /** Lien de désinscription propre à l'abonnée (même jeton que l'en-tête List-Unsubscribe). */
  unsubscribeUrl: string;
}

export function buildPromoAnnouncementEmail(input: PromoAnnouncementEmailInput): EmailContent {
  const t = NEWSLETTER_TEXT.announceEmail;
  const body = [
    callout(`<strong>${escapeHtml(t.until(input.endsAt))}</strong><br>${escapeHtml(t.scope(input.scopeLabel))}`),
    `<tr><td style="padding:4px 24px 14px">${button(t.button, input.shopUrl)}</td></tr>`,
  ].join('');
  const footerHtml = `${escapeHtml(t.footer(input.storeName))}<br><a href="${escapeHtml(input.unsubscribeUrl)}" style="color:${MUTED};text-decoration:underline">${escapeHtml(t.unsubscribe)}</a>`;
  const text = [
    t.heading(input.percent, input.scopeLabel),
    '',
    t.until(input.endsAt),
    t.scope(input.scopeLabel),
    '',
    `${t.button} : ${input.shopUrl}`,
    '',
    '--',
    t.footer(input.storeName),
    `${t.unsubscribe} : ${input.unsubscribeUrl}`,
  ].join('\n');
  return {
    subject: toSubject(t.subject(input.percent, input.scopeLabel, input.endsAt)),
    html: layout({
      title: t.heading(input.percent, input.scopeLabel),
      preheader: t.preheader(input.endsAt),
      heading: t.heading(input.percent, input.scopeLabel),
      body,
      storeName: input.storeName,
      footerHtml,
    }),
    text,
  };
}

// ---------------------------------------------------------------------------
// Paiement en ligne — PAYMENT_RECEIVED_CUSTOMER (client) et PAYMENT_ALERT_SELLER (vendeuse)
// Un paiement n'est annoncé « reçu » qu'une fois VÉRIFIÉ auprès du prestataire et enregistré dans le registre. Rien n'est inventé (RM-42).
// ---------------------------------------------------------------------------

export interface PaymentReceivedEmailInput {
  reference: string;
  receipt: ReceiptData;
  storeName: string;
  /** Montant enregistré par ce paiement (FCFA). */
  amount: number;
  /** Reste à payer après ce paiement ; null si le total n'est pas fixé. */
  remaining: number | null;
}

export function buildPaymentReceivedEmail(input: PaymentReceivedEmailInput): EmailContent {
  const name = fullName(input.receipt);
  const paid = formatFcfa(input.amount);
  const settled = input.remaining !== null && input.remaining <= 0;
  const remainingLine = settled ? 'Votre commande est réglée en totalité.' : input.remaining === null ? null : `Reste à régler : ${formatFcfa(input.remaining)}.`;
  const body = [
    intro(`Bonjour ${escapeHtml(name)},`),
    card(null, `${paragraph(`Nous avons bien reçu votre paiement de <strong style="white-space:nowrap">${escapeHtml(paid)}</strong> pour la commande <strong>${escapeHtml(input.reference)}</strong>. Merci !`)}${remainingLine ? paragraph(escapeHtml(remainingLine)) : ''}`),
    intro(muted(escapeHtml(delayOf(input.receipt)))),
  ].join('');
  const text = [`Bonjour ${name},`, '', `Nous avons bien reçu votre paiement de ${paid} pour la commande ${input.reference}. Merci !`, ...(remainingLine ? [remainingLine] : []), '', delayOf(input.receipt)].join('\n');
  return {
    subject: toSubject(`Paiement reçu — commande ${input.reference}`),
    html: layout({ title: `Paiement reçu ${input.reference}`, preheader: `Nous avons reçu votre paiement de ${paid}`, heading: 'Paiement reçu', badgeHtml: referencePill(input.reference), body, storeName: input.storeName }),
    text,
  };
}

export interface PaymentAlertEmailInput {
  reference: string;
  storeName: string;
  customerName: string;
  /** RECEIVED : enregistré tout seul. REVIEW : argent reçu mais NON enregistré, à trancher. */
  outcome: 'RECEIVED' | 'REVIEW';
  /** Montant enregistré (RECEIVED) ou attendu (REVIEW), en FCFA. */
  amount: number;
  /** Motif de la mise « à vérifier » (REVIEW). */
  reason: string | null;
  adminUrl?: string | null;
}

export function buildPaymentAlertEmail(input: PaymentAlertEmailInput): EmailContent {
  const amount = formatFcfa(input.amount);
  const review = input.outcome === 'REVIEW';
  const heading = review ? 'Paiement en ligne à vérifier' : 'Paiement en ligne reçu';
  const reason = input.reason ?? 'Motif non précisé.';
  const body = [
    intro(
      review
        ? `<strong>Un paiement en ligne est arrivé pour la commande de ${escapeHtml(input.customerName)}, mais il n’a PAS été enregistré automatiquement.</strong>`
        : `<strong>${escapeHtml(input.customerName)} vient de payer en ligne.</strong> Le paiement a été vérifié auprès de SasPay puis enregistré.`,
    ),
    callout(`${review ? 'Montant attendu' : 'Montant enregistré'} : <strong style="font-size:17px;color:${BROWN};white-space:nowrap">${escapeHtml(amount)}</strong>`),
    ...(review
      ? [
          card('Pourquoi', paragraph(escapeHtml(reason))),
          card('À faire', paragraph('Vérifie le paiement dans le tableau de bord SasPay, puis enregistre-le à la main sur la commande, ou rembourse la cliente depuis SasPay.')),
        ]
      : []),
    ...(input.adminUrl ? [`<tr><td style="padding:0 24px 8px">${button('Ouvrir la commande', input.adminUrl)}</td></tr>`] : []),
  ].join('');
  const text = [
    `${heading} — commande ${input.reference}`,
    '',
    review ? `Client : ${input.customerName}. Le paiement n’a PAS été enregistré automatiquement.` : `Client : ${input.customerName}. Paiement vérifié puis enregistré.`,
    `${review ? 'Montant attendu' : 'Montant enregistré'} : ${amount}`,
    ...(review ? ['', `Pourquoi : ${reason}`, 'À faire : vérifie le paiement dans SasPay, puis enregistre-le à la main sur la commande ou rembourse la cliente depuis SasPay.'] : []),
  ].join('\n');
  return {
    subject: toSubject(`${heading} — ${input.reference} — ${input.customerName}`),
    html: layout({ title: `${heading} ${input.reference}`, preheader: `${input.customerName} · ${amount}`, heading, badgeHtml: referencePill(input.reference), body, storeName: input.storeName }),
    text,
  };
}
